const ipcRenderer = {
  invoke: (ch, ...a) => window.api.invoke(ch, ...a),
  sendSync: (ch, ...a) => window.api.sendSync(ch, ...a),
  on: (ch, fn) => window.api.on(ch, fn),
  removeListener: (ch, fn) => window.api.off(ch, fn),
};
const { TEMPLATES, PRESETS, WORD_FONTS, CSS, buildPages, buildDocument, fmtPrice } = window.api.render;

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

// ---------- Estado ----------
function newProject() {
  return {
    version: 2, id: uid(), name: 'Meu Catálogo',
    products: {}, categories: [],
    settings: {
      bgImage: '', bgOpacity: 30, colors: { bg: '', text: '', card: '', accent: '' },
      template: 'classico', orientation: 'portrait', perRow: 3, rowsPerPage: 0, listRows: 10, accent: '', font: '', radius: '',
      gap: '', cardPadding: '', cardHeight: 0, cardTransparent: false, cardBorder: 'default', borderColor: '', borderWidth: '', cardShadow: 'default',
      imgHeight: 0, imgFit: 'contain', barcodeHeight: 13, descSize: 0, codeSize: 0, priceSize: 0, multiploSize: 0, catSize: 0, textAlign: 'center',
      show: { desc: true, code: true, barcode: true, price: true, multiplo: false },
      header: { enabled: true, title: 'Meu Catálogo', subtitle: '', logo: '' },
      footer: 'Catálogo de produtos',
      cover: { enabled: true, mode: 'auto', full: '', fit: 'cover', title: 'Catálogo de Produtos', subtitle: '', date: new Date().toLocaleDateString('pt-BR'), image: '', bgOpacity: 100, logo: '', logoY: 0, titleSize: 42, subSize: 16, align: 'center', titleColor: '', subColor: '', overlayColor: '', overlayOpacity: 75, showBar: true, logoSize: 40, titleFont: '', titleWeight: '700', titleItalic: false, titleUnderline: false, titleShadow: '', titleY: 0, subFont: '', subWeight: '400', subItalic: false, subUnderline: false, subShadow: '', subY: 0, dateFont: '', dateWeight: '400', dateItalic: false, dateUnderline: false, dateShadow: '', dateY: 0, textShadow: 'none', shadowColor: '#000000', boxShadow: 'none', borderStyle: 'none', borderWidth: 1.5, borderInset: 8, borderColor: '#1f4e8c', footer: '', footerFont: '', footerSize: 10, footerColor: '', footerWeight: '400', footerItalic: false, footerUnderline: false, footerShadow: '', footerY: 0 },
      backCover: { enabled: false, company: '', slogan: '', cnpj: '', phones: '', email: '', website: '', addrCount: 1, addrPerRow: 2, addresses: [{ label: 'Matriz', address: '', phone: '' }], logo: '', useCoverLogo: true, logoPos: 'top', logoAlign: 'center', logoSize: 34, valign: 'center', align: 'center', bgColor: '#ffffff', bgImage: '', bgOpacity: 100, overlayColor: '', overlayOpacity: 0, borderStyle: 'none', borderWidth: 1, borderColor: '', font: '', titleSize: 24, textSize: 11, textColor: '#1e293b', accentColor: '', bold: false, italic: false, underline: false, textShadow: 'none' }
    }
  };
}
let P = null, DB = {}, savedStyles = [];
let filePath = null, dirty = false, selCat = null;
let q = { text: '', page: 0, onlyNoImg: false, onlyNoCat: false };
const PAGE = 50;

let current = false;
function extractVisualStyle(s) {
  const c = JSON.parse(JSON.stringify(s));
  delete c.header?.title; delete c.header?.subtitle; delete c.header?.logo;
  delete c.cover?.title; delete c.cover?.subtitle; delete c.cover?.date; delete c.cover?.logo; delete c.cover?.full;
  if (c.backCover) {
    delete c.backCover.company; delete c.backCover.slogan; delete c.backCover.cnpj;
    delete c.backCover.phones; delete c.backCover.email; delete c.backCover.website;
    delete c.backCover.addresses; delete c.backCover.logo;
  }
  return c;
}
function applyVisualStyle(target, st) {
  const src = JSON.parse(JSON.stringify(st));
  const keepHdr = { ...target.header };
  const keepCov = { ...target.cover };
  const keepBc = { ...target.backCover };
  Object.assign(target, src);
  target.header = { ...keepHdr, ...(src.header || {}), title: keepHdr.title, subtitle: keepHdr.subtitle, logo: keepHdr.logo };
  target.cover = { ...keepCov, ...(src.cover || {}), title: keepCov.title, subtitle: keepCov.subtitle, date: keepCov.date, logo: keepCov.logo, full: keepCov.full };
  target.backCover = { ...keepBc, ...(src.backCover || {}), company: keepBc.company, slogan: keepBc.slogan, cnpj: keepBc.cnpj, phones: keepBc.phones, email: keepBc.email, website: keepBc.website, addresses: keepBc.addresses, logo: keepBc.logo };
}
const normCode = c => {
  let s = String(c || '').trim().replace(/(?:[_.,/\\\s]+0+)+$/, '');
  if (!s) return '';
  if (/^\d+$/.test(s)) return s.replace(/^0+(?=\d)/, '');
  return s.toUpperCase();
};
const normBar = b => {
  const s = String(b || '').trim().replace(/(?:[.,]0+)$/, '');
  return /^\d{6,14}$/.test(s) ? s : '';
};
function mergeProdFields(canon, dup) {
  if (!dup || canon === dup) return canon;
  canon.desc = canon.desc || dup.desc || '';
  canon.code = canon.code || dup.code || '';
  canon.barcode = canon.barcode || dup.barcode || '';
  canon.price = canon.price || dup.price || '';
  canon.image = canon.image || dup.image || '';
  if (!canon.hasMultiplo && dup.hasMultiplo) { canon.hasMultiplo = true; canon.multiplo = dup.multiplo || ''; }
  else if (canon.hasMultiplo && !canon.multiplo && dup.multiplo) canon.multiplo = dup.multiplo;
  return canon;
}
function dedupeDBAndCurrent() {
  const byNc = {}, byNb = {}, remap = {};
  let removed = 0;
  for (const [id, p] of Object.entries(DB)) {
    if (!p || typeof p !== 'object') { delete DB[id]; continue; }
    if (!p.id) p.id = id;
    const nc = normCode(p.code), nb = normBar(p.barcode);
    let canon = nc ? byNc[nc] : (!p.code && nb ? byNb[nb] : null);
    if (canon && canon !== p) {
      if (canon.image && !p.image) {} else if (p.image && !canon.image) canon.image = p.image;
      mergeProdFields(canon, p);
      remap[id] = canon.id;
      delete DB[id];
      removed++;
    } else {
      if (nc && !byNc[nc]) byNc[nc] = p;
      if (nb && !byNb[nb]) byNb[nb] = p;
    }
  }
  if (current && P && P.products) {
    const pNc = {};
    for (const [id, p] of Object.entries(DB)) {
      const nc = normCode(p.code);
      if (nc) pNc[nc] = p;
    }
    for (const [id, p] of Object.entries(P.products)) {
      if (!p || typeof p !== 'object') { delete P.products[id]; continue; }
      const targetId = remap[id];
      if (targetId && DB[targetId]) {
        mergeProdFields(DB[targetId], p);
        P.products[targetId] = DB[targetId];
        if (id !== targetId) delete P.products[id];
        continue;
      }
      const nc = normCode(p.code);
      const match = nc ? (pNc[nc] || null) : null;
      if (match && match.id !== id) {
        mergeProdFields(match, p);
        P.products[match.id] = match;
        remap[id] = match.id;
        delete P.products[id];
        removed++;
      } else {
        if (!p.id) p.id = id;
        if (!DB[id]) DB[id] = p;
        if (nc && !pNc[nc]) pNc[nc] = p;
      }
    }
    if (P.categories && Object.keys(remap).length) {
      P.categories.forEach(c => {
        const seen = new Set();
        c.items = (c.items || []).map(i => remap[i] || i).filter(i => i && !seen.has(i) && seen.add(i));
      });
    }
  }
  return { removed, remap };
}
async function loadDB() {
  try { DB = (await ipcRenderer.invoke('db-load')) || {}; } catch (e) { DB = {}; }
  const d = dedupeDBAndCurrent();
  if (d.removed > 0) await saveDB();
  try { savedStyles = (await ipcRenderer.invoke('styles-list')) || []; } catch (e) { savedStyles = []; }
}
async function saveDB() {
  try { await ipcRenderer.invoke('db-save', DB); } catch (e) {}
}
function slimProject(proj) {
  const used = new Set();
  proj.categories.forEach(c => c.items.forEach(i => used.add(i)));
  const slim = {};
  used.forEach(id => { if (proj.products[id]) slim[id] = proj.products[id]; });
  return { ...proj, products: slim };
}
function metaOf() { return { name: P.name, products: Object.keys(DB).length || Object.keys(P.products).length, items: inAnyCat().size, template: P.settings.template }; }
function saveNow() {
  clearTimeout(touch.t);
  if (!current) return Promise.resolve();
  return ipcRenderer.invoke('cat-save', P.id, JSON.stringify(slimProject(P)), metaOf()).then(() => { dirty = false; const f = $('#fileInfo'); if (f) f.textContent = 'Salvo automaticamente ✓'; });
}
function touch() { dirty = true; clearTimeout(touch.t); touch.t = setTimeout(saveNow, 1000); }
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2800); }
function catOf(id) { return P.categories.filter(c => c.items.includes(id)); }
function inAnyCat() { const s = new Set(); P.categories.forEach(c => c.items.forEach(i => s.add(i))); return s; }

// ---------- Navegação ----------
let tab = 'home';
document.querySelectorAll('nav button').forEach(b => b.onclick = () => go(b.dataset.tab));
let termsAccepted = false;
async function go(t) {
  if (tab !== 'home' && current && dirty) await saveNow();
  tab = t;
  if (current) ipcRenderer.invoke('session-set', { lastCatalogId: P.id, lastTab: t, termsAccepted });
  else if (t === 'home') ipcRenderer.invoke('session-set', { lastCatalogId: null, lastTab: 'home', termsAccepted });
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
  document.querySelectorAll('.proj').forEach(b => b.style.display = current ? '' : 'none');
  document.querySelectorAll('.tab').forEach(s => s.classList.toggle('active', s.id === 'tab-' + t));
  render();
}
function render() {
  const badge = $('#activeCatBadge');
  if (badge) badge.textContent = current ? ('📁 ' + P.name) : '';
  $('#fileInfo').textContent = current ? (dirty ? 'salvando...' : 'salvo ✓') : '';
  ({ home: rHome, produtos: rProdutos, catalogo: rCatalogo, preview: rPreview, grupos: rGrupos, config: rConfig })[tab]();
}

function pageCount() {
  if (!P) return 0;
  const s = P.settings, land = s.orientation === 'landscape';
  const perRow = s.template === 'lista' ? 1 : s.perRow;
  const rows = s.template === 'lista' ? s.listRows : (s.rowsPerPage || ({ 1: 5, 2: 4, 3: 4, 4: 3, 5: 3, 6: 3 }[perRow] - (land ? 1 : 0)));
  let n = s.cover.enabled ? 1 : 0;
  P.categories.forEach(c => { if (c.enabled === false) return; const k = c.items.filter(i => P.products[i]).length; n += Math.ceil(k / (perRow * Math.max(rows, 1))); });
  return n;
}

// ---------- CSV ----------
function decodeBuf(buf) {
  let t = new TextDecoder('utf-8').decode(buf);
  if (t.includes('\uFFFD')) t = new TextDecoder('windows-1252').decode(buf);
  return t.replace(/^\uFEFF/, '');
}
function parseCSV(text) {
  const first = text.split(/\r?\n/, 1)[0];
  const delim = [';', ',', '\t'].map(d => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], cur = '', inq = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inq) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else inq = false; } else cur += c; }
    else if (c === '"') inq = true;
    else if (c === delim) { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
async function importCSV() {
  const buf = await ipcRenderer.invoke('open-csv');
  if (!buf) return;
  const rows = parseCSV(decodeBuf(buf));
  if (!rows.length) return toast('Planilha vazia');
  let map = { desc: 0, code: 1, barcode: 2, price: 3 }, start = 0;
  const h = rows[0].map(x => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
  if (h.some(x => /descri|produto|nome|codigo|barra|ean/.test(x)) && !h.some(x => /^\d{6,}$/.test(x.trim()))) {
    start = 1;
    h.forEach((x, i) => {
      if (/descri|produto|nome/.test(x)) map.desc = i;
      else if (/preco|valor|price/.test(x)) map.price = i;
      else if (/barra|ean|gtin/.test(x)) map.barcode = i;
      else if (/cod|sist|ref|sku/.test(x)) map.code = i;
    });
  }
  const catSel = current ? await askImportCat(rows.length - start) : '';
  if (catSel === undefined) return;
  let cat = null;
  if (current && catSel === '__new') {
    const nm = await askText('Nome da nova categoria:', 'Produtos'); if (!nm) return;
    cat = { id: uid(), name: nm, items: [] }; P.categories.push(cat);
  } else if (current && catSel) cat = P.categories.find(c => c.id === catSel);
  const preDedupe = dedupeDBAndCurrent();
  const byCode = {}, byBar = {}, byDescNoCode = {};
  Object.values(DB).forEach(p => {
    const nc = normCode(p.code), nb = normBar(p.barcode);
    if (nc && !byCode[nc]) byCode[nc] = p;
    if (nb && !byBar[nb]) byBar[nb] = p;
    if (!nc && !nb && p.desc) byDescNoCode[p.desc.trim().toUpperCase()] = p;
  });
  let added = 0, updated = 0;
  for (let i = start; i < rows.length; i++) {
    const r = rows[i];
    const desc = (r[map.desc] || '').trim(), code = (r[map.code] || '').trim(), barcode = (r[map.barcode] || '').trim();
    if (!desc && !code && !barcode) continue;
    const pr = /\d/.test(r[map.price] || '') ? r[map.price].trim() : '';
    const nc = normCode(code), nb = normBar(barcode);
    let p = (nc && byCode[nc]) || null;
    if (!p && nb && byBar[nb]) {
      const bHit = byBar[nb], bNc = normCode(bHit.code);
      if (!nc || !bNc || bNc === nc) p = bHit;
    }
    if (!p && !nc && !nb && desc) p = byDescNoCode[desc.toUpperCase()] || null;
    if (p) {
      Object.assign(p, { desc: desc || p.desc, code: code || p.code, barcode: barcode || p.barcode, price: pr || p.price || '' });
      if (nc && !byCode[nc]) byCode[nc] = p;
      if (nb && !byBar[nb]) byBar[nb] = p;
      updated++;
    } else {
      p = { id: uid() + i, desc, code, barcode, price: pr, hasMultiplo: false, multiplo: '', image: '' };
      DB[p.id] = p;
      if (nc) byCode[nc] = p;
      if (nb) byBar[nb] = p;
      if (!nc && !nb && desc) byDescNoCode[desc.toUpperCase()] = p;
      added++;
    }
    if (current) P.products[p.id] = p;
    if (cat && !cat.items.includes(p.id)) cat.items.push(p.id);
  }
  await saveDB();
  if (current) touch();
  const sy = await syncImages();
  toast(`Banco atualizado: ${added} novos, ${updated} atualizados` + (preDedupe.removed ? `, ${preDedupe.removed} duplicado(s) unificado(s)` : '') + (sy.restored ? `, ${sy.restored} imagens restauradas` : ''));
  render();
}
function askImportCat(n) {
  return new Promise(res => {
    modal(`<h3>Importar ${n.toLocaleString('pt-BR')} linhas</h3>
      <p>Colunas esperadas: <b>descrição ; código sistema ; código de barras ; preço (opcional)</b> (com ou sem cabeçalho).</p>
      <div class="row"><label>Adicionar à categoria</label><select id="icat"><option value="">(somente cadastrar produtos)</option>
      <option value="__new">+ Criar nova categoria com todos</option>${P.categories.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div>
      <div class="row"><button class="b pri" id="ok">Importar</button><button class="b" id="cn">Cancelar</button></div>`);
    $('#ok').onclick = () => { const v = $('#icat').value; closeModal(); res(v); };
    $('#cn').onclick = () => { closeModal(); res(undefined); };
  });
}

// ---------- Modal / prompt ----------
function modal(html, large = false) { $('#modalBox').classList.toggle('modal-lg', !!large); $('#modalBox').innerHTML = html; $('#modal').classList.remove('hidden'); }
function closeModal() { $('#modalBox').classList.remove('modal-lg'); $('#modal').classList.add('hidden'); }
function prompt2(msg, def = '') { return window.prompt ? null : null; }
function askText(title, def = '') {
  return new Promise(res => {
    modal(`<h3>${esc(title)}</h3><div class="row"><input type="text" id="at" class="grow" value="${esc(def)}"></div>
      <div class="row"><button class="b pri" id="ok">OK</button><button class="b" id="cn">Cancelar</button></div>`);
    const i = $('#at'); i.focus(); i.select();
    const done = v => { closeModal(); res(v); };
    $('#ok').onclick = () => done(i.value.trim() || null); $('#cn').onclick = () => done(null);
    i.onkeydown = e => { if (e.key === 'Enter') done(i.value.trim() || null); if (e.key === 'Escape') done(null); };
  });
}

// ---------- Backup de imagens por código ----------
const cleanImgKey = k => {
  let s = String(k || '').trim();
  if (!s) return '';
  s = s.replace(/(?:[_.,/\\\s]+0+)+$/, '');
  return s.replace(/[^A-Za-z0-9_-]/g, '_').replace(/_+$/, '');
};
const imgKey = p => cleanImgKey(p.code || p.barcode);
let imgIdx = new Set();
async function backupOne(p) {
  const k = imgKey(p); if (!k || !p.image) return;
  try { if (await ipcRenderer.invoke('img-save', k, p.image)) imgIdx.add(k); } catch (e) {}
}
// restaura imagens que faltam (a partir da pasta) e salva na pasta as que ainda não estão lá
async function syncImages() {
  const res = { restored: 0, saved: 0 };
  try {
    imgIdx = new Set(await ipcRenderer.invoke('img-index'));
    const allProds = current ? Object.values(P.products) : Object.values(DB);
    const toRestore = [], toSave = [];
    for (const p of allProds) {
      const k = imgKey(p); if (!k) continue;
      if (p.image) { if (!imgIdx.has(k)) { toSave.push(p); imgIdx.add(k); } }
      else if (imgIdx.has(k)) toRestore.push(p);
    }
    for (let i = 0; i < toRestore.length; i += 150) {
      const part = toRestore.slice(i, i + 150);
      const got = await ipcRenderer.invoke('img-load-many', part.map(imgKey));
      part.forEach(p => {
        const d = got[imgKey(p)];
        if (d) { p.image = d; if (DB[p.id]) DB[p.id].image = d; res.restored++; }
      });
    }
    for (const p of toSave) { await ipcRenderer.invoke('img-save', imgKey(p), p.image); res.saved++; }
    if (res.restored) { await saveDB(); if (current) touch(); }
  } catch (e) { console.error(e); }
  return res;
}

// ---------- Imagens ----------
function blobToImageData(blob, max = 700) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(blob), img = new Image();
    img.onload = () => {
      let w = img.naturalWidth || 400, h = img.naturalHeight || 400;
      const k = Math.min(1, max / Math.max(w, h)); w = Math.round(w * k); h = Math.round(h * k);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Formato de imagem não suportado')); };
    img.src = url;
  });
}
async function imageFromUrl(url) {
  const r = await ipcRenderer.invoke('download-image', url);
  if (!r.ok) throw new Error(r.error);
  const bin = window.api.base64ToBytes(r.base64);
  return blobToImageData(new Blob([bin], { type: r.mime }));
}
function pickFile(accept = 'image/*') {
  return new Promise(res => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = accept;
    i.onchange = () => res(i.files[0] || null); i.click();
  });
}
async function pickImageData() { const f = await pickFile(); return f ? blobToImageData(f) : null; }

// ---------- Produtos ----------
const normTxt = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
function buildMatcher(raw) {
  const t = normTxt(raw);
  if (!t) return () => true;
  if (!t.includes('%')) return p => (normTxt(p.desc) + ' ' + normTxt(p.code) + ' ' + normTxt(p.barcode)).includes(t);
  const parts = t.split('%').map(s => s.trim()).filter(Boolean);
  if (!parts.length) return () => true;
  const rx = new RegExp(parts.map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s\\S]*'));
  return p => rx.test(normTxt(p.desc) + ' ' + normTxt(p.code) + ' ' + normTxt(p.barcode));
}
function filtered() {
  const match = buildMatcher(q.text);
  const used = q.onlyNoCat ? inAnyCat() : null;
  return Object.values(P.products).filter(p => {
    if (q.onlyNoImg && p.image) return false;
    if (used && used.has(p.id)) return false;
    return match(p);
  });
}
function rProdutos() {
  const list = filtered(), pages = Math.max(1, Math.ceil(list.length / PAGE));
  q.page = Math.min(q.page, pages - 1);
  const slice = list.slice(q.page * PAGE, q.page * PAGE + PAGE);
  const catOpts = P.categories.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  const el = $('#tab-produtos');
  const keep = document.activeElement && document.activeElement.id === 'qtext';
  const allVals = Object.values(P.products);
  const cntImg = allVals.filter(p => p.image).length, cntPrice = allVals.filter(p => p.price).length;
  el.innerHTML = `<h2>Produtos</h2>
  <div class="mini-stats">
    <div class="mini-stat"><b>${allVals.length.toLocaleString('pt-BR')}</b>produtos</div>
    <div class="mini-stat"><b>${cntImg.toLocaleString('pt-BR')}</b>com foto</div>
    <div class="mini-stat"><b>${(allVals.length - cntImg).toLocaleString('pt-BR')}</b>sem foto</div>
    <div class="mini-stat"><b>${cntPrice.toLocaleString('pt-BR')}</b>com preço</div>
  </div>
  <div class="row">
    <button class="b pri" id="pNew">➕ Novo produto</button>
    <button class="b" id="pGoCfg" title="Importar ou atualizar produtos via planilha CSV">⚙️ Importar / Atualizar CSV</button>
    <button class="b" id="pExpCsv" title="Baixar planilha CSV com os produtos atuais">📤 Exportar CSV</button>
    <button class="b" id="pSync" title="Restaura imagens que faltam e salva as novas na pasta de backup">🔄 Sincronizar imagens</button>
    <button class="b" id="pFolder">📁 Pasta das imagens</button>
    <input type="search" id="qtext" class="grow" placeholder="Buscar por descrição, código ou barras (ex: %leite%)..." value="${esc(q.text)}">
  </div>
  <div class="row">
    <label style="min-width:0"><input type="checkbox" id="qImg" ${q.onlyNoImg ? 'checked' : ''}> só sem imagem</label>
    <label style="min-width:0"><input type="checkbox" id="qCat" ${q.onlyNoCat ? 'checked' : ''}> só fora do catálogo</label>
    <span class="grow"></span>
    <span>Adicionar os <b>${list.length.toLocaleString('pt-BR')}</b> filtrados a:</span>
    <select id="bulkCat"><option value="">(categoria)</option>${catOpts}</select>
    <button class="b" id="bulkAdd">Adicionar</button>
  </div>
  <table><tr><th></th><th>Descrição</th><th>Cód. sistema</th><th>Cód. barras</th><th>Preço</th><th>Categorias</th><th style="width:230px">Ações</th></tr>
  ${slice.map(p => `<tr data-id="${p.id}"><td>${p.image ? `<img class="th" src="${p.image}">` : '<div class="th" style="width:38px;height:38px;background:var(--surface-3);border-radius:4px"></div>'}</td>
   <td>${esc(p.desc)}</td><td>${esc(p.code)}</td><td>${esc(p.barcode)}</td><td>${esc(fmtPrice(p.price))}</td><td>${catOf(p.id).map(c => esc(c.name)).join(', ')}</td>
   <td><select class="addcat"><option value="">+ categoria</option>${catOpts}</select>
   <button class="b sm ed">Editar</button> <button class="b sm red del">🗑</button></td></tr>`).join('') || '<tr><td colspan="7"><i>Nenhum produto. Importe uma planilha ou crie um novo.</i></td></tr>'}
  </table>
  <div class="pager"><button class="b" id="pPrev">◀</button><span>Página ${q.page + 1} de ${pages}</span><button class="b" id="pNext">▶</button></div>`;
  if (keep) { const i = $('#qtext'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
  $('#pGoCfg').onclick = () => go('config');
  $('#pExpCsv').onclick = () => {
    const csv = ['Descricao;Codigo_Sistema;Codigo_Barras;Preco;Multiplo']
      .concat(Object.values(P.products).map(p => [p.desc, p.code, p.barcode, p.price || '', p.hasMultiplo ? p.multiplo : ''].map(v => String(v || '').replace(/;/g, ',')).join(';')))
      .join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = (P.name || 'produtos').replace(/[\\/:*?"<>|]/g, '_') + '.csv';
    a.click(); URL.revokeObjectURL(a.href);
    toast('Planilha CSV exportada');
  };
  $('#pNew').onclick = () => editProduct(null);
  $('#pFolder').onclick = () => ipcRenderer.invoke('img-open');
  $('#pSync').onclick = async () => { toast('Sincronizando...'); const r = await syncImages(); toast(`${r.restored} imagens restauradas, ${r.saved} salvas na pasta de backup`); render(); };
  let tm; $('#qtext').oninput = e => { clearTimeout(tm); tm = setTimeout(() => { q.text = e.target.value; q.page = 0; rProdutos(); }, 250); };
  $('#qImg').onchange = e => { q.onlyNoImg = e.target.checked; q.page = 0; rProdutos(); };
  $('#qCat').onchange = e => { q.onlyNoCat = e.target.checked; q.page = 0; rProdutos(); };
  $('#pPrev').onclick = () => { if (q.page > 0) { q.page--; rProdutos(); } };
  $('#pNext').onclick = () => { if (q.page < pages - 1) { q.page++; rProdutos(); } };
  $('#bulkAdd').onclick = () => {
    const c = P.categories.find(x => x.id === $('#bulkCat').value); if (!c) return toast('Escolha uma categoria');
    let k = 0; list.forEach(p => { if (!c.items.includes(p.id)) { c.items.push(p.id); k++; } });
    touch(); toast(`${k} itens adicionados a "${c.name}"`); rProdutos();
  };
  el.querySelectorAll('tr[data-id]').forEach(tr => {
    const id = tr.dataset.id;
    tr.querySelector('.ed').onclick = () => editProduct(id);
    tr.querySelector('.del').onclick = () => {
      if (!confirm('Excluir este produto?')) return;
      delete P.products[id]; delete DB[id]; P.categories.forEach(c => c.items = c.items.filter(i => i !== id)); saveDB(); touch(); rProdutos();
    };
    tr.querySelector('.addcat').onchange = e => {
      const c = P.categories.find(x => x.id === e.target.value); if (!c) return;
      if (!c.items.includes(id)) c.items.push(id); touch(); toast('Adicionado a "' + c.name + '"'); rProdutos();
    };
  });
}
function editProduct(id, srcObj, onSaved) {
  const pool = srcObj || (current ? P.products : DB);
  const p = id ? { hasMultiplo: false, multiplo: '', ...pool[id] } : { id: uid(), desc: '', code: '', barcode: '', price: '', hasMultiplo: false, multiplo: '', image: '' };
  const draw = () => {
    modal(`<h3>${id ? 'Editar' : 'Novo'} produto</h3>
    <div class="row"><label>Descrição</label><input type="text" id="fd" class="grow" value="${esc(p.desc)}"></div>
    <div class="row"><label>Código sistema</label><input type="text" id="fc" class="grow" value="${esc(p.code)}"></div>
    <div class="row"><label>Código de barras</label><input type="text" id="fb" class="grow" value="${esc(p.barcode)}"></div>
    <div class="row"><label>Preço (R$)</label><input type="text" id="fp" value="${esc(p.price || '')}" placeholder="ex: 12,90"></div>
    <div class="row"><label>Múltiplo (venda)</label>
      <label style="min-width:0"><input type="checkbox" id="fhm" ${p.hasMultiplo ? 'checked' : ''}> Possui múltiplo</label>
      <input type="text" id="fm" class="grow" value="${esc(p.multiplo || '')}" placeholder="ex: 12 un, Cx c/ 6" ${p.hasMultiplo ? '' : 'disabled'}>
    </div>
    <div class="row"><label>Imagem</label><div class="imgbox">${p.image ? `<img src="${p.image}">` : 'sem foto'}</div>
      <div style="display:flex;gap:5px;flex-wrap:wrap"><button class="b pri sm" id="fWebSearch" title="Pesquisar fotos na internet pelo código de barras ou descrição">🔍 Buscar foto na internet</button> <button class="b sm" id="fFile">📁 Anexar arquivo</button> <button class="b sm" id="fCrop" ${p.image ? '' : 'disabled'} title="Dar zoom, remover bordas brancas ou recortar">✂️ Zoom / Recorte</button> <button class="b sm red" id="fClr">Remover</button></div></div>
    <div class="row"><label>Link da imagem</label><input type="text" id="fu" class="grow" placeholder="Cole aqui o link copiado da imagem"><button class="b" id="fDl">⬇️ Baixar</button></div>
    <div class="row"><button class="b pri" id="ok">Salvar</button><button class="b" id="cn">Cancelar</button></div>`);
    const sync = () => {
      p.desc = $('#fd').value.trim(); p.code = $('#fc').value.trim(); p.barcode = $('#fb').value.trim();
      p.price = $('#fp').value.trim(); p.hasMultiplo = $('#fhm').checked; p.multiplo = $('#fm').value.trim();
    };
    $('#fhm').onchange = e => { $('#fm').disabled = !e.target.checked; if (e.target.checked) $('#fm').focus(); };
    $('#fFile').onclick = async () => { sync(); try { const d = await pickImageData(); if (d) p.image = d; } catch (e) { toast(e.message); } draw(); };
    if ($('#fWebSearch')) $('#fWebSearch').onclick = () => { sync(); openWebImageSearch(p, d => { p.image = d; draw(); }, draw); };
    if ($('#fCrop')) $('#fCrop').onclick = () => { sync(); if (p.image) openImageEditor(p.image, d => { p.image = d; draw(); }, draw); };
    $('#fClr').onclick = () => { sync(); p.image = ''; draw(); };
    $('#fDl').onclick = async () => {
      sync(); const u = $('#fu').value; if (!u.trim()) return toast('Cole um link');
      $('#fDl').textContent = 'Baixando...';
      try { p.image = await imageFromUrl(u); toast('Imagem baixada'); } catch (e) { toast('Falha: ' + e.message); }
      draw();
    };
    $('#cn').onclick = closeModal;
    $('#ok').onclick = () => {
      sync(); if (!p.desc && !p.code) return toast('Informe ao menos descrição ou código');
      if (srcObj) srcObj[p.id] = p;
      if (current) P.products[p.id] = p;
      DB[p.id] = { ...p }; saveDB(); if (current) touch(); backupOne(p); closeModal();
      if (onSaved) onSaved(p); else render();
    };
  };
  draw();
}

function autoTrimWhite(img) {
  const w = img.naturalWidth, h = img.naturalHeight;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, w, h).data;
  let top = h, left = w, right = 0, bottom = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] > 20 && (d[i] < 242 || d[i + 1] < 242 || d[i + 2] < 242)) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  if (right <= left || bottom <= top) return null;
  const padX = Math.round((right - left) * 0.02), padY = Math.round((bottom - top) * 0.02);
  left = Math.max(0, left - padX); top = Math.max(0, top - padY);
  right = Math.min(w - 1, right + padX); bottom = Math.min(h - 1, bottom + padY);
  return {
    cL: Math.round((left / w) * 100),
    cR: Math.round(((w - 1 - right) / w) * 100),
    cT: Math.round((top / h) * 100),
    cB: Math.round(((h - 1 - bottom) / h) * 100)
  };
}

function removeBackgroundFlood(srcImg, tol = 32) {
  const w = srcImg.naturalWidth, h = srcImg.naturalHeight;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.drawImage(srcImg, 0, 0);
  const im = g.getImageData(0, 0, w, h), d = im.data;
  const n = w * h;
  const vis = new Uint8Array(n);
  const q = new Int32Array(n);
  let head = 0, tail = 0;

  // Amostra a cor média dos 4 cantos como referência de fundo
  const corners = [0, w - 1, (h - 1) * w, n - 1];
  let br = 0, bg = 0, bb = 0, cnt = 0;
  for (const p of corners) {
    const o = p * 4;
    if (d[o + 3] > 20) { br += d[o]; bg += d[o + 1]; bb += d[o + 2]; cnt++; }
  }
  if (!cnt) return c;
  br /= cnt; bg /= cnt; bb /= cnt;
  const maxDist = tol * 1.75;

  const push = idx => {
    if (idx < 0 || idx >= n || vis[idx]) return;
    const o = idx * 4;
    if (d[o + 3] < 15) { vis[idx] = 1; q[tail++] = idx; return; }
    const dist = Math.hypot(d[o] - br, d[o + 1] - bg, d[o + 2] - bb);
    if (dist <= maxDist) { vis[idx] = 1; q[tail++] = idx; }
  };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 1; y < h - 1; y++) { push(y * w); push(y * w + w - 1); }

  while (head < tail) {
    const idx = q[head++];
    d[idx * 4 + 3] = 0;
    const x = idx % w, y = (idx - x) / w;
    if (x > 0) push(idx - 1);
    if (x < w - 1) push(idx + 1);
    if (y > 0) push(idx - w);
    if (y < h - 1) push(idx + w);
  }
  // Suavização leve na borda (1px)
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x, o = idx * 4;
      if (d[o + 3] > 0 && (vis[idx - 1] || vis[idx + 1] || vis[idx - w] || vis[idx + w])) {
        const dist = Math.hypot(d[o] - br, d[o + 1] - bg, d[o + 2] - bb);
        if (dist < maxDist * 1.35) d[o + 3] = Math.round(d[o + 3] * 0.45);
      }
    }
  }
  g.putImageData(im, 0, 0);
  return c;
}

function openImageEditor(dataUrl, onApply, onCancel) {
  const img = new Image();
  img.onload = () => {
    let zoom = 1, panX = 0, panY = 0, cT = 0, cB = 0, cL = 0, cR = 0;
    let bgRemoved = false, bgTol = 32, activeSrc = img;
    modal(`<h3>✂️ Ajustar Imagem (Zoom, Recorte e Fundo)</h3>
      <p class="small" style="color:var(--muted);margin:-4px 0 10px">Arraste a imagem para posicionar, dê zoom, recorte ou remova o fundo.</p>
      <div style="display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap">
        <canvas id="edCvs" width="300" height="300" style="border:2px solid var(--border);border-radius:10px;background:#fff;cursor:grab;flex-shrink:0"></canvas>
        <div style="flex:1;min-width:210px;display:flex;flex-direction:column;gap:8px">
          <div style="display:flex;gap:6px">
            <button type="button" class="b pri sm" id="edRmBg" style="flex:1" title="Remove o fundo conectado às bordas da imagem deixando transparente">🎭 Remover Fundo</button>
            <button type="button" class="b sm" id="edTrim" style="flex:1" title="Recorta sobras brancas das bordas">✨ Tirar Bordas</button>
          </div>
          <div class="pv-row"><label>Tolerância</label><input type="range" id="edTol" min="8" max="85" value="32"><span class="pv-val" id="edTolV">32</span></div>
          <div class="pv-row"><label>Zoom</label><input type="range" id="edZoom" min="100" max="300" value="100"><span class="pv-val" id="edZoomV">100%</span></div>
          <div class="pv-sep"><span>Recorte nas bordas (%)</span></div>
          <div class="pv-row"><label>Topo</label><input type="range" id="edT" min="0" max="45" value="0"><span class="pv-val" id="edTV">0%</span></div>
          <div class="pv-row"><label>Baixo</label><input type="range" id="edB" min="0" max="45" value="0"><span class="pv-val" id="edBV">0%</span></div>
          <div class="pv-row"><label>Esquerda</label><input type="range" id="edL" min="0" max="45" value="0"><span class="pv-val" id="edLV">0%</span></div>
          <div class="pv-row"><label>Direita</label><input type="range" id="edR" min="0" max="45" value="0"><span class="pv-val" id="edRV">0%</span></div>
          <button type="button" class="b sm" id="edReset">↺ Resetar ajustes</button>
        </div>
      </div>
      <div class="row" style="margin-top:14px"><button class="b pri" id="edOk">✅ Aplicar na foto</button><button class="b" id="edCn">Cancelar</button></div>`);

    const cvs = $('#edCvs');
    const renderEd = (targetCvs = cvs, outSize = 300, forExport = false) => {
      const ctx = targetCvs.getContext('2d');
      ctx.clearRect(0, 0, outSize, outSize);
      if (bgRemoved && !forExport) {
        for (let y = 0; y < outSize; y += 12) {
          for (let x = 0; x < outSize; x += 12) {
            ctx.fillStyle = ((x / 12 + y / 12) % 2 === 0) ? '#f1f5f9' : '#cbd5e1';
            ctx.fillRect(x, y, 12, 12);
          }
        }
      } else if (!bgRemoved) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, outSize, outSize);
      }
      const w0 = activeSrc.naturalWidth || activeSrc.width;
      const h0 = activeSrc.naturalHeight || activeSrc.height;
      const sx = (cL / 100) * w0;
      const sy = (cT / 100) * h0;
      const sw = Math.max(10, w0 * (1 - (cL + cR) / 100));
      const sh = Math.max(10, h0 * (1 - (cT + cB) / 100));
      const fit = Math.min(outSize / sw, outSize / sh) * zoom;
      const dw = sw * fit, dh = sh * fit;
      const scaleOut = outSize / 300;
      const dx = (outSize - dw) / 2 + panX * scaleOut;
      const dy = (outSize - dh) / 2 + panY * scaleOut;
      ctx.drawImage(activeSrc, sx, sy, sw, sh, dx, dy, dw, dh);
    };
    const syncSliders = () => {
      $('#edZoom').value = Math.round(zoom * 100); $('#edZoomV').textContent = Math.round(zoom * 100) + '%';
      $('#edT').value = cT; $('#edTV').textContent = cT + '%';
      $('#edB').value = cB; $('#edBV').textContent = cB + '%';
      $('#edL').value = cL; $('#edLV').textContent = cL + '%';
      $('#edR').value = cR; $('#edRV').textContent = cR + '%';
      renderEd();
    };
    $('#edRmBg').onclick = () => {
      activeSrc = removeBackgroundFlood(img, bgTol);
      bgRemoved = true;
      $('#edRmBg').classList.add('on');
      renderEd();
      toast('Fundo removido! Ajuste a tolerância se precisar.');
    };
    $('#edTol').oninput = e => {
      bgTol = +e.target.value;
      $('#edTolV').textContent = bgTol;
      if (bgRemoved) { activeSrc = removeBackgroundFlood(img, bgTol); renderEd(); }
    };
    $('#edZoom').oninput = e => { zoom = +e.target.value / 100; $('#edZoomV').textContent = e.target.value + '%'; renderEd(); };
    $('#edT').oninput = e => { cT = Math.min(+e.target.value, 90 - cB); syncSliders(); };
    $('#edB').oninput = e => { cB = Math.min(+e.target.value, 90 - cT); syncSliders(); };
    $('#edL').oninput = e => { cL = Math.min(+e.target.value, 90 - cR); syncSliders(); };
    $('#edR').oninput = e => { cR = Math.min(+e.target.value, 90 - cL); syncSliders(); };
    $('#edTrim').onclick = () => {
      const tr = autoTrimWhite(img);
      if (!tr) return toast('Não foi possível detectar bordas brancas');
      cT = Math.min(45, tr.cT); cB = Math.min(45, tr.cB); cL = Math.min(45, tr.cL); cR = Math.min(45, tr.cR);
      panX = 0; panY = 0;
      syncSliders();
      toast('Bordas brancas removidas!');
    };
    $('#edReset').onclick = () => { zoom = 1; panX = 0; panY = 0; cT = cB = cL = cR = 0; bgRemoved = false; activeSrc = img; $('#edRmBg').classList.remove('on'); syncSliders(); };

    let dragging = false, lx = 0, ly = 0;
    cvs.onmousedown = e => { dragging = true; lx = e.clientX; ly = e.clientY; cvs.style.cursor = 'grabbing'; };
    window.addEventListener('mouseup', () => { dragging = false; if (cvs) cvs.style.cursor = 'grab'; });
    window.addEventListener('mousemove', e => {
      if (!dragging) return;
      panX += e.clientX - lx; panY += e.clientY - ly;
      lx = e.clientX; ly = e.clientY;
      renderEd();
    });
    cvs.addEventListener('wheel', e => {
      e.preventDefault();
      zoom = Math.min(3, Math.max(1, +(zoom + (e.deltaY < 0 ? 0.1 : -0.1)).toFixed(2)));
      syncSliders();
    }, { passive: false });

    $('#edCn').onclick = () => onCancel && onCancel();
    $('#edOk').onclick = () => {
      const out = document.createElement('canvas'); out.width = 700; out.height = 700;
      renderEd(out, 700, true);
      onApply(bgRemoved ? out.toDataURL('image/png') : out.toDataURL('image/jpeg', 0.88));
    };
    renderEd();
  };
  img.src = dataUrl;
}

function openWebImageSearch(p, onPick, onCancel) {
  const initQ = (p.barcode || p.desc || '').trim();
  modal(`<h3>🔍 Buscar foto na internet</h3>
    <div class="row" style="margin-bottom:8px;gap:6px">
      <button type="button" class="b sm" id="wsByBar" ${p.barcode ? '' : 'disabled'}>📊 Cód. Barras (${esc(p.barcode || '—')})</button>
      <button type="button" class="b sm" id="wsByDesc" ${p.desc ? '' : 'disabled'}>📝 Descrição</button>
      <button type="button" class="b sm" id="wsByBoth" ${p.barcode && p.desc ? '' : 'disabled'}>📊+📝 Ambos</button>
    </div>
    <div class="row" style="margin-bottom:10px">
      <input type="text" id="wsQ" class="grow" value="${esc(initQ)}" placeholder="Digite a descrição, marca ou código de barras...">
      <button type="button" class="b pri" id="wsGo">🔍 Pesquisar</button>
      <button type="button" class="b" id="wsCancel">Voltar</button>
    </div>
    <div id="wsStatus" class="small" style="color:var(--muted);margin-bottom:6px">Clique em uma imagem para selecioná-la:</div>
    <div id="wsGrid" class="img-grid"></div>`, true);

  const runSearch = async () => {
    const q = $('#wsQ').value.trim();
    if (!q) return toast('Digite algo para pesquisar');
    $('#wsStatus').textContent = 'Buscando imagens para "' + q + '"...';
    $('#wsGrid').innerHTML = '<div style="padding:20px;color:var(--muted)">Carregando...</div>';
    const r = await ipcRenderer.invoke('search-images', q);
    if (!r || !r.ok) {
      $('#wsStatus').textContent = 'Erro na busca: ' + (r?.error || 'sem conexão');
      $('#wsGrid').innerHTML = '';
      return;
    }
    if (!r.items.length) {
      $('#wsStatus').textContent = 'Nenhuma imagem encontrada. Tente editar o texto da busca.';
      $('#wsGrid').innerHTML = '';
      return;
    }
    $('#wsStatus').textContent = `${r.items.length} foto(s) encontrada(s) — clique na foto desejada:`;
    $('#wsGrid').innerHTML = r.items.map((it, idx) => `<div class="img-pick" data-idx="${idx}" title="Clique para usar esta foto"><img src="${esc(it.turl)}" loading="lazy"></div>`).join('');
    document.querySelectorAll('#wsGrid .img-pick').forEach(card => {
      card.onclick = async () => {
        const it = r.items[+card.dataset.idx];
        $('#wsStatus').textContent = 'Baixando foto selecionada...';
        try {
          let dataUrl;
          try { dataUrl = await imageFromUrl(it.murl); } catch (e) { dataUrl = await imageFromUrl(it.turl); }
          toast('Foto selecionada!');
          onPick(dataUrl);
        } catch (err) {
          toast('Não foi possível baixar esta foto, tente outra');
          $('#wsStatus').textContent = 'Falha ao baixar essa foto — tente clicar em outra:';
        }
      };
    });
  };
  $('#wsByBar').onclick = () => { $('#wsQ').value = p.barcode; runSearch(); };
  $('#wsByDesc').onclick = () => { $('#wsQ').value = p.desc; runSearch(); };
  $('#wsByBoth').onclick = () => { $('#wsQ').value = (p.barcode + ' ' + p.desc).trim(); runSearch(); };
  $('#wsGo').onclick = runSearch;
  $('#wsQ').onkeydown = e => { if (e.key === 'Enter') runSearch(); };
  $('#wsCancel').onclick = () => onCancel && onCancel();
  if (initQ) runSearch();
}

// ---------- Categorias e Grupos Salvos ----------
async function saveCategoryGroup(cat) {
  const name = await askText('Nome do grupo para salvar:', cat.name);
  if (!name) return;
  const products = {};
  for (const id of cat.items) { if (P.products[id]) products[id] = P.products[id]; }
  const groups = (await ipcRenderer.invoke('catgroups-list')) || [];
  groups.unshift({ id: uid(), name, updated: Date.now(), items: [...cat.items], products });
  await ipcRenderer.invoke('catgroups-save', groups);
  toast(`Grupo "${name}" salvo com ${cat.items.length} itens!`);
}
async function openCategoryGroupsModal() {
  const drawGroups = async () => {
    const groups = (await ipcRenderer.invoke('catgroups-list')) || [];
    modal(`<h3>📂 Grupos de Categorias Salvos</h3>
      <p class="small" style="color:var(--muted);margin:-4px 0 10px">Importe uma categoria salva anteriormente já com todos os produtos, preços e fotos.</p>
      ${groups.length ? `<div style="display:flex;flex-direction:column;gap:8px;max-height:55vh;overflow-y:auto">
        ${groups.map(g => {
          const withImg = Object.values(g.products || {}).filter(x => x.image).length;
          return `<div class="card-box" style="margin:0;padding:10px 14px;display:flex;align-items:center;gap:10px">
            <div style="flex:1"><b>${esc(g.name)}</b><br><span class="small" style="color:var(--muted)">${g.items.length} itens • ${withImg} com foto • ${new Date(g.updated).toLocaleDateString('pt-BR')}</span></div>
            <button class="b pri sm" data-gimp="${g.id}">➕ Importar</button>
            <button class="b sm red" data-gdel="${g.id}" title="Excluir grupo">🗑️</button>
          </div>`;
        }).join('')}
      </div>` : '<i>Nenhum grupo salvo ainda. Crie uma categoria, adicione os produtos e clique em "💾 Salvar Grupo".</i>'}
      <div class="row" style="margin-top:14px"><button class="b" id="gClose">Fechar</button></div>`);
    $('#gClose').onclick = closeModal;
    document.querySelectorAll('[data-gimp]').forEach(b => b.onclick = async () => {
      const g = groups.find(x => x.id === b.dataset.gimp);
      if (!g) return;
      for (const [id, prod] of Object.entries(g.products || {})) {
        const cur = P.products[id] || DB[id];
        const merged = cur ? { ...cur, ...prod, image: prod.image || cur.image } : { ...prod };
        P.products[id] = merged;
        DB[id] = { ...merged };
        if (merged.image) backupOne(merged);
      }
      const newCat = { id: uid(), name: g.name, enabled: true, items: [...g.items] };
      P.categories.push(newCat);
      selCat = newCat.id;
      await saveDB(); touch(); closeModal();
      toast(`Grupo "${g.name}" importado com ${newCat.items.length} itens!`);
      rCatalogo();
    });
    document.querySelectorAll('[data-gdel]').forEach(b => b.onclick = async () => {
      const next = groups.filter(x => x.id !== b.dataset.gdel);
      await ipcRenderer.invoke('catgroups-save', next);
      drawGroups();
    });
  };
  return drawGroups();
}

let catSearchText = '';
function rCatalogo() {
  if (!P.categories.find(c => c.id === selCat)) selCat = P.categories[0]?.id || null;
  const cat = P.categories.find(c => c.id === selCat);
  $('#tab-catalogo').innerHTML = `<h2>Categorias / Seções</h2>
  <div class="split">
   <div class="card-box catlist" style="padding:12px">
    <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:8px">
      <button class="b pri sm" id="cAdd" style="width:100%">➕ Nova categoria</button>
      <button class="b sm" id="cImpGrp" style="width:100%" title="Importar categoria salva de outro catálogo com fotos">📂 Importar Grupo Salvo</button>
    </div>
    ${P.categories.map(c => `<div class="item ${c.id === selCat ? 'sel' : ''} ${c.enabled === false ? 'off' : ''}" data-id="${c.id}" draggable="true"><span class="drag-handle" title="Arrastar para reordenar">⋮⋮</span><input type="checkbox" class="cat-chk" data-chk="${c.id}" ${c.enabled !== false ? 'checked' : ''} title="Ativar/desativar categoria no catálogo"><span class="n">${esc(c.name)}</span><span class="cnt">${c.items.length}</span></div>`).join('') || '<i>Nenhuma categoria.</i>'}
   </div>
   <div class="card-box" style="padding:14px">${cat ? `
    <div class="row"><h3 class="grow" style="margin:0">${esc(cat.name)} <small style="color:var(--muted)">(${cat.items.length})</small></h3>
      <label style="min-width:0;display:flex;align-items:center;gap:4px;font-size:12.5px;cursor:pointer"><input type="checkbox" id="cEn" ${cat.enabled !== false ? 'checked' : ''}> Ativa</label>
      <button class="b sm" id="cSaveGrp" title="Salvar esta categoria com produtos e fotos para reutilizar em outros catálogos">💾 Salvar Grupo</button>
      <button class="b sm" id="cSortAz" title="Ordenar produtos de A a Z">🔤 A–Z</button>
      <button class="b sm" id="cSortCd" title="Ordenar por código do sistema">🔢 Código</button>
      <button class="b sm" id="cRen">Renomear</button><button class="b sm red" id="cDel">Excluir</button></div>
    <div class="row"><input type="search" id="cSearch" class="grow" value="${esc(catSearchText)}" placeholder="Buscar produto para adicionar (ex: %leite%)..."></div>
    <div id="cRes"></div>
    <div class="cat-scroll"><table class="cat-table"><tr><th style="width:24px"></th><th>#</th><th></th><th>Descrição</th><th>Código</th><th>Preço</th><th>Múltiplo</th><th style="width:105px">Ações</th></tr>
    ${cat.items.map((id, i) => { const p = P.products[id]; if (!p) return ''; return `<tr data-id="${id}" draggable="true"><td><span class="drag-handle" title="Arrastar para reordenar">⋮⋮</span></td><td>${i + 1}</td><td>${p.image ? `<img class="th" src="${p.image}">` : ''}</td><td>${esc(p.desc)}</td><td>${esc(p.code)}</td><td>${esc(fmtPrice(p.price) || '—')}</td><td>${p.hasMultiplo && p.multiplo ? `<span class="badge-mult">${esc(p.multiplo)}</span>` : '<span style="color:#aaa">—</span>'}</td>
     <td><div class="actions-inline"><button class="b sm ed">Editar</button><button class="b sm red rm" title="Tirar da categoria">🗑️</button></div></td></tr>`; }).join('') || '<tr><td colspan="8"><i>Categoria vazia. Busque acima ou use a aba Produtos.</i></td></tr>'}</table></div>` : '<i>Crie uma categoria para começar.</i>'}</div>
  </div>`;
  $('#cAdd').onclick = async () => { const n = await askText('Nome da categoria'); if (!n) return; const c = { id: uid(), name: n, enabled: true, items: [] }; P.categories.push(c); selCat = c.id; touch(); rCatalogo(); };
  $('#cImpGrp').onclick = openCategoryGroupsModal;
  let dragCatId = null;
  document.querySelectorAll('.catlist .item').forEach(el => {
    const cid = el.dataset.id;
    el.onclick = e => { if (e.target.classList.contains('cat-chk')) return; selCat = cid; rCatalogo(); };
    el.ondragstart = e => { dragCatId = cid; el.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; };
    el.ondragend = () => { dragCatId = null; document.querySelectorAll('.catlist .item').forEach(x => x.classList.remove('dragging', 'drag-over')); };
    el.ondragover = e => { if (!dragCatId || dragCatId === cid) return; e.preventDefault(); el.classList.add('drag-over'); };
    el.ondragleave = () => el.classList.remove('drag-over');
    el.ondrop = e => {
      e.preventDefault(); el.classList.remove('drag-over');
      if (!dragCatId || dragCatId === cid) return;
      const from = P.categories.findIndex(c => c.id === dragCatId), to = P.categories.findIndex(c => c.id === cid);
      if (from < 0 || to < 0) return;
      const [moved] = P.categories.splice(from, 1);
      P.categories.splice(to, 0, moved);
      touch(); rCatalogo();
    };
  });
  document.querySelectorAll('.cat-chk').forEach(chk => {
    chk.onchange = e => {
      const c = P.categories.find(x => x.id === chk.dataset.chk);
      if (c) { c.enabled = e.target.checked; touch(); rCatalogo(); }
    };
  });
  if (!cat) return;
  $('#cEn').onchange = e => { cat.enabled = e.target.checked; touch(); rCatalogo(); };
  $('#cSaveGrp').onclick = () => saveCategoryGroup(cat);
  $('#cSortAz').onclick = () => { cat.items.sort((a, b) => (P.products[a]?.desc || '').localeCompare(P.products[b]?.desc || '', 'pt-BR')); touch(); rCatalogo(); };
  $('#cSortCd').onclick = () => { cat.items.sort((a, b) => (P.products[a]?.code || '').localeCompare(P.products[b]?.code || '', 'pt-BR', { numeric: true })); touch(); rCatalogo(); };
  $('#cRen').onclick = async () => { const n = await askText('Novo nome', cat.name); if (n) { cat.name = n; touch(); rCatalogo(); } };
  $('#cDel').onclick = () => { if (confirm('Excluir a categoria "' + cat.name + '"? (os produtos continuam cadastrados)')) { P.categories = P.categories.filter(c => c !== cat); touch(); rCatalogo(); } };
  const runCatSearch = () => {
    const raw = catSearchText;
    if (raw.replace(/%/g, '').trim().length < 2) { $('#cRes').innerHTML = ''; return; }
    const match = buildMatcher(raw);
    const allMatches = Object.values(P.products).filter(p => !cat.items.includes(p.id) && match(p));
    const shown = allMatches.slice(0, 200);
    $('#cRes').innerHTML = `<div style="border:1px solid var(--border);border-radius:8px;margin-bottom:10px;background:var(--surface-2)">
      <div class="row" style="padding:5px 10px;margin:0;border-bottom:1px solid var(--border);justify-content:space-between">
        <span class="small" style="color:var(--muted)"><b>${allMatches.length.toLocaleString('pt-BR')}</b> mercadoria(s) encontrada(s)${allMatches.length > 200 ? ' (exibindo 200)' : ''}</span>
        ${allMatches.length ? `<button class="b sm pri" id="cAddAll">➕ Adicionar todos (${allMatches.length})</button>` : ''}
      </div>
      <div style="max-height:240px;overflow-y:auto">${shown.map(p => `<div class="sr-row">
        ${p.image ? `<img class="sr-th" src="${p.image}">` : `<div class="sr-th">📦</div>`}
        <span class="sr-code" title="Código do sistema">${esc(p.code || '—')}</span>
        <span class="sr-desc" title="${esc(p.desc)}">${esc(p.desc)}</span>
        <span class="sr-bar" title="Código de barras">${p.barcode ? esc(p.barcode) : '—'}</span>
        ${p.price ? `<span class="sr-price">${esc(fmtPrice(p.price))}</span>` : '<span></span>'}
        <button class="b sm pri" data-add="${p.id}">Adicionar</button>
      </div>`).join('') || '<i style="padding:8px;display:block">Nada encontrado</i>'}</div>
    </div>`;
    if ($('#cAddAll')) $('#cAddAll').onclick = () => {
      allMatches.forEach(p => { if (!cat.items.includes(p.id)) cat.items.push(p.id); });
      touch(); toast(`${allMatches.length} itens adicionados a "${cat.name}"`); rCatalogo();
    };
    document.querySelectorAll('[data-add]').forEach(b => b.onclick = () => { cat.items.push(b.dataset.add); touch(); rCatalogo(); });
  };
  let tm; $('#cSearch').oninput = e => {
    catSearchText = e.target.value;
    clearTimeout(tm); tm = setTimeout(runCatSearch, 200);
  };
  if (catSearchText.replace(/%/g, '').trim().length >= 2) runCatSearch();
  let dragId = null;
  document.querySelectorAll('#tab-catalogo tr[data-id]').forEach(tr => {
    const id = tr.dataset.id;
    tr.querySelector('.ed').onclick = () => editProduct(id);
    tr.querySelector('.rm').onclick = () => { cat.items = cat.items.filter(x => x !== id); touch(); rCatalogo(); };
    tr.ondragstart = e => { dragId = id; tr.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; };
    tr.ondragend = () => { dragId = null; document.querySelectorAll('#tab-catalogo tr').forEach(r => r.classList.remove('dragging', 'drag-over')); };
    tr.ondragover = e => { if (!dragId || dragId === id) return; e.preventDefault(); tr.classList.add('drag-over'); };
    tr.ondragleave = () => tr.classList.remove('drag-over');
    tr.ondrop = e => {
      e.preventDefault(); tr.classList.remove('drag-over');
      if (!dragId || dragId === id) return;
      const from = cat.items.indexOf(dragId), to = cat.items.indexOf(id);
      if (from < 0 || to < 0) return;
      cat.items.splice(from, 1);
      cat.items.splice(to, 0, dragId);
      touch(); rCatalogo();
    };
  });
}
function swap(a, i, j) { if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; }

// ---------- Pré-visualização e Aparência (Estúdio ao vivo) ----------
let pvZoom = 'fit', pvWheelZoom = true;
function buildPreviewProject() {
  const hasRealItems = P.categories.some(c => c.items.some(id => P.products[id]));
  if (hasRealItems) return { proj: P, isSample: false };
  const sampleProds = { ...P.products };
  const sampleIds = [];
  const existing = Object.values(P.products).slice(0, 6);
  if (existing.length) {
    existing.forEach(p => sampleIds.push(p.id));
  } else {
    const demo = [
      ['ABACAXI RODELA 300GR OLE', '37045', '7891032016625', '12,90', 'Cx c/ 12'],
      ['ACHOCOLATADO APTI 400GR', '35978', '7896327501060', '7,50', 'Cx c/ 24'],
      ['LEITE UHT INTEGRAL 1L', '10204', '7894321220529', '5,49', 'Cx c/ 12'],
      ['CAFE TORRADO 500GR', '26653', '7898903833411', '18,90', 'Fd c/ 10'],
      ['ACUCAR CRISTAL 1KG', '36618', '7896224836098', '4,89', 'Fd c/ 30'],
      ['BISCOITO RECHEADO 130GR', '40112', '7896411804954', '3,25', 'Cx c/ 20'],
    ];
    demo.forEach(([desc, code, barcode, price, multiplo], i) => {
      const id = '_demo_' + i;
      sampleProds[id] = { id, desc, code, barcode, price, hasMultiplo: true, multiplo, image: '' };
      sampleIds.push(id);
    });
  }
  return {
    isSample: true,
    proj: { ...P, products: sampleProds, categories: [{ id: '_demo_cat', name: 'Exemplo de Produtos', items: sampleIds }] }
  };
}
function computeZoom(wrap) {
  const pgW = P.settings.orientation === 'landscape' ? 297 : 210;
  return pvZoom === 'fit' ? Math.min(1, Math.max(0.25, (wrap.clientWidth - 50) / (pgW * 3.7795))) : +pvZoom;
}
function applyPreviewZoom() {
  const wrap = $('#pvwrap');
  if (!wrap || !wrap.firstElementChild) return;
  const z = computeZoom(wrap);
  wrap.firstElementChild.style.zoom = z;
  const lbl = $('#pvZoomLbl');
  if (lbl) lbl.textContent = Math.round(z * 100) + '%';
}
function updatePreview(resetScroll = false) {
  const wrap = $('#pvwrap');
  if (!wrap) return;
  const { proj, isSample } = buildPreviewProject();
  let st = document.getElementById('pvstyle');
  if (!st) { st = document.createElement('style'); st.id = 'pvstyle'; document.head.appendChild(st); }
  st.textContent = CSS(P.settings.orientation === 'landscape').replace(/@page[^}]*}/, '');
  const scrollTop = resetScroll ? 0 : wrap.scrollTop;
  wrap.innerHTML = buildPages(proj);
  applyPreviewZoom();
  wrap.scrollTop = scrollTop;
  if ($('#pvInfo')) {
    const pages = wrap.querySelectorAll('.page').length;
    $('#pvInfo').textContent = pages + ' página(s)' + (isSample ? ' • Modo exemplo (capa + produtos)' : '');
  }
}

function fmtBarHtml(p, obj, wKey, iKey, uKey, shKey, yKey) {
  const wOn = obj[wKey] === '700' || obj[wKey] === '800' || obj[wKey] === '900' || obj[wKey] === true;
  const sh = obj[shKey] || 'none';
  const y = obj[yKey] || 0;
  return `<div class="fmt-bar">
    <button type="button" class="ibtn ${wOn ? 'on' : ''}" data-fmt="${p}:bold" title="Negrito"><b>B</b></button>
    <button type="button" class="ibtn ${obj[iKey] ? 'on' : ''}" data-fmt="${p}:italic" title="Itálico"><i>I</i></button>
    <button type="button" class="ibtn ${obj[uKey] ? 'on' : ''}" data-fmt="${p}:under" title="Sublinhado"><u>S</u></button>
    <select id="${p}Sh" style="width:86px;padding:2px 4px;font-size:11.5px" title="Sombreamento do texto">
      <option value="" ${!obj[shKey] ? 'selected' : ''}>🌗 Padrão</option>
      <option value="none" ${sh === 'none' ? 'selected' : ''}>Sem sombra</option>
      <option value="soft" ${sh === 'soft' ? 'selected' : ''}>Suave</option>
      <option value="medium" ${sh === 'medium' ? 'selected' : ''}>Média</option>
      <option value="strong" ${sh === 'strong' ? 'selected' : ''}>Forte</option>
      <option value="glow" ${sh === 'glow' ? 'selected' : ''}>Brilho</option>
    </select>
    <button type="button" class="ibtn" data-move="${p}:-2" title="Mover para cima">⬆️</button>
    <button type="button" class="ibtn" data-move="${p}:2" title="Mover para baixo">⬇️</button>
    <span class="pv-val" id="${p}Yv" style="min-width:34px">${y}mm</span>
  </div>`;
}

function rPreview() {
  const s = P.settings, cv = s.cover, bc = s.backCover || (s.backCover = newProject().settings.backCover);
  const bcAddrs = bc.addresses || (bc.addresses = [{ label: 'Matriz', address: '', phone: '' }]);
  while (bcAddrs.length < (bc.addrCount || 1)) bcAddrs.push({ label: 'Loja ' + (bcAddrs.length + 1), address: '', phone: '' });
  const fonts = [
    ['', 'Padrão (Segoe UI)'],
    ['Arial, sans-serif', 'Arial'],
    ['Georgia, serif', 'Georgia (Editorial)'],
    ["'Times New Roman', serif", 'Times New Roman'],
    ['Verdana, sans-serif', 'Verdana'],
    ['Tahoma, sans-serif', 'Tahoma'],
    ["'Trebuchet MS', sans-serif", 'Trebuchet MS'],
    ['Calibri, sans-serif', 'Calibri'],
    ['Cambria, serif', 'Cambria'],
    ["'Courier New', monospace", 'Courier New'],
    ['Impact, sans-serif', 'Impact (Chamativo)'],
    ["'Comic Sans MS', cursive", 'Comic Sans'],
  ];
  $('#tab-preview').innerHTML = `<div class="pv-studio">
    <aside id="pv-side">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <h3 style="margin:0">🎛️ Aparência e Modelo</h3>
        <button class="b sm" id="pvResetLayout" title="Restaurar ajustes de layout">↺ Padrão</button>
      </div>

      <details class="pv-group" open>
        <summary>📐 Modelo e Grade</summary>
        <div class="pv-body">
          <div class="pv-row"><label>Nome catálogo</label><input type="text" id="pvName" value="${esc(P.name)}"></div>
          <div class="pv-row"><label>Modelo</label><select id="pvTpl">${Object.entries(TEMPLATES).map(([k, t]) => `<option value="${k}" ${s.template === k ? 'selected' : ''}>${t.name}</option>`).join('')}</select></div>
          <div class="pv-row"><label>Orientação</label><select id="pvOri"><option value="portrait" ${s.orientation === 'portrait' ? 'selected' : ''}>Retrato (A4)</option><option value="landscape" ${s.orientation === 'landscape' ? 'selected' : ''}>Paisagem (A4)</option></select></div>
          <div class="pv-row"><label>Itens por linha</label><input type="range" id="pvPer" min="1" max="6" value="${s.perRow}" ${s.template === 'lista' ? 'disabled' : ''}><span class="pv-val" id="pvPerV">${s.template === 'lista' ? 1 : s.perRow}</span></div>
          <div class="pv-row"><label>Linhas / pág</label><input type="range" id="pvRows" min="0" max="12" value="${s.template === 'lista' ? s.listRows : (s.rowsPerPage || 0)}"><span class="pv-val" id="pvRowsV">${(s.template === 'lista' ? s.listRows : s.rowsPerPage) || 'Auto'}</span></div>
          <div class="pv-row"><label>Altura caixa</label><input type="range" id="pvCardH" min="0" max="120" step="2" value="${s.cardHeight || 0}"><span class="pv-val" id="pvCardHV">${s.cardHeight ? s.cardHeight + 'mm' : 'Auto'}</span></div>
          <div class="pv-row"><label>Espaço caixas</label><input type="range" id="pvGap" min="0" max="8" step="0.5" value="${s.gap !== '' ? s.gap : 2.5}"><span class="pv-val" id="pvGapV">${s.gap !== '' ? s.gap : 2.5}mm</span></div>
          <div class="pv-row"><label>Margem interna</label><input type="range" id="pvPad" min="0" max="6" step="0.5" value="${s.cardPadding !== '' ? s.cardPadding : 2.2}"><span class="pv-val" id="pvPadV">${s.cardPadding !== '' ? s.cardPadding : 2.2}mm</span></div>
        </div>
      </details>

      <details class="pv-group">
        <summary>📦 Caixas e Linhas</summary>
        <div class="pv-body">
          <div class="pv-checks" style="grid-template-columns:1fr"><label><input type="checkbox" id="pvCardTransp" ${s.cardTransparent ? 'checked' : ''}> Caixa transparente (sem fundo)</label></div>
          <div class="pv-row"><label>Linhas da caixa</label><select id="pvBord"><option value="default" ${s.cardBorder === 'default' ? 'selected' : ''}>Padrão do modelo</option><option value="none" ${s.cardBorder === 'none' ? 'selected' : ''}>Sem linhas (limpo)</option><option value="solid" ${s.cardBorder === 'solid' ? 'selected' : ''}>Com borda</option></select></div>
          <div class="pv-row"><label>Espessura linha</label><input type="range" id="pvBw" min="0.1" max="1.5" step="0.1" value="${s.borderWidth || 0.35}" ${s.cardBorder === 'none' ? 'disabled' : ''}><span class="pv-val" id="pvBwV">${s.borderWidth || 0.35}mm</span></div>
          <div class="pv-row"><label>Cor da borda</label><input type="color" id="pvBc" value="${s.borderColor || '#cbd5e1'}"></div>
          <div class="pv-row"><label>Arredondamento</label><input type="range" id="pvRad" min="0" max="10" step="0.5" value="${s.radius !== '' ? s.radius : 2}"><span class="pv-val" id="pvRadV">${s.radius !== '' ? s.radius + 'mm' : 'Auto'}</span></div>
          <div class="pv-row"><label>Sombra caixa</label><select id="pvShad"><option value="default" ${s.cardShadow === 'default' ? 'selected' : ''}>Padrão</option><option value="none" ${s.cardShadow === 'none' ? 'selected' : ''}>Sem sombra</option><option value="soft" ${s.cardShadow === 'soft' ? 'selected' : ''}>Sombra suave</option></select></div>
          <div class="pv-row"><label>Alinhamento</label><select id="pvAlign"><option value="center" ${s.textAlign !== 'left' ? 'selected' : ''}>Centralizado</option><option value="left" ${s.textAlign === 'left' ? 'selected' : ''}>À esquerda</option></select></div>
        </div>
      </details>

      <details class="pv-group">
        <summary>🖼️ Imagem e Código de Barras</summary>
        <div class="pv-body">
          <div class="pv-row"><label>Tamanho imagem</label><input type="range" id="pvImgH" min="0" max="75" step="1" value="${s.imgHeight || 0}"><span class="pv-val" id="pvImgHV">${s.imgHeight ? s.imgHeight + 'mm' : 'Auto'}</span></div>
          <div class="pv-row"><label>Ajuste imagem</label><select id="pvImgF"><option value="contain" ${s.imgFit !== 'cover' ? 'selected' : ''}>Inteira (sem corte)</option><option value="cover" ${s.imgFit === 'cover' ? 'selected' : ''}>Preencher espaço</option></select></div>
          <div class="pv-row"><label>Tamanho barras</label><input type="range" id="pvBcH" min="6" max="25" step="1" value="${s.barcodeHeight || 13}"><span class="pv-val" id="pvBcHV">${s.barcodeHeight || 13}mm</span></div>
        </div>
      </details>

      <details class="pv-group">
        <summary>🔤 Letras, Tamanhos e Campos</summary>
        <div class="pv-body">
          <div class="pv-row"><label>Fonte</label><select id="pvFont">${fonts.map(([v, n]) => `<option value="${esc(v)}" ${s.font === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
          <div class="pv-row"><label>Tam. descrição</label><input type="range" id="pvFs" min="0" max="18" step="0.5" value="${s.descSize || 0}"><span class="pv-val" id="pvFsV">${s.descSize ? s.descSize + 'pt' : 'Auto'}</span></div>
          <div class="pv-row"><label>Tam. código</label><input type="range" id="pvCs" min="0" max="14" step="0.5" value="${s.codeSize || 0}"><span class="pv-val" id="pvCsV">${s.codeSize ? s.codeSize + 'pt' : 'Auto'}</span></div>
          <div class="pv-row"><label>Tam. preço</label><input type="range" id="pvPs" min="0" max="24" step="0.5" value="${s.priceSize || 0}"><span class="pv-val" id="pvPsV">${s.priceSize ? s.priceSize + 'pt' : 'Auto'}</span></div>
          <div class="pv-row"><label>Tam. múltiplo</label><input type="range" id="pvMs" min="0" max="16" step="0.5" value="${s.multiploSize || 0}"><span class="pv-val" id="pvMsV">${s.multiploSize ? s.multiploSize + 'pt' : 'Auto'}</span></div>
          <div class="pv-row"><label>Tam. categoria</label><input type="range" id="pvCats" min="0" max="22" step="0.5" value="${s.catSize || 0}"><span class="pv-val" id="pvCatsV">${s.catSize ? s.catSize + 'pt' : 'Auto'}</span></div>
          <div class="pv-checks">
            <label><input type="checkbox" id="pvSD" ${s.show.desc ? 'checked' : ''}> Descrição</label>
            <label><input type="checkbox" id="pvSC" ${s.show.code ? 'checked' : ''}> Cód. sistema</label>
            <label><input type="checkbox" id="pvSP" ${s.show.price ? 'checked' : ''}> Preço</label>
            <label><input type="checkbox" id="pvSB" ${s.show.barcode ? 'checked' : ''}> Cód. barras</label>
            <label><input type="checkbox" id="pvSM" ${s.show.multiplo ? 'checked' : ''}> Múltiplo</label>
          </div>
        </div>
      </details>

      <details class="pv-group">
        <summary>🎨 Cores e Fundo (Produtos)</summary>
        <div class="pv-body">
          <div class="pv-row"><label>Destaque</label><input type="color" id="pvCA" value="${s.colors.accent || TEMPLATES[s.template].accent}"></div>
          <div class="pv-row"><label>Fundo página</label><input type="color" id="pvCB" value="${s.colors.bg || '#ffffff'}"></div>
          <div class="pv-row"><label>Fundo caixas</label><input type="color" id="pvCC" value="${s.colors.card || '#ffffff'}" ${s.cardTransparent ? 'disabled' : ''}></div>
          <div class="pv-row"><label>Cor do texto</label><input type="color" id="pvCT" value="${s.colors.text || '#222222'}"></div>
          <div class="pv-sep"><span>Imagem Fundo Produtos</span></div>
          <div class="row" style="margin:2px 0;gap:5px">
            <button type="button" class="ibtn" id="pvBgPick" title="Escolher imagem de fundo para páginas de produtos">🖼️ Fundo</button>
            <input type="text" id="pvBgUrl" class="grow" placeholder="Link da imagem..." style="font-size:12px;padding:4px 7px">
            <button type="button" class="ibtn" id="pvBgDl" title="Baixar imagem do link">🔗</button>
            <button type="button" class="ibtn red" id="pvBgClr" title="Remover imagem de fundo">🗑️</button>
          </div>
          <div class="pv-row"><label>Transparência</label><input type="range" id="pvBgO" min="5" max="100" value="${s.bgOpacity ?? 30}" ${s.bgImage ? '' : 'disabled'}><span class="pv-val" id="pvBgOV">${s.bgOpacity ?? 30}%</span></div>
          <button type="button" class="b sm" id="pvColReset" title="Restaurar cores originais do modelo">↺ Cores padrão</button>
        </div>
      </details>

      <details class="pv-group">
        <summary>📑 Cabeçalho e Rodapé</summary>
        <div class="pv-body">
          <div class="pv-checks"><label><input type="checkbox" id="pvHdr" ${s.header.enabled ? 'checked' : ''}> Ativar cabeçalho</label></div>
          <div class="pv-row"><label>Título</label><input type="text" id="pvHT" value="${esc(s.header.title)}"></div>
          <div class="pv-row"><label>Subtítulo</label><input type="text" id="pvHS" value="${esc(s.header.subtitle)}"></div>
          <div class="row" style="margin:2px 0"><button class="b sm" id="pvHL">🖼️ Logo cabeçalho</button><button class="b sm red" id="pvHLx">Remover</button></div>
          <div class="pv-row"><label>Rodapé</label><input type="text" id="pvFoot" value="${esc(s.footer)}"></div>
        </div>
      </details>

      <details class="pv-group">
        <summary>📘 Capa (Edição Completa)</summary>
        <div class="pv-body">
          <div class="pv-checks">
            <label><input type="checkbox" id="pvCov" ${cv.enabled ? 'checked' : ''}> Ativar capa</label>
            <label><input type="checkbox" id="pvCBar" ${cv.showBar !== false ? 'checked' : ''}> Barra decorativa</label>
          </div>
          <div class="pv-row"><label>Tipo de capa</label><select id="pvCM"><option value="auto" ${cv.mode !== 'image' ? 'selected' : ''}>Montada pelo programa</option><option value="image" ${cv.mode === 'image' ? 'selected' : ''}>Imagem pronta</option></select></div>
          ${cv.mode === 'image' ? `
            <div class="row" style="margin:2px 0;gap:5px">
              <button type="button" class="ibtn" id="pvCF" title="Escolher imagem da capa">🖼️ Escolher</button>
              <input type="text" id="pvCFu" class="grow" placeholder="Link da capa..." style="font-size:12px;padding:4px 7px">
              <button type="button" class="ibtn" id="pvCFdl" title="Baixar do link">🔗</button>
              <button type="button" class="ibtn red" id="pvCFx" title="Remover imagem">🗑️</button>
            </div>
            <div class="pv-row"><label>Ajuste</label><select id="pvCFit"><option value="cover" ${cv.fit !== 'contain' ? 'selected' : ''}>Preencher página</option><option value="contain" ${cv.fit === 'contain' ? 'selected' : ''}>Mostrar inteira</option></select></div>
          ` : `
            <div class="pv-sep"><span>Título</span></div>
            <div class="pv-row"><label>Título</label><input type="text" id="pvCT" value="${esc(cv.title)}"></div>
            ${fmtBarHtml('pvCTf', cv, 'titleWeight', 'titleItalic', 'titleUnderline', 'titleShadow', 'titleY')}
            <div class="pv-row"><label>Fonte título</label><select id="pvCTF">${WORD_FONTS.map(([v, n]) => `<option value="${esc(v)}" ${(cv.titleFont || '') === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
            <div class="pv-row"><label>Espessura</label><select id="pvCTW"><option value="300" ${cv.titleWeight === '300' ? 'selected' : ''}>Fina</option><option value="400" ${cv.titleWeight === '400' ? 'selected' : ''}>Normal</option><option value="600" ${cv.titleWeight === '600' ? 'selected' : ''}>Seminegrito</option><option value="700" ${(!cv.titleWeight || cv.titleWeight === '700') ? 'selected' : ''}>Negrito</option><option value="800" ${cv.titleWeight === '800' ? 'selected' : ''}>Extra Negrito</option><option value="900" ${cv.titleWeight === '900' ? 'selected' : ''}>Black</option></select></div>
            <div class="pv-row"><label>Tamanho</label><input type="range" id="pvCTS" min="20" max="72" value="${cv.titleSize || 42}"><span class="pv-val" id="pvCTSV">${cv.titleSize || 42}pt</span></div>
            <div class="pv-row"><label>Cor</label><input type="color" id="pvCTC" value="${cv.titleColor || '#1f4e8c'}"></div>

            <div class="pv-sep"><span>Subtítulo</span></div>
            <div class="pv-row"><label>Subtítulo</label><input type="text" id="pvCS" value="${esc(cv.subtitle)}"></div>
            ${fmtBarHtml('pvCSf', cv, 'subWeight', 'subItalic', 'subUnderline', 'subShadow', 'subY')}
            <div class="pv-row"><label>Fonte subtít.</label><select id="pvCSF">${WORD_FONTS.map(([v, n]) => `<option value="${esc(v)}" ${(cv.subFont || '') === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
            <div class="pv-row"><label>Tamanho</label><input type="range" id="pvCSS" min="10" max="34" value="${cv.subSize || 16}"><span class="pv-val" id="pvCSSV">${cv.subSize || 16}pt</span></div>
            <div class="pv-row"><label>Cor</label><input type="color" id="pvCSC" value="${cv.subColor || '#333333'}"></div>

            <div class="pv-sep"><span>Data / Texto</span></div>
            <div class="pv-row"><label>Data / texto</label><input type="text" id="pvCD" value="${esc(cv.date)}"></div>
            ${fmtBarHtml('pvCDf', cv, 'dateWeight', 'dateItalic', 'dateUnderline', 'dateShadow', 'dateY')}
            <div class="pv-row"><label>Fonte data</label><select id="pvCDF">${WORD_FONTS.map(([v, n]) => `<option value="${esc(v)}" ${(cv.dateFont || '') === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
            <div class="pv-row"><label>Alinhamento</label>
              <div class="fmt-bar" style="grid-column:span 2">
                <button type="button" class="ibtn ${cv.align === 'left' ? 'on' : ''}" data-cal="left" title="Alinhar à esquerda">⬅️</button>
                <button type="button" class="ibtn ${(cv.align || 'center') === 'center' ? 'on' : ''}" data-cal="center" title="Centralizar">↔️</button>
                <button type="button" class="ibtn ${cv.align === 'right' ? 'on' : ''}" data-cal="right" title="Alinhar à direita">➡️</button>
              </div>
            </div>

            <div class="pv-sep"><span>Sombra & Bordas</span></div>
            <div class="pv-row"><label>Sombra capa</label><select id="pvCBSh"><option value="none" ${(!cv.boxShadow || cv.boxShadow === 'none') ? 'selected' : ''}>Sem sombra</option><option value="inset" ${cv.boxShadow === 'inset' ? 'selected' : ''}>Vinheta nas bordas</option><option value="card" ${cv.boxShadow === 'card' ? 'selected' : ''}>Caixa central sombreada</option></select></div>
            <div class="pv-row"><label>Cor sombra</label><input type="color" id="pvCShC" value="${cv.shadowColor || '#000000'}"></div>
            <div class="pv-row"><label>Estilo borda</label><select id="pvCBs"><option value="none" ${(!cv.borderStyle || cv.borderStyle === 'none') ? 'selected' : ''}>Sem borda</option><option value="solid" ${cv.borderStyle === 'solid' ? 'selected' : ''}>Contínua</option><option value="double" ${cv.borderStyle === 'double' ? 'selected' : ''}>Dupla</option><option value="dashed" ${cv.borderStyle === 'dashed' ? 'selected' : ''}>Tracejada</option><option value="dotted" ${cv.borderStyle === 'dotted' ? 'selected' : ''}>Pontilhada</option></select></div>
            <div class="pv-row"><label>Espessura</label><input type="range" id="pvCBw" min="0.5" max="10" step="0.5" value="${cv.borderWidth || 1.5}"><span class="pv-val" id="pvCBwV">${cv.borderWidth || 1.5}mm</span></div>
            <div class="pv-row"><label>Recuo margem</label><input type="range" id="pvCBi" min="0" max="20" step="1" value="${cv.borderInset ?? 8}"><span class="pv-val" id="pvCBiV">${cv.borderInset ?? 8}mm</span></div>
            <div class="pv-row"><label>Cor borda</label><input type="color" id="pvCBc" value="${cv.borderColor || '#1f4e8c'}"></div>

            <div class="pv-sep"><span>Logo & Imagem de Fundo</span></div>
            <div class="pv-row"><label>Logo capa</label>
              <div class="fmt-bar" style="grid-column:span 2">
                <button type="button" class="ibtn" id="pvCL" title="Escolher logo da capa">🖼️ Logo</button>
                <button type="button" class="ibtn red" id="pvCLx" title="Remover logo">🗑️</button>
                <button type="button" class="ibtn" data-move="pvCLf:-2" title="Mover logo para cima">⬆️</button>
                <button type="button" class="ibtn" data-move="pvCLf:2" title="Mover logo para baixo">⬇️</button>
                <span class="pv-val" id="pvCLfYv" style="min-width:30px">${cv.logoY || 0}mm</span>
              </div>
            </div>
            <div class="pv-row"><label>Tam. logo</label><input type="range" id="pvCLS" min="15" max="80" value="${cv.logoSize || 40}"><span class="pv-val" id="pvCLSV">${cv.logoSize || 40}mm</span></div>
            <div class="row" style="margin:2px 0;gap:5px">
              <button type="button" class="ibtn" id="pvCI" title="Escolher imagem de fundo da capa">🖼️ Fundo</button>
              <input type="text" id="pvCIu" class="grow" placeholder="Link fundo da capa..." style="font-size:12px;padding:4px 7px">
              <button type="button" class="ibtn" id="pvCIdl" title="Baixar fundo do link">🔗</button>
              <button type="button" class="ibtn red" id="pvCIx" title="Remover fundo">🗑️</button>
            </div>
            <div class="pv-row"><label>Transp. fundo</label><input type="range" id="pvCBgO" min="5" max="100" value="${cv.bgOpacity ?? 100}"><span class="pv-val" id="pvCBgOV">${cv.bgOpacity ?? 100}%</span></div>
            <div class="pv-row"><label>Cor película</label><input type="color" id="pvCOC" value="${cv.overlayColor || '#ffffff'}"></div>
            <div class="pv-row"><label>Opac. película</label><input type="range" id="pvCOO" min="0" max="100" value="${cv.overlayOpacity ?? 75}"><span class="pv-val" id="pvCOOV">${cv.overlayOpacity ?? 75}%</span></div>

            <div class="pv-sep"><span>Rodapé da Capa</span></div>
            <div class="pv-row"><label>Texto rodapé</label><input type="text" id="pvCFoot" value="${esc(cv.footer || '')}" placeholder="Ex: Telefone, site, endereço..."></div>
            ${fmtBarHtml('pvCFf', cv, 'footerWeight', 'footerItalic', 'footerUnderline', 'footerShadow', 'footerY')}
            <div class="pv-row"><label>Fonte rodapé</label><select id="pvCFF">${WORD_FONTS.map(([v, n]) => `<option value="${esc(v)}" ${(cv.footerFont || '') === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
            <div class="pv-row"><label>Tam. rodapé</label><input type="range" id="pvCFS" min="7" max="18" step="0.5" value="${cv.footerSize || 10}"><span class="pv-val" id="pvCFSV">${cv.footerSize || 10}pt</span></div>
            <div class="pv-row"><label>Cor rodapé</label><input type="color" id="pvCFC" value="${cv.footerColor || '#333333'}"></div>
          `}
        </div>
      </details>

      <details class="pv-group">
        <summary>📄 Última Folha (Contracapa)</summary>
        <div class="pv-body">
          <div class="pv-checks" style="grid-template-columns:1fr">
            <label><input type="checkbox" id="bcOn" ${bc.enabled ? 'checked' : ''}> Ativar última folha no catálogo</label>
          </div>
          <div class="pv-sep"><span>Dados da Empresa</span></div>
          <div class="pv-row"><label>Empresa</label><input type="text" id="bcComp" value="${esc(bc.company)}" placeholder="Nome da empresa"></div>
          <div class="pv-row"><label>Slogan / Info</label><input type="text" id="bcSlog" value="${esc(bc.slogan)}" placeholder="Ex: Atendimento seg à sex"></div>
          <div class="pv-row"><label>CNPJ</label><input type="text" id="bcCnpj" value="${esc(bc.cnpj)}" placeholder="00.000.000/0001-00"></div>
          <div class="pv-row"><label>WhatsApp / Tel</label><input type="text" id="bcTel" value="${esc(bc.phones)}" placeholder="Separe por vírgula"></div>
          <div class="pv-row"><label>E-mail</label><input type="text" id="bcMail" value="${esc(bc.email)}" placeholder="contato@empresa.com"></div>
          <div class="pv-row"><label>Site / Redes</label><input type="text" id="bcWeb" value="${esc(bc.website)}" placeholder="www.empresa.com / @insta"></div>

          <div class="pv-sep"><span>Endereços</span></div>
          <div class="pv-row"><label>Qtd. endereços</label><input type="number" id="bcACnt" min="1" max="6" value="${bc.addrCount || 1}"></div>
          <div class="pv-row"><label>Por linha</label><select id="bcAPer"><option value="1" ${bc.addrPerRow == 1 ? 'selected' : ''}>1 por linha</option><option value="2" ${(!bc.addrPerRow || bc.addrPerRow == 2) ? 'selected' : ''}>2 por linha</option><option value="3" ${bc.addrPerRow == 3 ? 'selected' : ''}>3 por linha</option></select></div>
          ${bcAddrs.slice(0, bc.addrCount || 1).map((a, idx) => `
            <div style="border:1px solid var(--border);border-radius:7px;padding:6px;background:var(--surface-2);display:flex;flex-direction:column;gap:4px">
              <input type="text" class="bcAL" data-idx="${idx}" value="${esc(a.label || '')}" placeholder="Título (ex: Matriz / Filial ${idx + 1})" style="font-size:12px;padding:4px 6px">
              <input type="text" class="bcAA" data-idx="${idx}" value="${esc(a.address || '')}" placeholder="Endereço completo" style="font-size:12px;padding:4px 6px">
              <input type="text" class="bcAP" data-idx="${idx}" value="${esc(a.phone || '')}" placeholder="WhatsApp / Tel da loja (opcional)" style="font-size:12px;padding:4px 6px">
            </div>
          `).join('')}

          <div class="pv-sep"><span>Logo & Posição</span></div>
          <div class="pv-row"><label>Posição logo</label><select id="bcLPos"><option value="top" ${(!bc.logoPos || bc.logoPos === 'top') ? 'selected' : ''}>Em cima</option><option value="bottom" ${bc.logoPos === 'bottom' ? 'selected' : ''}>Embaixo</option><option value="none" ${bc.logoPos === 'none' ? 'selected' : ''}>Ocultar</option></select></div>
          <div class="pv-row"><label>Alinhar logo</label><select id="bcLAl"><option value="center" ${(!bc.logoAlign || bc.logoAlign === 'center') ? 'selected' : ''}>Centro</option><option value="left" ${bc.logoAlign === 'left' ? 'selected' : ''}>Esquerda</option><option value="right" ${bc.logoAlign === 'right' ? 'selected' : ''}>Direita</option></select></div>
          <div class="pv-row"><label>Tam. logo</label><input type="range" id="bcLSz" min="15" max="80" value="${bc.logoSize || 34}"><span class="pv-val" id="bcLSzV">${bc.logoSize || 34}mm</span></div>
          <div class="row" style="margin:2px 0;gap:5px">
            <button type="button" class="ibtn" id="bcLogo" title="Escolher logo para última folha">🖼️ Logo</button>
            <button type="button" class="ibtn red" id="bcLogoX" title="Remover logo própria">🗑️</button>
            <label style="font-size:12px;display:flex;align-items:center;gap:4px"><input type="checkbox" id="bcUseCovL" ${bc.useCoverLogo !== false ? 'checked' : ''}> Usar da capa</label>
          </div>
          <div class="pv-row"><label>Posição vertical</label><select id="bcVAl"><option value="top" ${bc.valign === 'top' ? 'selected' : ''}>Topo</option><option value="center" ${(!bc.valign || bc.valign === 'center') ? 'selected' : ''}>Centro</option><option value="bottom" ${bc.valign === 'bottom' ? 'selected' : ''}>Embaixo</option></select></div>
          <div class="pv-row"><label>Alinhamento</label><select id="bcAl"><option value="center" ${(!bc.align || bc.align === 'center') ? 'selected' : ''}>Centralizado</option><option value="left" ${bc.align === 'left' ? 'selected' : ''}>À esquerda</option><option value="right" ${bc.align === 'right' ? 'selected' : ''}>À direita</option></select></div>

          <div class="pv-sep"><span>Letras & Estilo</span></div>
          <div class="pv-row"><label>Fonte</label><select id="bcFont">${WORD_FONTS.map(([v, n]) => `<option value="${esc(v)}" ${(bc.font || '') === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
          <div class="fmt-bar">
            <button type="button" class="ibtn ${bc.bold ? 'on' : ''}" id="bcBold" title="Negrito"><b>B</b></button>
            <button type="button" class="ibtn ${bc.italic ? 'on' : ''}" id="bcItal" title="Itálico"><i>I</i></button>
            <button type="button" class="ibtn ${bc.underline ? 'on' : ''}" id="bcUnd" title="Sublinhado"><u>S</u></button>
            <button type="button" class="ibtn ${bc.textShadow && bc.textShadow !== 'none' ? 'on' : ''}" id="bcShad" title="Sombreamento no texto">🌗 Sombra</button>
          </div>
          <div class="pv-row"><label>Tam. empresa</label><input type="range" id="bcTSz" min="14" max="42" value="${bc.titleSize || 24}"><span class="pv-val" id="bcTSzV">${bc.titleSize || 24}pt</span></div>
          <div class="pv-row"><label>Tam. texto</label><input type="range" id="bcTxtSz" min="8" max="18" step="0.5" value="${bc.textSize || 11}"><span class="pv-val" id="bcTxtSzV">${bc.textSize || 11}pt</span></div>
          <div class="pv-row"><label>Cor destaque</label><input type="color" id="bcAcc" value="${bc.accentColor || '#1f4e8c'}"></div>
          <div class="pv-row"><label>Cor texto</label><input type="color" id="bcFg" value="${bc.textColor || '#1e293b'}"></div>

          <div class="pv-sep"><span>Fundo & Borda</span></div>
          <div class="pv-row"><label>Cor fundo</label><input type="color" id="bcBgC" value="${bc.bgColor || '#ffffff'}"></div>
          <div class="row" style="margin:2px 0;gap:5px">
            <button type="button" class="ibtn" id="bcBgI" title="Escolher imagem de fundo">🖼️ Fundo</button>
            <input type="text" id="bcBgU" class="grow" placeholder="Link fundo..." style="font-size:12px;padding:4px 7px">
            <button type="button" class="ibtn" id="bcBgDl" title="Baixar do link">🔗</button>
            <button type="button" class="ibtn red" id="bcBgIx" title="Remover fundo">🗑️</button>
          </div>
          <div class="pv-row"><label>Transp. fundo</label><input type="range" id="bcBgO" min="5" max="100" value="${bc.bgOpacity ?? 100}"><span class="pv-val" id="bcBgOV">${bc.bgOpacity ?? 100}%</span></div>
          <div class="pv-row"><label>Borda</label><select id="bcBs"><option value="none" ${(!bc.borderStyle || bc.borderStyle === 'none') ? 'selected' : ''}>Sem borda</option><option value="solid" ${bc.borderStyle === 'solid' ? 'selected' : ''}>Contínua</option><option value="double" ${bc.borderStyle === 'double' ? 'selected' : ''}>Dupla</option><option value="dashed" ${bc.borderStyle === 'dashed' ? 'selected' : ''}>Tracejada</option></select></div>
          <div class="pv-row"><label>Cor borda</label><input type="color" id="bcBc" value="${bc.borderColor || '#1f4e8c'}"></div>
        </div>
      </details>

      <details class="pv-group" open>
        <summary>🎨 Modelos Prontos (15 Estilos)</summary>
        <div class="pv-body">
          <div class="row" style="margin:0 0 4px">
            <button type="button" class="b pri sm" id="pvSaveStyle" style="width:100%" title="Salvar todas as configurações visuais atuais com um nome para usar em outros catálogos">💾 Salvar estilo atual com nome</button>
          </div>
          ${savedStyles.length ? `<div class="pv-sep"><span>Meus Estilos Salvos</span></div>
          <div class="preset-grid">
            ${savedStyles.map(st => `<div class="preset-card" data-saved-style="${st.id}" style="position:relative;padding-right:24px">
              <div class="preset-swatch"><span style="background:${st.swatch?.[0] || '#fff'}"></span><span style="background:${st.swatch?.[1] || '#2563eb'}"></span><span style="background:${st.swatch?.[2] || '#fff'}"></span></div>
              <b>${esc(st.name)}</b>
              <button type="button" class="ibtn red" data-del-style="${st.id}" title="Excluir estilo salvo" style="position:absolute;top:4px;right:4px;min-width:20px;height:20px;padding:0;font-size:11px">🗑️</button>
            </div>`).join('')}
          </div>
          <div class="pv-sep"><span>Modelos do Sistema</span></div>` : ''}
          <div class="preset-grid">
            ${PRESETS.map(pr => `<button type="button" class="preset-card" data-preset="${pr.id}">
              <div class="preset-swatch">${pr.swatch.map(c => `<span style="background:${c}"></span>`).join('')}</div>
              <b>${pr.name}</b>
            </button>`).join('')}
          </div>
        </div>
      </details>
    </aside>
    <div id="pv-main">
      <div class="pv-toolbar">
        <h3 style="margin:0">👁️ Pré-visualização</h3>
        <span id="pvInfo" class="badge-mult"></span>
        <span class="grow"></span>
        <button class="b sm ${pvWheelZoom ? 'pri' : ''}" id="pvWheelBtn" title="Alterna entre Zoom na rodinha do mouse ou Rolagem">${pvWheelZoom ? '🖱️ Rodinha: Zoom' : '🖱️ Rodinha: Rolar'}</button>
        <span id="pvZoomLbl" class="pv-val" style="min-width:38px">100%</span>
        <select id="pvZoom" style="padding:4px 8px;font-size:12.5px">
          <option value="fit" ${pvZoom === 'fit' ? 'selected' : ''}>Ajustar</option>
          <option value="0.5">50%</option>
          <option value="0.75">75%</option>
          <option value="1">100%</option>
          <option value="1.25">125%</option>
        </select>
        <button class="b pri" id="pvPdf">📄 Gerar PDF</button>
      </div>
      <div id="pvwrap">Gerando...</div>
    </div>
  </div>`;

  let pvTimer;
  const live = () => { touch(); clearTimeout(pvTimer); pvTimer = setTimeout(() => updatePreview(false), 80); };
  const pBind = (id, fn, ev = 'oninput', lblId, fmt) => {
    const c = $('#' + id); if (!c) return;
    c[ev] = e => { fn(e.target); if (lblId && $('#' + lblId)) $('#' + lblId).textContent = fmt ? fmt(e.target.value) : e.target.value; live(); };
  };

  pBind('pvName', i => { P.name = i.value; if ($('#activeCatBadge')) $('#activeCatBadge').textContent = '📁 ' + P.name; $('#fileInfo').textContent = 'salvando...'; });
  pBind('pvTpl', i => { s.template = i.value; s.colors.accent = ''; $('#pvPer').disabled = s.template === 'lista'; }, 'onchange');
  pBind('pvOri', i => { s.orientation = i.value; }, 'onchange');
  pBind('pvPer', i => { s.perRow = +i.value; }, 'oninput', 'pvPerV');
  pBind('pvRows', i => { const v = +i.value; if (s.template === 'lista') s.listRows = v || 10; else s.rowsPerPage = v; }, 'oninput', 'pvRowsV', v => +v === 0 ? 'Auto' : v);
  pBind('pvCardH', i => { s.cardHeight = +i.value; }, 'oninput', 'pvCardHV', v => +v === 0 ? 'Auto' : v + 'mm');
  pBind('pvGap', i => { s.gap = i.value; }, 'oninput', 'pvGapV', v => v + 'mm');
  pBind('pvPad', i => { s.cardPadding = i.value; }, 'oninput', 'pvPadV', v => v + 'mm');

  pBind('pvCardTransp', i => { s.cardTransparent = i.checked; $('#pvCC').disabled = i.checked; }, 'onchange');
  pBind('pvBord', i => { s.cardBorder = i.value; $('#pvBw').disabled = i.value === 'none'; }, 'onchange');
  pBind('pvBw', i => { s.borderWidth = i.value; }, 'oninput', 'pvBwV', v => v + 'mm');
  pBind('pvBc', i => { s.borderColor = i.value; if (s.cardBorder === 'none') { s.cardBorder = 'solid'; $('#pvBord').value = 'solid'; } });
  pBind('pvRad', i => { s.radius = i.value; }, 'oninput', 'pvRadV', v => v + 'mm');
  pBind('pvShad', i => { s.cardShadow = i.value; }, 'onchange');
  pBind('pvAlign', i => { s.textAlign = i.value; }, 'onchange');

  pBind('pvImgH', i => { s.imgHeight = +i.value; }, 'oninput', 'pvImgHV', v => +v === 0 ? 'Auto' : v + 'mm');
  pBind('pvImgF', i => { s.imgFit = i.value; }, 'onchange');
  pBind('pvBcH', i => { s.barcodeHeight = +i.value; }, 'oninput', 'pvBcHV', v => v + 'mm');

  pBind('pvFont', i => { s.font = i.value; }, 'onchange');
  pBind('pvFs', i => { s.descSize = +i.value; }, 'oninput', 'pvFsV', v => +v === 0 ? 'Auto' : v + 'pt');
  pBind('pvCs', i => { s.codeSize = +i.value; }, 'oninput', 'pvCsV', v => +v === 0 ? 'Auto' : v + 'pt');
  pBind('pvPs', i => { s.priceSize = +i.value; }, 'oninput', 'pvPsV', v => +v === 0 ? 'Auto' : v + 'pt');
  pBind('pvMs', i => { s.multiploSize = +i.value; }, 'oninput', 'pvMsV', v => +v === 0 ? 'Auto' : v + 'pt');
  pBind('pvCats', i => { s.catSize = +i.value; }, 'oninput', 'pvCatsV', v => +v === 0 ? 'Auto' : v + 'pt');
  pBind('pvSD', i => { s.show.desc = i.checked; }, 'onchange');
  pBind('pvSC', i => { s.show.code = i.checked; }, 'onchange');
  pBind('pvSP', i => { s.show.price = i.checked; }, 'onchange');
  pBind('pvSB', i => { s.show.barcode = i.checked; }, 'onchange');
  pBind('pvSM', i => { s.show.multiplo = i.checked; }, 'onchange');

  pBind('pvCA', i => { s.colors.accent = i.value; });
  pBind('pvCB', i => { s.colors.bg = i.value; });
  pBind('pvCC', i => { s.colors.card = i.value; });
  pBind('pvCT', i => { s.colors.text = i.value; });
  pBind('pvBgO', i => { s.bgOpacity = +i.value; }, 'oninput', 'pvBgOV', v => v + '%');
  $('#pvColReset').onclick = () => { s.colors = { bg: '', text: '', card: '', accent: '' }; s.borderColor = ''; touch(); rPreview(); };

  const pickTo = (btnId, obj, key, max, rerender = false) => {
    const b = $('#' + btnId); if (!b) return;
    b.onclick = async () => { try { const f = await pickFile(); if (f) { obj[key] = await blobToImageData(f, max); touch(); rerender ? rPreview() : live(); } } catch (e) { toast(e.message); } };
  };
  const clrTo = (btnId, obj, key, rerender = false) => {
    const b = $('#' + btnId); if (!b) return;
    b.onclick = () => { obj[key] = ''; touch(); rerender ? rPreview() : live(); };
  };
  pickTo('pvBgPick', s, 'bgImage', 1600, true); clrTo('pvBgClr', s, 'bgImage', true);
  $('#pvBgDl').onclick = async () => { try { s.bgImage = await imageFromUrl($('#pvBgUrl').value); touch(); rPreview(); } catch (e) { toast('Falha: ' + e.message); } };

  pBind('pvHdr', i => { s.header.enabled = i.checked; }, 'onchange');
  pBind('pvHT', i => { s.header.title = i.value; });
  pBind('pvHS', i => { s.header.subtitle = i.value; });
  pickTo('pvHL', s.header, 'logo', 400); clrTo('pvHLx', s.header, 'logo');
  pBind('pvFoot', i => { s.footer = i.value; });

  pBind('pvCov', i => { cv.enabled = i.checked; }, 'onchange');
  pBind('pvCBar', i => { cv.showBar = i.checked; }, 'onchange');
  $('#pvCM').onchange = e => { cv.mode = e.target.value; touch(); rPreview(); };
  pickTo('pvCF', cv, 'full', 2400); clrTo('pvCFx', cv, 'full');
  if ($('#pvCFdl')) $('#pvCFdl').onclick = async () => { try { cv.full = await imageFromUrl($('#pvCFu').value); touch(); live(); } catch (e) { toast('Falha: ' + e.message); } };
  pBind('pvCFit', i => { cv.fit = i.value; }, 'onchange');
  pBind('pvCT', i => { cv.title = i.value; });
  pBind('pvCTF', i => { cv.titleFont = i.value; }, 'onchange');
  pBind('pvCTW', i => { cv.titleWeight = i.value; }, 'onchange');
  pBind('pvCTS', i => { cv.titleSize = +i.value; }, 'oninput', 'pvCTSV', v => v + 'pt');
  pBind('pvCTC', i => { cv.titleColor = i.value; });
  pBind('pvCS', i => { cv.subtitle = i.value; });
  pBind('pvCSF', i => { cv.subFont = i.value; }, 'onchange');
  pBind('pvCSS', i => { cv.subSize = +i.value; }, 'oninput', 'pvCSSV', v => v + 'pt');
  pBind('pvCSC', i => { cv.subColor = i.value; });
  pBind('pvCD', i => { cv.date = i.value; });
  pBind('pvCDF', i => { cv.dateFont = i.value; }, 'onchange');
  document.querySelectorAll('[data-cal]').forEach(b => b.onclick = () => {
    cv.align = b.dataset.cal;
    document.querySelectorAll('[data-cal]').forEach(x => x.classList.toggle('on', x === b));
    live();
  });
  pBind('pvCBSh', i => { cv.boxShadow = i.value; }, 'onchange');
  pBind('pvCShC', i => { cv.shadowColor = i.value; });
  pBind('pvCBs', i => { cv.borderStyle = i.value; }, 'onchange');
  pBind('pvCBw', i => { cv.borderWidth = +i.value; }, 'oninput', 'pvCBwV', v => v + 'mm');
  pBind('pvCBi', i => { cv.borderInset = +i.value; }, 'oninput', 'pvCBiV', v => v + 'mm');
  pBind('pvCBc', i => { cv.borderColor = i.value; });
  pBind('pvCLS', i => { cv.logoSize = +i.value; }, 'oninput', 'pvCLSV', v => v + 'mm');
  pickTo('pvCL', cv, 'logo', 600); clrTo('pvCLx', cv, 'logo');
  pickTo('pvCI', cv, 'image', 1600); clrTo('pvCIx', cv, 'image');
  if ($('#pvCIdl')) $('#pvCIdl').onclick = async () => { try { cv.image = await imageFromUrl($('#pvCIu').value); touch(); live(); } catch (e) { toast('Falha: ' + e.message); } };
  pBind('pvCBgO', i => { cv.bgOpacity = +i.value; }, 'oninput', 'pvCBgOV', v => v + '%');
  pBind('pvCOC', i => { cv.overlayColor = i.value; });
  pBind('pvCOO', i => { cv.overlayOpacity = +i.value; }, 'oninput', 'pvCOOV', v => v + '%');
  pBind('pvCFoot', i => { cv.footer = i.value; });
  pBind('pvCFF', i => { cv.footerFont = i.value; }, 'onchange');
  pBind('pvCFS', i => { cv.footerSize = +i.value; }, 'oninput', 'pvCFSV', v => v + 'pt');
  pBind('pvCFC', i => { cv.footerColor = i.value; });

  const fmtMap = {
    pvCTf: ['titleWeight', 'titleItalic', 'titleUnderline', 'titleShadow', 'titleY'],
    pvCSf: ['subWeight', 'subItalic', 'subUnderline', 'subShadow', 'subY'],
    pvCDf: ['dateWeight', 'dateItalic', 'dateUnderline', 'dateShadow', 'dateY'],
    pvCFf: ['footerWeight', 'footerItalic', 'footerUnderline', 'footerShadow', 'footerY'],
    pvCLf: [null, null, null, null, 'logoY']
  };
  document.querySelectorAll('[data-fmt]').forEach(btn => {
    btn.onclick = () => {
      const [grp, kind] = btn.dataset.fmt.split(':');
      const [wk, ik, uk] = fmtMap[grp];
      if (kind === 'bold') { const on = !(cv[wk] === '700' || cv[wk] === '800' || cv[wk] === '900'); cv[wk] = on ? '700' : '400'; btn.classList.toggle('on', on); }
      if (kind === 'italic') { cv[ik] = !cv[ik]; btn.classList.toggle('on', cv[ik]); }
      if (kind === 'under') { cv[uk] = !cv[uk]; btn.classList.toggle('on', cv[uk]); }
      live();
    };
  });
  Object.entries(fmtMap).forEach(([grp, [, , , shk]]) => {
    if (shk && $('#' + grp + 'Sh')) $('#' + grp + 'Sh').onchange = e => { cv[shk] = e.target.value; live(); };
  });
  document.querySelectorAll('[data-move]').forEach(btn => {
    btn.onclick = () => {
      const [grp, d] = btn.dataset.move.split(':');
      const yk = fmtMap[grp][4];
      cv[yk] = Math.max(-50, Math.min(50, (cv[yk] || 0) + (+d)));
      const lbl = $('#' + grp + 'Yv'); if (lbl) lbl.textContent = cv[yk] + 'mm';
      live();
    };
  });

  // Back Cover (Última Folha) bindings
  pBind('bcOn', i => { bc.enabled = i.checked; }, 'onchange');
  pBind('bcComp', i => { bc.company = i.value; });
  pBind('bcSlog', i => { bc.slogan = i.value; });
  pBind('bcCnpj', i => { bc.cnpj = i.value; });
  pBind('bcTel', i => { bc.phones = i.value; });
  pBind('bcMail', i => { bc.email = i.value; });
  pBind('bcWeb', i => { bc.website = i.value; });
  if ($('#bcACnt')) $('#bcACnt').onchange = e => { bc.addrCount = Math.min(6, Math.max(1, +e.target.value || 1)); touch(); rPreview(); };
  pBind('bcAPer', i => { bc.addrPerRow = +i.value; }, 'onchange');
  document.querySelectorAll('.bcAL').forEach(el => el.oninput = e => { bcAddrs[+el.dataset.idx].label = e.target.value; live(); });
  document.querySelectorAll('.bcAA').forEach(el => el.oninput = e => { bcAddrs[+el.dataset.idx].address = e.target.value; live(); });
  document.querySelectorAll('.bcAP').forEach(el => el.oninput = e => { bcAddrs[+el.dataset.idx].phone = e.target.value; live(); });
  pBind('bcLPos', i => { bc.logoPos = i.value; }, 'onchange');
  pBind('bcLAl', i => { bc.logoAlign = i.value; }, 'onchange');
  pBind('bcLSz', i => { bc.logoSize = +i.value; }, 'oninput', 'bcLSzV', v => v + 'mm');
  pickTo('bcLogo', bc, 'logo', 600); clrTo('bcLogoX', bc, 'logo');
  pBind('bcUseCovL', i => { bc.useCoverLogo = i.checked; }, 'onchange');
  pBind('bcVAl', i => { bc.valign = i.value; }, 'onchange');
  pBind('bcAl', i => { bc.align = i.value; }, 'onchange');
  pBind('bcFont', i => { bc.font = i.value; }, 'onchange');
  if ($('#bcBold')) $('#bcBold').onclick = () => { bc.bold = !bc.bold; $('#bcBold').classList.toggle('on', bc.bold); live(); };
  if ($('#bcItal')) $('#bcItal').onclick = () => { bc.italic = !bc.italic; $('#bcItal').classList.toggle('on', bc.italic); live(); };
  if ($('#bcUnd')) $('#bcUnd').onclick = () => { bc.underline = !bc.underline; $('#bcUnd').classList.toggle('on', bc.underline); live(); };
  if ($('#bcShad')) $('#bcShad').onclick = () => { bc.textShadow = bc.textShadow === 'soft' ? 'none' : 'soft'; $('#bcShad').classList.toggle('on', bc.textShadow !== 'none'); live(); };
  pBind('bcTSz', i => { bc.titleSize = +i.value; }, 'oninput', 'bcTSzV', v => v + 'pt');
  pBind('bcTxtSz', i => { bc.textSize = +i.value; }, 'oninput', 'bcTxtSzV', v => v + 'pt');
  pBind('bcAcc', i => { bc.accentColor = i.value; });
  pBind('bcFg', i => { bc.textColor = i.value; });
  pBind('bcBgC', i => { bc.bgColor = i.value; });
  pickTo('bcBgI', bc, 'bgImage', 1600); clrTo('bcBgIx', bc, 'bgImage');
  if ($('#bcBgDl')) $('#bcBgDl').onclick = async () => { try { bc.bgImage = await imageFromUrl($('#bcBgU').value); touch(); live(); } catch (e) { toast('Falha: ' + e.message); } };
  pBind('bcBgO', i => { bc.bgOpacity = +i.value; }, 'oninput', 'bcBgOV', v => v + '%');
  pBind('bcBs', i => { bc.borderStyle = i.value; }, 'onchange');
  pBind('bcBc', i => { bc.borderColor = i.value; });

  if ($('#pvSaveStyle')) $('#pvSaveStyle').onclick = async () => {
    const name = await askText('Nome do estilo para salvar:', TEMPLATES[s.template]?.name || 'Meu Estilo');
    if (!name) return;
    const sw = [s.colors.bg || '#ffffff', s.colors.accent || TEMPLATES[s.template]?.accent || '#1f4e8c', s.cardTransparent ? (s.colors.bg || '#ffffff') : (s.colors.card || '#ffffff')];
    savedStyles.unshift({ id: uid(), name, swatch: sw, settings: extractVisualStyle(s) });
    await ipcRenderer.invoke('styles-save', savedStyles);
    toast('Estilo "' + name + '" salvo!');
    rPreview();
  };
  document.querySelectorAll('[data-saved-style]').forEach(card => {
    card.onclick = e => {
      if (e.target.closest('[data-del-style]')) return;
      const st = savedStyles.find(x => x.id === card.dataset.savedStyle);
      if (!st) return;
      applyVisualStyle(s, st.settings);
      touch(); toast('Estilo "' + st.name + '" aplicado!'); rPreview();
    };
  });
  document.querySelectorAll('[data-del-style]').forEach(btn => {
    btn.onclick = async e => {
      e.stopPropagation();
      savedStyles = savedStyles.filter(x => x.id !== btn.dataset.delStyle);
      await ipcRenderer.invoke('styles-save', savedStyles);
      toast('Estilo removido'); rPreview();
    };
  });
  document.querySelectorAll('[data-preset]').forEach(btn => {
    btn.onclick = () => {
      const pr = PRESETS.find(x => x.id === btn.dataset.preset);
      if (!pr) return;
      const a = pr.apply;
      Object.assign(s, {
        template: a.template, perRow: a.perRow, font: a.font, cardBorder: a.cardBorder,
        borderColor: a.borderColor || '', borderWidth: a.borderWidth || '',
        cardTransparent: !!a.cardTransparent, cardShadow: a.cardShadow, radius: a.radius,
        colors: { ...a.colors }
      });
      if (a.cover) Object.assign(cv, a.cover);
      touch(); toast('Modelo "' + pr.name + '" aplicado!'); rPreview();
    };
  });
  $('#pvResetLayout').onclick = () => {
    Object.assign(s, { gap: '', cardPadding: '', cardHeight: 0, cardTransparent: false, cardBorder: 'default', borderColor: '', borderWidth: '', cardShadow: 'default', imgHeight: 0, imgFit: 'contain', barcodeHeight: 13, descSize: 0, codeSize: 0, priceSize: 0, multiploSize: 0, catSize: 0, textAlign: 'center', radius: '' });
    touch(); rPreview();
  };
  $('#pvZoom').onchange = e => { pvZoom = e.target.value; applyPreviewZoom(); };
  $('#pvWheelBtn').onclick = () => { pvWheelZoom = !pvWheelZoom; rPreview(); };
  const wrap = $('#pvwrap');
  wrap.addEventListener('wheel', e => {
    if (!pvWheelZoom && !e.ctrlKey) return;
    e.preventDefault();
    const cur = computeZoom(wrap);
    const next = Math.min(2.0, Math.max(0.25, +(cur + (e.deltaY < 0 ? 0.08 : -0.08)).toFixed(2)));
    pvZoom = next;
    applyPreviewZoom();
  }, { passive: false });
  $('#pvPdf').onclick = exportPDF;
  setTimeout(() => updatePreview(true), 30);
}

function recompressDataUrl(dataUrl, maxPx, q) {
  return new Promise(res => {
    if (!dataUrl || !dataUrl.startsWith('data:image/')) return res(dataUrl);
    const img = new Image();
    img.onload = () => {
      let w = img.naturalWidth || 400, h = img.naturalHeight || 400;
      const k = Math.min(1, maxPx / Math.max(w, h)); w = Math.round(w * k); h = Math.round(h * k);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
      res(c.toDataURL('image/jpeg', q));
    };
    img.onerror = () => res(dataUrl);
    img.src = dataUrl;
  });
}
async function cloneWithQuality(proj, mode) {
  if (mode === 'high') return proj;
  const maxPx = mode === 'low' ? 340 : 650;
  const q = mode === 'low' ? 0.62 : 0.80;
  const copy = JSON.parse(JSON.stringify(proj));
  const used = new Set();
  copy.categories.forEach(c => c.items.forEach(i => used.add(i)));
  for (const id of used) {
    if (copy.products[id]?.image) copy.products[id].image = await recompressDataUrl(copy.products[id].image, maxPx, q);
  }
  if (copy.settings.bgImage) copy.settings.bgImage = await recompressDataUrl(copy.settings.bgImage, maxPx * 2, q);
  if (copy.settings.cover.image) copy.settings.cover.image = await recompressDataUrl(copy.settings.cover.image, maxPx * 2, q);
  if (copy.settings.cover.full) copy.settings.cover.full = await recompressDataUrl(copy.settings.cover.full, maxPx * 2, q);
  return copy;
}
function exportPDF() {
  if (!pageCount()) return toast('Adicione produtos às categorias antes de gerar o PDF');
  modal(`<h3>📄 Gerar PDF do catálogo</h3>
  <p>Escolha a qualidade do arquivo final:</p>
  <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:14px">
    <button class="b pri" id="pdfHigh" style="text-align:left;padding:10px 14px"><b>🖨️ Alta Qualidade (Impressão / Gráfica)</b><br><small>Máxima nitidez nas fotos e códigos de barras.</small></button>
    <button class="b" id="pdfMed" style="text-align:left;padding:10px 14px"><b>📄 Média Qualidade (Padrão / Equilibrado)</b><br><small>Boa nitidez com tamanho de arquivo reduzido.</small></button>
    <button class="b" id="pdfLow" style="text-align:left;padding:10px 14px"><b>📱 Compacto (WhatsApp / E-mail)</b><br><small>Arquivo bem leve para envio rápido no celular.</small></button>
  </div>
  <div class="row"><button class="b" id="pdfCn">Cancelar</button></div>`);
  const run = async mode => {
    closeModal();
    toast('Gerando PDF...');
    try {
      const docProj = await cloneWithQuality(P, mode);
      const out = await ipcRenderer.invoke('export-pdf', buildDocument(docProj), P.name, P.settings.orientation === 'landscape');
      if (out) toast('PDF salvo em: ' + out);
    } catch (e) { toast('Erro ao gerar PDF: ' + e.message); }
  };
  $('#pdfHigh').onclick = () => run('high');
  $('#pdfMed').onclick = () => run('medium');
  $('#pdfLow').onclick = () => run('low');
  $('#pdfCn').onclick = closeModal;
}

// ---------- Grupos de Categorias Salvos ----------
let selGroupId = null, grpSearchText = '';
async function rGrupos() {
  const groups = (await ipcRenderer.invoke('catgroups-list')) || [];
  if (!groups.find(g => g.id === selGroupId)) selGroupId = groups[0]?.id || null;
  const grp = groups.find(g => g.id === selGroupId);
  const pool = current ? P.products : DB;
  const saveGroups = async () => { await ipcRenderer.invoke('catgroups-save', groups); };

  $('#tab-grupos').innerHTML = `<h2>Grupos de Categorias Salvos</h2>
  <div class="split">
   <div class="card-box catlist" style="padding:12px">
    <div class="row"><button class="b pri sm" id="gNew" style="width:100%">➕ Novo grupo</button></div>
    ${groups.map(g => `<div class="item ${g.id === selGroupId ? 'sel' : ''}" data-gid="${g.id}" style="cursor:pointer"><span class="n">${esc(g.name)}</span><span class="cnt">${g.items.length}</span></div>`).join('') || '<i>Nenhum grupo salvo ainda.</i>'}
   </div>
   <div class="card-box" style="padding:14px">${grp ? `
    <div class="row"><h3 class="grow" style="margin:0">${esc(grp.name)} <small style="color:var(--muted)">(${grp.items.length} itens)</small></h3>
      ${current ? `<button class="b pri sm" id="gSendCat" title="Adicionar este grupo como categoria no catálogo aberto">📥 Usar no catálogo</button>` : ''}
      <button class="b sm" id="gRen">Renomear</button><button class="b sm red" id="gDel">Excluir grupo</button></div>
    <div class="row"><input type="search" id="gSearch" class="grow" value="${esc(grpSearchText)}" placeholder="Buscar produto do banco para adicionar ao grupo (ex: %leite%)..."></div>
    <div id="gRes"></div>
    <div class="cat-scroll"><table class="cat-table"><tr><th style="width:24px"></th><th>#</th><th></th><th>Descrição</th><th>Código</th><th>Preço</th><th>Múltiplo</th><th style="width:105px">Ações</th></tr>
    ${grp.items.map((id, i) => { const p = (grp.products && grp.products[id]) || pool[id]; if (!p) return ''; return `<tr data-id="${id}" draggable="true"><td><span class="drag-handle" title="Arrastar para reordenar">⋮⋮</span></td><td>${i + 1}</td><td>${p.image ? `<img class="th" src="${p.image}">` : ''}</td><td>${esc(p.desc)}</td><td>${esc(p.code)}</td><td>${esc(fmtPrice(p.price) || '—')}</td><td>${p.hasMultiplo && p.multiplo ? `<span class="badge-mult">${esc(p.multiplo)}</span>` : '<span style="color:#aaa">—</span>'}</td>
     <td><div class="actions-inline"><button class="b sm ed">Editar</button><button class="b sm red rm" title="Tirar do grupo">🗑️</button></div></td></tr>`; }).join('') || '<tr><td colspan="8"><i>Grupo vazio. Busque produtos acima para adicionar.</i></td></tr>'}</table></div>` : '<i>Selecione ou crie um grupo para editar.</i>'}</div>
  </div>`;

  $('#gNew').onclick = async () => {
    const n = await askText('Nome do novo grupo:'); if (!n) return;
    const g = { id: uid(), name: n, updated: Date.now(), items: [], products: {} };
    groups.unshift(g); selGroupId = g.id;
    await saveGroups(); rGrupos();
  };
  document.querySelectorAll('[data-gid]').forEach(el => {
    el.onclick = () => { selGroupId = el.dataset.gid; rGrupos(); };
  });
  if (!grp) return;
  if (!grp.products) grp.products = {};

  if ($('#gSendCat')) $('#gSendCat').onclick = async () => {
    const dbByNc = {};
    Object.values(DB).forEach(p => { const nc = normCode(p.code); if (nc && !dbByNc[nc]) dbByNc[nc] = p; });
    const remap = {};
    for (const [id, prod] of Object.entries(grp.products)) {
      const nc = normCode(prod.code);
      const cur = P.products[id] || DB[id] || (nc && dbByNc[nc]);
      const targetId = cur ? cur.id : id;
      remap[id] = targetId;
      const merged = cur ? mergeProdFields({ ...cur }, prod) : { ...prod, id: targetId };
      P.products[targetId] = merged; DB[targetId] = { ...merged };
      if (nc && !dbByNc[nc]) dbByNc[nc] = merged;
      if (merged.image) backupOne(merged);
    }
    const seen = new Set();
    const mappedItems = grp.items.map(i => remap[i] || i).filter(i => i && !seen.has(i) && seen.add(i));
    const newCat = { id: uid(), name: grp.name, enabled: true, items: mappedItems };
    P.categories.push(newCat); selCat = newCat.id;
    await saveDB(); touch();
    toast(`Grupo "${grp.name}" adicionado ao catálogo "${P.name}"!`);
  };
  $('#gRen').onclick = async () => {
    const n = await askText('Novo nome do grupo:', grp.name);
    if (n) { grp.name = n; grp.updated = Date.now(); await saveGroups(); rGrupos(); }
  };
  $('#gDel').onclick = async () => {
    if (!confirm('Excluir o grupo "' + grp.name + '"?')) return;
    const next = groups.filter(x => x.id !== grp.id);
    await ipcRenderer.invoke('catgroups-save', next);
    selGroupId = next[0]?.id || null;
    rGrupos();
  };

  const runGrpSearch = () => {
    const raw = grpSearchText;
    if (raw.replace(/%/g, '').trim().length < 2) { $('#gRes').innerHTML = ''; return; }
    const match = buildMatcher(raw);
    const allMatches = Object.values(pool).filter(p => !grp.items.includes(p.id) && match(p));
    const shown = allMatches.slice(0, 200);
    $('#gRes').innerHTML = `<div style="border:1px solid var(--border);border-radius:8px;margin-bottom:10px;background:var(--surface-2)">
      <div class="row" style="padding:5px 10px;margin:0;border-bottom:1px solid var(--border);justify-content:space-between">
        <span class="small" style="color:var(--muted)"><b>${allMatches.length.toLocaleString('pt-BR')}</b> mercadoria(s) encontrada(s)${allMatches.length > 200 ? ' (exibindo 200)' : ''}</span>
        ${allMatches.length ? `<button class="b sm pri" id="gAddAll">➕ Adicionar todos (${allMatches.length})</button>` : ''}
      </div>
      <div style="max-height:220px;overflow-y:auto">${shown.map(p => `<div class="sr-row">
        ${p.image ? `<img class="sr-th" src="${p.image}">` : `<div class="sr-th">📦</div>`}
        <span class="sr-code">${esc(p.code || '—')}</span>
        <span class="sr-desc" title="${esc(p.desc)}">${esc(p.desc)}</span>
        <span class="sr-bar">${p.barcode ? esc(p.barcode) : '—'}</span>
        ${p.price ? `<span class="sr-price">${esc(fmtPrice(p.price))}</span>` : '<span></span>'}
        <button class="b sm pri" data-gadd="${p.id}">Adicionar</button>
      </div>`).join('') || '<i style="padding:8px;display:block">Nada encontrado</i>'}</div>
    </div>`;
    if ($('#gAddAll')) $('#gAddAll').onclick = async () => {
      allMatches.forEach(p => { if (!grp.items.includes(p.id)) { grp.items.push(p.id); grp.products[p.id] = { ...p }; } });
      grp.updated = Date.now(); await saveGroups();
      toast(`${allMatches.length} itens adicionados ao grupo`); rGrupos();
    };
    document.querySelectorAll('[data-gadd]').forEach(b => b.onclick = async () => {
      const id = b.dataset.gadd;
      if (!grp.items.includes(id)) { grp.items.push(id); if (pool[id]) grp.products[id] = { ...pool[id] }; }
      grp.updated = Date.now(); await saveGroups(); rGrupos();
    });
  };
  let tm; $('#gSearch').oninput = e => { grpSearchText = e.target.value; clearTimeout(tm); tm = setTimeout(runGrpSearch, 200); };
  if (grpSearchText.replace(/%/g, '').trim().length >= 2) runGrpSearch();

  let dragId = null;
  document.querySelectorAll('#tab-grupos tr[data-id]').forEach(tr => {
    const id = tr.dataset.id;
    tr.querySelector('.ed').onclick = () => {
      if (!grp.products[id] && pool[id]) grp.products[id] = { ...pool[id] };
      editProduct(id, grp.products, async () => { grp.updated = Date.now(); await saveGroups(); rGrupos(); });
    };
    tr.querySelector('.rm').onclick = async () => {
      grp.items = grp.items.filter(x => x !== id); delete grp.products[id];
      grp.updated = Date.now(); await saveGroups(); rGrupos();
    };
    tr.ondragstart = e => { dragId = id; tr.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; };
    tr.ondragend = () => { dragId = null; document.querySelectorAll('#tab-grupos tr').forEach(r => r.classList.remove('dragging', 'drag-over')); };
    tr.ondragover = e => { if (!dragId || dragId === id) return; e.preventDefault(); tr.classList.add('drag-over'); };
    tr.ondragleave = () => tr.classList.remove('drag-over');
    tr.ondrop = async e => {
      e.preventDefault(); tr.classList.remove('drag-over');
      if (!dragId || dragId === id) return;
      const from = grp.items.indexOf(dragId), to = grp.items.indexOf(id);
      if (from < 0 || to < 0) return;
      grp.items.splice(from, 1); grp.items.splice(to, 0, dragId);
      grp.updated = Date.now(); await saveGroups(); rGrupos();
    };
  });
}

// ---------- Configurações e Suporte ----------
function rConfig() {
  const dbList = Object.values(DB);
  const targetProds = current ? Object.values(P.products) : dbList;
  const withImg = targetProds.filter(p => p.image && (p.code || p.barcode)).length;
  $('#tab-config').innerHTML = `<h2>Configurações</h2>
  <div class="card-box">
    <h3>📦 Banco de Produtos do Programa (Planilha CSV)</h3>
    <p>Importe ou atualize sua planilha de produtos (<code>descrição ; código sistema ; código de barras ; preço</code>). Os produtos ficam salvos no programa e disponíveis em <b>todos os catálogos</b>.</p>
    <p style="color:var(--muted);font-size:13px">• Ao importar novamente, produtos com o mesmo código são atualizados sem perder imagens nem categorias já montadas.<br>• Total salvo no banco: <b>${dbList.length.toLocaleString('pt-BR')} produto(s)</b>.</p>
    <div class="row">
      <button class="b pri" id="cfgImpCsv">📥 Importar / Atualizar planilha CSV</button>
    </div>
  </div>
  <div class="card-box">
    <h3>🖼️ Importação de imagens em massa (por pasta)</h3>
    <p>Selecione uma pasta principal onde cada subpasta tem o <b>código do sistema</b> do produto como nome (ex.: <code>37045/foto.jpg</code>).</p>
    <p style="color:var(--muted);font-size:13px">• Produtos que <b>já possuem imagem não serão sobrescritos</b>.<br>• As imagens importadas também são salvas automaticamente na pasta de backup e vinculadas ao banco de produtos.</p>
    <div class="row">
      <button class="b pri" id="cfgImpDir" ${targetProds.length ? '' : 'disabled'}>📂 Selecionar pasta e importar</button>
      ${!targetProds.length ? '<span class="small" style="color:#b91c1c">Importe a planilha de produtos primeiro.</span>' : ''}
    </div>
    <div id="cfgImpRes" class="small" style="color:var(--text);margin-top:8px"></div>
  </div>
  <div class="card-box">
    <h3>🗜️ Exportar imagens em .zip (por código do sistema)</h3>
    <p>Salva todas as imagens dos produtos em um arquivo <code>.zip</code>, organizadas em subpastas com o código do sistema (ex.: <code>37045/37045.jpg</code>).</p>
    <div class="row">
      <button class="b pri" id="cfgExpZip" ${withImg ? '' : 'disabled'}>💾 Salvar imagens em .zip</button>
      <button class="b" id="cfgOpenDir">📁 Abrir pasta de backup</button>
      <span class="small" style="color:var(--muted)">${withImg.toLocaleString('pt-BR')} produto(s) com imagem prontos para exportar.</span>
    </div>
  </div>
  <div class="card-box">
    <h3>🔄 Atualizações do Programa (GitHub)</h3>
    <p style="margin:6px 0">Versão instalada: <b id="cfgAppVer">v...</b></p>
    <p style="margin:6px 0;color:var(--muted);font-size:13px">O programa verifica automaticamente novas versões ao abrir.</p>
    <div class="row"><button class="b pri" id="cfgChkUpd">🔄 Verificar atualizações agora</button></div>
  </div>
  <div class="card-box">
    <h3>🛟 Suporte e Termos</h3>
    <p style="margin:6px 0"><b>Responsável:</b> Alexandro F. Santos</p>
    <p style="margin:6px 0"><b>E-mail:</b> <a href="mailto:Alexandro1334@gmail.com">Alexandro1334@gmail.com</a>
      <button class="b sm" id="cfgCopyMail" style="margin-left:8px">📋 Copiar e-mail</button></p>
    <p style="margin:10px 0 0"><button class="b sm" id="cfgTerms">📜 Ler Termos de Uso, Privacidade e Segurança</button></p>
  </div>`;
  $('#cfgImpCsv').onclick = importCSV;
  $('#cfgOpenDir').onclick = () => ipcRenderer.invoke('img-open');
  $('#cfgCopyMail').onclick = () => { navigator.clipboard?.writeText('Alexandro1334@gmail.com'); toast('E-mail copiado!'); };
  $('#cfgTerms').onclick = () => showTermsModal(false);
  ipcRenderer.invoke('app-version').then(v => { if ($('#cfgAppVer')) $('#cfgAppVer').textContent = 'v' + v; }).catch(() => {});
  $('#cfgChkUpd').onclick = () => checkForUpdates(false);
  if ($('#cfgImpDir')) $('#cfgImpDir').onclick = async () => {
    const res = await ipcRenderer.invoke('pick-folder-images');
    if (!res) return;
    const byCode = new Map();
    for (const p of targetProds) {
      const c = String(p.code || '').trim();
      const ck = cleanImgKey(c);
      if (c && !byCode.has(c)) byCode.set(c, p);
      if (ck && !byCode.has(ck)) byCode.set(ck, p);
    }
    let imported = 0, skippedHasImg = 0, notFound = 0;
    const statusEl = $('#cfgImpRes');
    statusEl.textContent = `Processando ${res.entries.length} pasta(s)...`;
    for (const ent of res.entries) {
      const p = byCode.get(ent.code) || byCode.get(cleanImgKey(ent.code));
      if (!p) { notFound++; continue; }
      if (p.image) { skippedHasImg++; continue; }
      try {
        const f = await ipcRenderer.invoke('read-image-file', ent.filePath);
        const bin = window.api.base64ToBytes(f.base64);
        p.image = await blobToImageData(new Blob([bin], { type: f.mime }));
        if (DB[p.id]) DB[p.id].image = p.image;
        await backupOne(p);
        imported++;
      } catch (e) {}
    }
    if (imported) { await saveDB(); if (current) touch(); }
    statusEl.innerHTML = `Concluído: <b>${imported}</b> importada(s), <b>${skippedHasImg}</b> mantida(s) (já tinham imagem), <b>${notFound}</b> pasta(s) sem código correspondente.`;
    toast(`${imported} imagens importadas!`);
  };
  if ($('#cfgExpZip')) $('#cfgExpZip').onclick = async () => {
    const items = targetProds
      .filter(p => p.image && (p.code || p.barcode))
      .map(p => ({ code: cleanImgKey(p.code || p.barcode) || String(p.code || p.barcode).trim(), dataUrl: p.image }));
    if (!items.length) return toast('Nenhuma imagem para exportar');
    toast('Gerando .zip...');
    const name = current ? P.name.replace(/[\\/:*?"<>|]/g, '_') + '_imagens' : 'banco_imagens';
    const out = await ipcRenderer.invoke('export-images-zip', items, name);
    if (out) toast(`ZIP salvo com ${out.count} imagens em: ${out.path}`);
  };
}

// ---------- Projeto / biblioteca de catálogos ----------
function loadProject(json) {
  const d = JSON.parse(json), base = newProject(), ds = d.settings || {};
  const merged = { ...DB };
  const byNc = {}, remap = {};
  for (const [id, prod] of Object.entries(merged)) {
    const nc = normCode(prod && prod.code);
    if (nc && !byNc[nc]) byNc[nc] = prod;
  }
  for (const [id, prod] of Object.entries(d.products || {})) {
    if (!prod || typeof prod !== 'object') continue;
    const nc = normCode(prod.code);
    const hit = merged[id] || (nc && byNc[nc]) || null;
    if (hit) {
      merged[hit.id] = {
        ...hit, ...prod, id: hit.id,
        desc: prod.desc || hit.desc || '',
        code: prod.code || hit.code || '',
        barcode: prod.barcode || hit.barcode || '',
        price: prod.price || hit.price || '',
        image: prod.image || hit.image || ''
      };
      if (id !== hit.id) remap[id] = hit.id;
    } else {
      merged[id] = { ...prod, id: prod.id || id };
      if (nc && !byNc[nc]) byNc[nc] = merged[id];
    }
  }
  P = { ...base, ...d, id: d.id || uid(), products: merged, settings: { ...base.settings, ...ds,
    show: { ...base.settings.show, ...ds.show }, header: { ...base.settings.header, ...ds.header },
    cover: { ...base.settings.cover, ...ds.cover }, backCover: { ...base.settings.backCover, ...(ds.backCover || {}) }, colors: { ...base.settings.colors, ...ds.colors } } };
  if (Object.keys(remap).length && Array.isArray(P.categories)) {
    P.categories.forEach(c => {
      const seen = new Set();
      c.items = (c.items || []).map(i => remap[i] || i).filter(i => i && !seen.has(i) && seen.add(i));
    });
  }
  dirty = false; selCat = null; q.page = 0; current = true;
}
async function rHome() {
  const list = (await ipcRenderer.invoke('cat-list')).sort((a, b) => b.updated - a.updated);
  const tn = k => (TEMPLATES[k] || {}).name || '';
  $('#tab-home').innerHTML = `<h2>Meus catálogos</h2>
  <div class="row"><button class="b pri" id="hNew" style="padding:12px 20px;font-size:15px">➕ Criar novo catálogo</button>
   <button class="b" id="hImp">📂 Importar arquivo .catalogo</button></div>
  ${list.length ? `<div class="tpls" style="grid-template-columns:repeat(auto-fill,minmax(310px,1fr))">${list.map(m => `
   <div class="card-box" data-id="${m.id}" style="margin:0;border-top:5px solid ${(TEMPLATES[m.template] || {}).accent || '#1f4e8c'}">
    <h3>${esc(m.name)}</h3>
    <div class="small" style="color:var(--muted)">Modelo ${tn(m.template)}<br>${(m.products || 0).toLocaleString('pt-BR')} produtos • ${(m.items || 0).toLocaleString('pt-BR')} no catálogo<br>Editado em ${new Date(m.updated).toLocaleString('pt-BR')}</div>
    <div class="row" style="margin:12px 0 0;gap:6px"><button class="b pri sm op">Abrir</button><button class="b sm ex">📤 Exportar</button><button class="b sm dp">Duplicar</button><button class="b sm red dl">Excluir</button></div>
   </div>`).join('')}</div>` : '<div class="card-box"><i>Você ainda não tem catálogos. Clique em "Criar novo catálogo" para começar.</i></div>'}`;
  $('#hNew').onclick = newCatalog;
  $('#hImp').onclick = async () => {
    const r = await ipcRenderer.invoke('open-project'); if (!r) return;
    try { loadProject(r.json); P.id = uid(); await saveNow(); toast('Catálogo importado'); await go('produtos'); syncImages().then(() => render()); } catch (e) { toast('Arquivo inválido'); }
  };
  document.querySelectorAll('#tab-home [data-id]').forEach(el => {
    const id = el.dataset.id;
    el.querySelector('.op').onclick = () => openCatalog(id);
    el.querySelector('.ex').onclick = async () => {
      const j = await ipcRenderer.invoke('cat-load', id); if (!j) return toast('Catálogo não encontrado');
      const d = JSON.parse(j);
      const out = await ipcRenderer.invoke('save-project', j, (d.name || 'catalogo').replace(/[\\/:*?"<>|]/g, '_'));
      if (out) toast('Arquivo exportado: ' + out);
    };
    el.querySelector('.dp').onclick = async () => {
      const j = await ipcRenderer.invoke('cat-load', id); if (!j) return;
      const d = JSON.parse(j); d.id = uid(); d.name += ' (cópia)';
      await ipcRenderer.invoke('cat-save', d.id, JSON.stringify(d), { name: d.name, products: Object.keys(DB).length || Object.keys(d.products).length, items: new Set(d.categories.flatMap(c => c.items)).size, template: d.settings.template });
      toast('Catálogo duplicado'); rHome();
    };
    el.querySelector('.dl').onclick = async () => {
      if (!confirm('Excluir este catálogo definitivamente? (dica: exporte um arquivo antes se quiser guardar)')) return;
      await ipcRenderer.invoke('cat-delete', id); rHome();
    };
  });
}
async function openCatalog(id) {
  if (current && dirty) await saveNow();
  const j = await ipcRenderer.invoke('cat-load', id);
  if (!j) return toast('Catálogo não encontrado');
  try { loadProject(j); } catch (e) { return toast('Arquivo corrompido'); }
  await go('produtos');
  syncImages().then(r => { if (r.restored) { toast(r.restored + ' imagens restauradas do backup'); render(); } });
}
async function newCatalog() {
  if (current && dirty) await saveNow();
  const name = await askText('Nome do novo catálogo', 'Meu Catálogo'); if (!name) return;
  P = newProject(); P.name = name; P.settings.header.title = name; P.settings.cover.title = name;
  P.products = { ...DB };
  current = true; selCat = null; q.page = 0;
  await saveNow(); go('produtos');
}
$('#btnSave').onclick = async () => { await saveNow(); toast('Catálogo salvo'); render(); };
$('#btnPdf').onclick = () => { if (!current) return toast('Abra um catálogo primeiro'); exportPDF(); };
$('#modal').onclick = e => { if (e.target.id === 'modal') closeModal(); };

function applyTheme(dark) {
  document.body.classList.toggle('dark', !!dark);
  localStorage.setItem('theme', dark ? 'dark' : 'light');
  const b = $('#btnTheme');
  if (b) b.textContent = dark ? '☀️ Claro' : '🌙 Escuro';
}
applyTheme(localStorage.getItem('theme') === 'dark');
$('#btnTheme').onclick = () => applyTheme(!document.body.classList.contains('dark'));

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#modal').classList.contains('hidden')) closeModal();
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (current) $('#btnSave').click(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') { e.preventDefault(); if (current) exportPDF(); }
});

async function checkForUpdates(silent = true) {
  if (!silent) toast('Verificando atualizações...');
  try {
    const r = await ipcRenderer.invoke('check-update');
    if (!r || !r.ok) {
      if (!silent) toast('Não foi possível verificar atualizações (' + (r?.error || 'sem conexão') + ')');
      return;
    }
    if (!r.hasUpdate) {
      if (!silent) toast('Você já está na versão mais recente (v' + r.current + ')');
      return;
    }
    modal(`<h3>🚀 Nova atualização disponível!</h3>
      <p>Versão atual: <b>v${esc(r.current)}</b> → Nova versão: <b style="color:var(--pri)">v${esc(r.latest)}</b></p>
      ${r.notes ? `<div style="max-height:150px;overflow:auto;background:var(--surface-2);border:1px solid var(--border);border-radius:8px;padding:10px;font-size:12.5px;margin-bottom:12px;white-space:pre-wrap">${esc(r.notes)}</div>` : ''}
      <div id="updProgWrap" style="display:none;margin-bottom:12px">
        <div class="bar"><div id="updBar" style="width:0%"></div></div>
        <div id="updTxt" class="small" style="color:var(--muted)">Baixando... 0%</div>
      </div>
      <div class="row">
        <button class="b pri" id="updGo">⬇️ Baixar e Atualizar Agora</button>
        <button class="b" id="updLater">Depois</button>
      </div>`);
    $('#updLater').onclick = closeModal;
    $('#updGo').onclick = async () => {
      $('#updGo').disabled = true;
      $('#updLater').disabled = true;
      $('#updProgWrap').style.display = 'block';
      const onProg = (e, pct) => {
        if ($('#updBar')) $('#updBar').style.width = pct + '%';
        if ($('#updTxt')) $('#updTxt').textContent = `Baixando instalador... ${pct}%`;
      };
      ipcRenderer.on('update-progress', onProg);
      const dl = await ipcRenderer.invoke('download-install-update', r.url, r.fileName);
      ipcRenderer.removeListener('update-progress', onProg);
      if (!dl.ok) {
        toast('Erro ao baixar atualização: ' + dl.error);
        $('#updGo').disabled = false;
        $('#updLater').disabled = false;
      }
    };
  } catch (e) {
    if (!silent) toast('Erro ao verificar atualizações');
  }
}

function showTermsModal(requireAccept = false) {
  return new Promise(resolve => {
    modal(`<h3>📜 Termos de Uso, Privacidade e Segurança</h3>
      <div style="max-height:320px;overflow-y:auto;border:1px solid var(--border);border-radius:8px;padding:12px;background:var(--surface-2);font-size:12.5px;line-height:1.5;margin-bottom:12px">
        <p><b>1. Licença de Uso — Central Catálago</b><br>O software Central Catálago é fornecido para criação, organização e exportação de catálogos comerciais em PDF. É proibido descompilar, redistribuir com autoria falsa ou utilizar para fins ilícitos.</p>
        <p><b>2. Privacidade e Armazenamento Local</b><br>Todos os seus catálogos, planilhas CSV, preços, grupos e imagens são armazenados <b>exclusivamente no seu computador</b> (pasta de usuário do Windows e Documentos\\Central Catálago). Nenhum dado comercial ou planilha é enviado para servidores externos.</p>
        <p><b>3. Segurança do Programa e Backups</b><br>O aplicativo opera com isolamento de contexto, Política de Segurança de Conteúdo (CSP), gravação atômica de arquivos e cópias de segurança diárias automáticas na pasta <code>Backups</code>. Atualizações são baixadas apenas do repositório oficial no GitHub.</p>
        <p><b>4. Imagens da Internet e Conteúdo</b><br>Ao utilizar a busca ou download de imagens por link, o usuário é responsável pelos direitos de uso das imagens escolhidas e pelas informações (preços, códigos, descrições e CNPJ) inseridas nos catálogos.</p>
        <p><b>5. Garantia e Suporte</b><br>O software é fornecido no estado em que se encontra. Dúvidas e suporte: <b>Alexandro F. Santos</b> — <code>Alexandro1334@gmail.com</code>.</p>
      </div>
      ${requireAccept ? `<label style="display:flex;align-items:center;gap:8px;margin-bottom:12px;cursor:pointer;font-size:13px"><input type="checkbox" id="tChk"> Li e concordo com todos os Termos de Uso, Privacidade e Segurança.</label>
      <div class="row"><button class="b pri" id="tOk" disabled>✅ Aceitar e Continuar</button><button class="b red" id="tNo">Recusar e Sair</button></div>`
      : `<div class="row"><button class="b pri" id="tClose">Fechar</button></div>`}`);
    if (requireAccept) {
      $('#modal').onclick = null;
      $('#tChk').onchange = e => { $('#tOk').disabled = !e.target.checked; };
      $('#tOk').onclick = async () => {
        termsAccepted = true;
        $('#modal').onclick = e => { if (e.target.id === 'modal') closeModal(); };
        closeModal();
        await ipcRenderer.invoke('session-set', { lastCatalogId: current ? P.id : null, lastTab: tab, termsAccepted: true });
        resolve(true);
      };
      $('#tNo').onclick = () => ipcRenderer.invoke('app-quit');
    } else {
      $('#tClose').onclick = () => { closeModal(); resolve(true); };
    }
  });
}

(async () => {
  await loadDB();
  let sess = {};
  try { sess = (await ipcRenderer.invoke('session-get')) || {}; } catch (e) {}
  termsAccepted = !!sess.termsAccepted;
  if (!termsAccepted) {
    go('home');
    await showTermsModal(true);
  }
  setTimeout(() => checkForUpdates(true), 2500);
  try {
    if (sess?.lastCatalogId) {
      const j = await ipcRenderer.invoke('cat-load', sess.lastCatalogId);
      if (j) {
        loadProject(j);
        const targetTab = (sess.lastTab && sess.lastTab !== 'home' && sess.lastTab !== 'aparencia') ? sess.lastTab : 'produtos';
        await go(targetTab);
        toast('Último catálogo restaurado automaticamente');
        syncImages().then(r => { if (r.restored) render(); });
        return;
      }
    }
  } catch (e) {}
  go('home');
})();

window.addEventListener('beforeunload', () => {
  try { ipcRenderer.sendSync('db-save-sync', DB); } catch (e) {}
  if (current && P) {
    try {
      ipcRenderer.sendSync('cat-save-sync', P.id, JSON.stringify(slimProject(P)), metaOf());
    } catch (e) {}
  }
});

