const { app, BrowserWindow, ipcMain, dialog, net, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const AdmZip = require('adm-zip');

let win;
function createWindow() {
  win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 1100, minHeight: 700,
    title: 'Central Catálago',
    icon: path.join(__dirname, 'assets', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false
    }
  });
  Menu.setApplicationMenu(null);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) e.preventDefault();
  });
  win.loadFile(path.join(__dirname, 'index.html'));
}
app.whenReady().then(() => { migrateLegacyData(); migrateBackupImageNames(); createDailyBackup(); createWindow(); });
app.on('window-all-closed', () => app.quit());

function atomicWrite(filePath, data) {
  const tmp = filePath + '.tmp';
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, filePath);
}

function createDailyBackup() {
  try {
    const bdir = path.join(app.getPath('userData'), 'Backups');
    fs.mkdirSync(bdir, { recursive: true });
    const day = new Date().toISOString().slice(0, 10);
    const dest = path.join(bdir, day);
    if (!fs.existsSync(dest)) {
      fs.mkdirSync(dest, { recursive: true });
      for (const f of ['produtos_db.json', 'grupos_categorias.json', 'estilos.json']) {
        const src = path.join(app.getPath('userData'), f);
        if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dest, f));
      }
    }
    const dirs = fs.readdirSync(bdir).sort().reverse();
    for (const old of dirs.slice(5)) fs.rmSync(path.join(bdir, old), { recursive: true, force: true });
  } catch (e) {}
}

// Migra dados de versões anteriores sem apagar nada
function migrateLegacyData() {
  try {
    const newCat = path.join(app.getPath('userData'), 'catalogos');
    fs.mkdirSync(newCat, { recursive: true });
    const appDataParent = path.dirname(app.getPath('userData'));
    for (const oldName of ['gerador-catalogo', 'Gerador de Catalogo', 'Central Catalogo']) {
      const oldUserDir = path.join(appDataParent, oldName);
      const oldDb = path.join(oldUserDir, 'produtos_db.json');
      const newDb = path.join(app.getPath('userData'), 'produtos_db.json');
      if (oldUserDir !== app.getPath('userData') && fs.existsSync(oldDb) && !fs.existsSync(newDb)) {
        fs.copyFileSync(oldDb, newDb);
      }
      const oldCat = path.join(oldUserDir, 'catalogos');
      if (oldCat === newCat || !fs.existsSync(oldCat)) continue;
      for (const f of fs.readdirSync(oldCat)) {
        if (f === 'index.json') continue;
        const dst = path.join(newCat, f);
        if (!fs.existsSync(dst)) fs.copyFileSync(path.join(oldCat, f), dst);
      }
      const oldIdxPath = path.join(oldCat, 'index.json');
      const newIdxPath = path.join(newCat, 'index.json');
      if (fs.existsSync(oldIdxPath)) {
        const oldIdx = JSON.parse(fs.readFileSync(oldIdxPath, 'utf8'));
        let newIdx = [];
        try { newIdx = JSON.parse(fs.readFileSync(newIdxPath, 'utf8')); } catch (e) {}
        const ids = new Set(newIdx.map(x => x.id));
        for (const item of oldIdx) { if (!ids.has(item.id)) newIdx.push(item); }
        fs.writeFileSync(newIdxPath, JSON.stringify(newIdx));
      }
    }
    const newImg = path.join(app.getPath('documents'), 'Central Catalogo', 'Imagens');
    for (const oldFolder of ['Gerador de Catalogo', 'Central Catálago']) {
      const oldImg = path.join(app.getPath('documents'), oldFolder, 'Imagens');
      if (fs.existsSync(oldImg)) {
        fs.mkdirSync(newImg, { recursive: true });
        for (const f of fs.readdirSync(oldImg)) {
          const dst = path.join(newImg, f);
          if (!fs.existsSync(dst)) fs.copyFileSync(path.join(oldImg, f), dst);
        }
      }
    }
  } catch (e) {}
}

function migrateBackupImageNames() {
  try {
    const dir = imgDir();
    for (const f of fs.readdirSync(dir)) {
      const m = /^(.+?)\.(jpg|jpeg|png)$/i.exec(f);
      if (!m) continue;
      const stem = m[1], ext = m[2].toLowerCase() === 'png' ? '.png' : '.jpg';
      const cleaned = safeKey(stem);
      if (!cleaned || cleaned === stem) continue;
      const targetPng = path.join(dir, cleaned + '.png');
      const targetJpg = path.join(dir, cleaned + '.jpg');
      if (!fs.existsSync(targetPng) && !fs.existsSync(targetJpg)) {
        fs.renameSync(path.join(dir, f), path.join(dir, cleaned + ext));
      }
    }
  } catch (e) {}
}

const autosavePath = () => path.join(app.getPath('userData'), 'autosave.catalogo');
const dbPath = () => path.join(app.getPath('userData'), 'produtos_db.json');
const sessionPath = () => path.join(app.getPath('userData'), 'session.json');
ipcMain.handle('db-load', () => {
  try { return fs.existsSync(dbPath()) ? JSON.parse(fs.readFileSync(dbPath(), 'utf8')) : {}; } catch (e) { return {}; }
});
ipcMain.handle('db-save', (e, obj) => {
  fs.writeFileSync(dbPath(), JSON.stringify(obj || {}));
  return true;
});
ipcMain.on('db-save-sync', (e, obj) => {
  try { fs.writeFileSync(dbPath(), JSON.stringify(obj || {})); } catch (err) {}
  e.returnValue = true;
});
ipcMain.handle('session-get', () => {
  try { return fs.existsSync(sessionPath()) ? JSON.parse(fs.readFileSync(sessionPath(), 'utf8')) : {}; } catch (e) { return {}; }
});
ipcMain.handle('session-set', (e, obj) => {
  try { fs.writeFileSync(sessionPath(), JSON.stringify(obj || {})); } catch (err) {}
  return true;
});
const stylesPath = () => path.join(app.getPath('userData'), 'estilos.json');
ipcMain.handle('styles-list', () => {
  try { return fs.existsSync(stylesPath()) ? JSON.parse(fs.readFileSync(stylesPath(), 'utf8')) : []; } catch (e) { return []; }
});
ipcMain.handle('styles-save', (e, list) => {
  try { fs.writeFileSync(stylesPath(), JSON.stringify(list || [])); } catch (err) {}
  return true;
});
const catGroupsPath = () => path.join(app.getPath('userData'), 'grupos_categorias.json');
ipcMain.handle('catgroups-list', () => {
  try { return fs.existsSync(catGroupsPath()) ? JSON.parse(fs.readFileSync(catGroupsPath(), 'utf8')) : []; } catch (e) { return []; }
});
ipcMain.handle('catgroups-save', (e, list) => {
  try { fs.writeFileSync(catGroupsPath(), JSON.stringify(list || [])); } catch (err) {}
  return true;
});
ipcMain.handle('search-images', async (e, query) => {
  try {
    const q = encodeURIComponent(String(query || '').trim());
    if (!q) return { ok: true, items: [] };
    const r = await fetch(`https://www.bing.com/images/search?q=${q}&form=HDRSC2`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'pt-BR,pt;q=0.9'
      }
    });
    if (!r.ok) return { ok: false, error: 'HTTP ' + r.status };
    const html = await r.text();
    const items = [];
    for (const m of html.matchAll(/m="(\{[^"]*?murl[^"]*?\})"/g)) {
      if (items.length >= 36) break;
      try {
        const o = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
        if (o.murl || o.turl) items.push({ murl: o.murl || o.turl, turl: o.turl || o.murl });
      } catch (err) {}
    }
    return { ok: true, items };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

// ---- Backup de imagens por código (Documentos\Central Catalogo\Imagens) ----
const imgDir = () => { const d = path.join(app.getPath('documents'), 'Central Catalogo', 'Imagens'); fs.mkdirSync(d, { recursive: true }); return d; };
const rawSafeKey = k => String(k || '').trim().replace(/[^A-Za-z0-9_-]/g, '_');
const safeKey = k => {
  let s = String(k || '').trim();
  if (!s) return '';
  s = s.replace(/(?:[_.,/\\\s]+0+)+$/, '');
  return s.replace(/[^A-Za-z0-9_-]/g, '_').replace(/_+$/, '');
};
ipcMain.handle('img-dir', () => imgDir());
ipcMain.handle('img-open', () => shell.openPath(imgDir()));
ipcMain.handle('img-index', () => {
  const keys = new Set();
  for (const f of fs.readdirSync(imgDir())) {
    if (/\.(jpg|jpeg|png)$/i.test(f)) {
      const stem = f.replace(/\.(jpg|jpeg|png)$/i, '');
      keys.add(stem);
      const ck = safeKey(stem);
      if (ck) keys.add(ck);
    }
  }
  return [...keys];
});
ipcMain.handle('img-save', (e, key, dataUrl) => {
  key = safeKey(key); const m = /^data:image\/(jpeg|png);base64,(.+)$/.exec(dataUrl || '');
  if (!key || !m) return false;
  const ext = m[1] === 'png' ? '.png' : '.jpg';
  const other = ext === '.png' ? '.jpg' : '.png';
  fs.rmSync(path.join(imgDir(), key + other), { force: true });
  fs.writeFileSync(path.join(imgDir(), key + ext), Buffer.from(m[2], 'base64'));
  return true;
});
ipcMain.handle('img-load-many', (e, keys) => {
  const out = {};
  const dir = imgDir();
  for (const k of keys) {
    const sk = safeKey(k), rk = rawSafeKey(k);
    const candidates = [...new Set([sk, rk, sk ? sk + '_0' : ''].filter(Boolean))];
    for (const c of candidates) {
      const fp = path.join(dir, c + '.png');
      const fj = path.join(dir, c + '.jpg');
      const fje = path.join(dir, c + '.jpeg');
      if (fs.existsSync(fp)) { out[k] = 'data:image/png;base64,' + fs.readFileSync(fp).toString('base64'); break; }
      if (fs.existsSync(fj)) { out[k] = 'data:image/jpeg;base64,' + fs.readFileSync(fj).toString('base64'); break; }
      if (fs.existsSync(fje)) { out[k] = 'data:image/jpeg;base64,' + fs.readFileSync(fje).toString('base64'); break; }
    }
  }
  return out;
});

// ---- Biblioteca de catálogos (vários catálogos, salvos automaticamente) ----
const catDir = () => { const d = path.join(app.getPath('userData'), 'catalogos'); fs.mkdirSync(d, { recursive: true }); return d; };
const idxPath = () => path.join(catDir(), 'index.json');
const readIdx = () => { try { return JSON.parse(fs.readFileSync(idxPath(), 'utf8')); } catch (e) { return []; } };
ipcMain.handle('cat-list', () => readIdx());
ipcMain.handle('cat-save', (e, id, json, meta) => {
  fs.writeFileSync(path.join(catDir(), id + '.catalogo'), json);
  const idx = readIdx().filter(m => m.id !== id);
  idx.push({ ...meta, id, updated: Date.now() });
  fs.writeFileSync(idxPath(), JSON.stringify(idx));
  return true;
});
ipcMain.on('cat-save-sync', (e, id, json, meta) => {
  try {
    fs.writeFileSync(path.join(catDir(), id + '.catalogo'), json);
    const idx = readIdx().filter(m => m.id !== id);
    idx.push({ ...meta, id, updated: Date.now() });
    fs.writeFileSync(idxPath(), JSON.stringify(idx));
  } catch (err) {}
  e.returnValue = true;
});
ipcMain.handle('cat-load', (e, id) => {
  const f = path.join(catDir(), id + '.catalogo');
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null;
});
ipcMain.handle('cat-delete', (e, id) => {
  fs.rmSync(path.join(catDir(), id + '.catalogo'), { force: true });
  fs.writeFileSync(idxPath(), JSON.stringify(readIdx().filter(m => m.id !== id)));
  return true;
});

ipcMain.handle('save-project', async (e, json, suggested) => {
  const r = await dialog.showSaveDialog(win, {
    title: 'Salvar modelo de catálogo', defaultPath: (suggested || 'meu-catalogo') + '.catalogo',
    filters: [{ name: 'Modelo de Catálogo', extensions: ['catalogo'] }]
  });
  if (r.canceled) return null;
  fs.writeFileSync(r.filePath, json);
  return r.filePath;
});
ipcMain.handle('open-project', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Abrir modelo de catálogo', properties: ['openFile'],
    filters: [{ name: 'Modelo de Catálogo', extensions: ['catalogo', 'json'] }]
  });
  if (r.canceled) return null;
  return { path: r.filePaths[0], json: fs.readFileSync(r.filePaths[0], 'utf8') };
});
ipcMain.handle('open-csv', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Importar planilha', properties: ['openFile'],
    filters: [{ name: 'Planilha CSV/TXT', extensions: ['csv', 'txt'] }]
  });
  if (r.canceled) return null;
  return fs.readFileSync(r.filePaths[0]);
});

ipcMain.handle('export-pdf', async (e, html, suggested, landscape) => {
  const r = await dialog.showSaveDialog(win, {
    title: 'Salvar PDF', defaultPath: (suggested || 'catalogo') + '.pdf',
    filters: [{ name: 'PDF', extensions: ['pdf'] }]
  });
  if (r.canceled) return null;
  const tmp = path.join(os.tmpdir(), 'catalogo_' + Date.now() + '.html');
  fs.writeFileSync(tmp, html);
  const w = new BrowserWindow({ show: false, webPreferences: { offscreen: false } });
  try {
    await w.loadFile(tmp);
    await new Promise(res => setTimeout(res, 500));
    const pdf = await w.webContents.printToPDF({
      printBackground: true, landscape: !!landscape, pageSize: 'A4',
      margins: { marginType: 'none' }, preferCSSPageSize: true
    });
    fs.writeFileSync(r.filePath, pdf);
  } finally { w.destroy(); fs.unlink(tmp, () => {}); }
  return r.filePath;
});

async function fetchBuf(url) {
  const res = await net.fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36',
      'Accept': 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
    }
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return { buf: Buffer.from(await res.arrayBuffer()), type: (res.headers.get('content-type') || '').split(';')[0] };
}
ipcMain.handle('download-image', async (e, url) => {
  try {
    url = String(url || '').trim();
    if (url.startsWith('data:')) {
      const m = url.match(/^data:([^;,]+)?(;base64)?,(.*)$/s);
      if (!m) throw new Error('data URL inválida');
      return { ok: true, mime: m[1] || 'image/png', base64: m[2] ? m[3] : Buffer.from(decodeURIComponent(m[3])).toString('base64') };
    }
    if (!/^https?:\/\//i.test(url)) throw new Error('Link inválido');
    let { buf, type } = await fetchBuf(url);
    if (type.includes('html')) { // fallback: página com og:image
      const html = buf.toString('utf8');
      const m = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i) ||
                html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
      if (!m) throw new Error('O link não é uma imagem');
      ({ buf, type } = await fetchBuf(new URL(m[1].replace(/&amp;/g, '&'), url).href));
    }
    return { ok: true, mime: type || 'application/octet-stream', base64: buf.toString('base64') };
  } catch (err) { return { ok: false, error: String(err.message || err) }; }
});

// ---- Importação em massa de pasta (subpastas com código do sistema) e exportação .zip ----
const IMG_EXTS = /\.(jpg|jpeg|png|webp|gif|bmp|avif|svg)$/i;
const MIME_MAP = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', avif: 'image/avif', svg: 'image/svg+xml' };

ipcMain.handle('pick-folder-images', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Selecionar pasta raiz com subpastas por código do sistema',
    properties: ['openDirectory']
  });
  if (r.canceled || !r.filePaths.length) return null;
  const root = r.filePaths[0];
  const entries = [];
  for (const dirent of fs.readdirSync(root, { withFileTypes: true })) {
    if (!dirent.isDirectory()) continue;
    const sub = path.join(root, dirent.name);
    const files = fs.readdirSync(sub).filter(f => IMG_EXTS.test(f));
    if (files.length) entries.push({ code: dirent.name.trim(), filePath: path.join(sub, files[0]) });
  }
  return { root, entries };
});

ipcMain.handle('read-image-file', (e, filePath) => {
  const ext = path.extname(filePath).toLowerCase().replace('.', '');
  return { mime: MIME_MAP[ext] || 'image/jpeg', base64: fs.readFileSync(filePath).toString('base64') };
});

ipcMain.handle('export-images-zip', async (e, items, suggested) => {
  const r = await dialog.showSaveDialog(win, {
    title: 'Salvar imagens em .zip',
    defaultPath: (suggested || 'imagens-catalogo') + '.zip',
    filters: [{ name: 'Arquivo ZIP', extensions: ['zip'] }]
  });
  if (r.canceled || !r.filePath) return null;
  const zip = new AdmZip();
  const seen = new Set();
  let count = 0;
  for (const it of items) {
    const code = safeKey(it.code);
    if (!code || seen.has(code)) continue;
    const m = /^data:image\/([^;]+);base64,(.+)$/.exec(it.dataUrl || '');
    if (!m) continue;
    seen.add(code);
    const ext = m[1].toLowerCase() === 'png' ? '.png' : '.jpg';
    zip.addFile(`${code}/${code}${ext}`, Buffer.from(m[2], 'base64'));
    count++;
  }
  zip.writeZip(r.filePath);
  return { path: r.filePath, count };
});

// ---- Atualização automática via GitHub Releases (Alexandro1334/central-catalogo) ----
const GH_REPO = 'Alexandro1334/central-catalogo';
function cmpVer(a, b) {
  const pa = String(a).replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d;
  }
  return 0;
}
ipcMain.handle('app-version', () => app.getVersion());
ipcMain.handle('check-update', async () => {
  try {
    const res = await fetch(`https://github.com/${GH_REPO}/releases/latest`, {
      redirect: 'follow',
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
    });
    if (!res.ok) return { ok: false, error: 'HTTP ' + res.status };
    const mTag = res.url.match(/\/releases\/tag\/([^/?#]+)/i);
    if (!mTag) return { ok: true, hasUpdate: false, current: app.getVersion(), latest: app.getVersion() };
    const tag = mTag[1];
    const latest = tag.replace(/^v/i, '');
    const currentVer = app.getVersion();
    if (cmpVer(latest, currentVer) <= 0) {
      return { ok: true, hasUpdate: false, current: currentVer, latest };
    }
    const aRes = await fetch(`https://github.com/${GH_REPO}/releases/expanded_assets/${encodeURIComponent(tag)}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
    });
    if (!aRes.ok) return { ok: false, error: 'HTTP ' + aRes.status };
    const html = await aRes.text();
    const exes = [...html.matchAll(/href="(\/[^"]+\/releases\/download\/[^"]+\.exe)"/gi)]
      .map(x => x[1])
      .filter(u => !/uninstaller/i.test(u));
    if (!exes.length) return { ok: true, hasUpdate: false, current: currentVer, latest };
    const url = 'https://github.com' + exes[0];
    const fileName = decodeURIComponent(exes[0].split('/').pop());
    return { ok: true, hasUpdate: true, current: currentVer, latest, notes: '', url, fileName };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});
ipcMain.handle('app-quit', () => app.quit());
ipcMain.handle('download-install-update', async (e, url, fileName) => {
  try {
    if (!String(url || '').startsWith(`https://github.com/${GH_REPO}/`)) {
      throw new Error('Origem de atualização não autorizada');
    }
    const res = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const total = +(res.headers.get('content-length') || 0);
    const reader = res.body.getReader();
    const chunks = [];
    let got = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(Buffer.from(value));
      got += value.length;
      if (total && win && !win.isDestroyed()) win.webContents.send('update-progress', Math.round((got / total) * 100));
    }
    const dest = path.join(os.tmpdir(), fileName || 'Central_Catalogo_Update.exe');
    fs.writeFileSync(dest, Buffer.concat(chunks));
    await shell.openPath(dest);
    setTimeout(() => app.quit(), 800);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});
