const { ipcRenderer } = require('electron');
const { TEMPLATES, PRESETS, CSS, buildPages, buildDocument, fmtPrice } = require('./render.js');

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
      cover: { enabled: true, mode: 'auto', full: '', fit: 'cover', title: 'Catálogo de Produtos', subtitle: '', date: new Date().toLocaleDateString('pt-BR'), image: '', logo: '', titleSize: 42, subSize: 16, align: 'center', titleColor: '', subColor: '', overlayColor: '', overlayOpacity: 75, showBar: true, logoSize: 40 }
    }
  };
}
let P = null, DB = {};
let filePath = null, dirty = false, selCat = null;
let q = { text: '', page: 0, onlyNoImg: false, onlyNoCat: false };
const PAGE = 50;

let current = false;
async function loadDB() {
  try { DB = (await ipcRenderer.invoke('db-load')) || {}; } catch (e) { DB = {}; }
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
async function go(t) {
  if (tab !== 'home' && current && dirty) await saveNow();
  tab = t;
  if (current) ipcRenderer.invoke('session-set', { lastCatalogId: P.id, lastTab: t });
  else if (t === 'home') ipcRenderer.invoke('session-set', { lastCatalogId: null, lastTab: 'home' });
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
  document.querySelectorAll('.proj').forEach(b => b.style.display = current ? '' : 'none');
  document.querySelectorAll('.tab').forEach(s => s.classList.toggle('active', s.id === 'tab-' + t));
  render();
}
function render() {
  $('#fileInfo').textContent = current ? (P.name + (dirty ? ' • salvando...' : ' • salvo ✓')) : '';
  ({ home: rHome, produtos: rProdutos, catalogo: rCatalogo, preview: rPreview, config: rConfig })[tab]();
}

function pageCount() {
  if (!P) return 0;
  const s = P.settings, land = s.orientation === 'landscape';
  const perRow = s.template === 'lista' ? 1 : s.perRow;
  const rows = s.template === 'lista' ? s.listRows : (s.rowsPerPage || ({ 1: 5, 2: 4, 3: 4, 4: 3, 5: 3, 6: 3 }[perRow] - (land ? 1 : 0)));
  let n = s.cover.enabled ? 1 : 0;
  P.categories.forEach(c => { const k = c.items.filter(i => P.products[i]).length; n += Math.ceil(k / (perRow * Math.max(rows, 1))); });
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
  const byCode = {}, byBar = {};
  Object.values(DB).forEach(p => { if (p.code) byCode[p.code] = p; if (p.barcode) byBar[p.barcode] = p; });
  let added = 0, updated = 0;
  for (let i = start; i < rows.length; i++) {
    const r = rows[i];
    const desc = (r[map.desc] || '').trim(), code = (r[map.code] || '').trim(), barcode = (r[map.barcode] || '').trim();
    if (!desc && !code && !barcode) continue;
    const pr = /\d/.test(r[map.price] || '') ? r[map.price].trim() : '';
    let p = (code && byCode[code]) || (barcode && byBar[barcode]);
    if (p) { Object.assign(p, { desc: desc || p.desc, code: code || p.code, barcode: barcode || p.barcode, price: pr || p.price || '' }); updated++; }
    else { p = { id: uid() + i, desc, code, barcode, price: pr, hasMultiplo: false, multiplo: '', image: '' }; DB[p.id] = p; if (code) byCode[code] = p; if (barcode) byBar[barcode] = p; added++; }
    if (current) P.products[p.id] = p;
    if (cat && !cat.items.includes(p.id)) cat.items.push(p.id);
  }
  await saveDB();
  if (current) touch();
  const sy = await syncImages();
  toast(`Banco atualizado: ${added} novos, ${updated} atualizados` + (sy.restored ? `, ${sy.restored} imagens restauradas` : ''));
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
function modal(html) { $('#modalBox').innerHTML = html; $('#modal').classList.remove('hidden'); }
function closeModal() { $('#modal').classList.add('hidden'); }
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
const imgKey = p => String(p.code || p.barcode || '').trim().replace(/[^A-Za-z0-9_-]/g, '_');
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
  const bin = Buffer.from(r.base64, 'base64');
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
const normTxt = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function buildMatcher(raw) {
  const t = normTxt(raw).trim();
  if (!t) return () => true;
  if (!t.includes('%')) return p => (normTxt(p.desc) + ' ' + normTxt(p.code) + ' ' + normTxt(p.barcode)).includes(t);
  const rx = new RegExp('^' + t.split('%').map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
  return p => rx.test(normTxt(p.desc)) || rx.test(normTxt(p.code)) || rx.test(normTxt(p.barcode)) || rx.test(normTxt(p.desc) + ' ' + normTxt(p.code) + ' ' + normTxt(p.barcode));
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
function editProduct(id) {
  const p = id ? { hasMultiplo: false, multiplo: '', ...P.products[id] } : { id: uid(), desc: '', code: '', barcode: '', price: '', hasMultiplo: false, multiplo: '', image: '' };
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
      <div><button class="b sm" id="fFile">📁 Anexar arquivo</button> <button class="b sm red" id="fClr">Remover</button></div></div>
    <div class="row"><label>Link da imagem</label><input type="text" id="fu" class="grow" placeholder="Cole aqui o link copiado da imagem"><button class="b" id="fDl">⬇️ Baixar</button></div>
    <div class="row"><button class="b pri" id="ok">Salvar</button><button class="b" id="cn">Cancelar</button></div>`);
    const sync = () => {
      p.desc = $('#fd').value.trim(); p.code = $('#fc').value.trim(); p.barcode = $('#fb').value.trim();
      p.price = $('#fp').value.trim(); p.hasMultiplo = $('#fhm').checked; p.multiplo = $('#fm').value.trim();
    };
    $('#fhm').onchange = e => { $('#fm').disabled = !e.target.checked; if (e.target.checked) $('#fm').focus(); };
    $('#fFile').onclick = async () => { sync(); try { const d = await pickImageData(); if (d) p.image = d; } catch (e) { toast(e.message); } draw(); };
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
      P.products[p.id] = p; DB[p.id] = { ...p }; saveDB(); touch(); backupOne(p); closeModal(); render();
    };
  };
  draw();
}

// ---------- Categorias ----------
let catSearchText = '';
function rCatalogo() {
  if (!P.categories.find(c => c.id === selCat)) selCat = P.categories[0]?.id || null;
  const cat = P.categories.find(c => c.id === selCat);
  $('#tab-catalogo').innerHTML = `<h2>Categorias / Seções</h2>
  <div class="split">
   <div class="card-box catlist" style="padding:12px"><div class="row"><button class="b pri sm" id="cAdd" style="width:100%">➕ Nova categoria</button></div>
    ${P.categories.map((c, i) => `<div class="item ${c.id === selCat ? 'sel' : ''}" data-id="${c.id}"><span class="n">${esc(c.name)}</span><span class="cnt">${c.items.length}</span>
      <button class="b sm up" ${i === 0 ? 'disabled' : ''}>▲</button><button class="b sm dn" ${i === P.categories.length - 1 ? 'disabled' : ''}>▼</button></div>`).join('') || '<i>Nenhuma categoria.</i>'}
   </div>
   <div class="card-box" style="padding:14px">${cat ? `
    <div class="row"><h3 class="grow" style="margin:0">${esc(cat.name)} <small style="color:var(--muted)">(${cat.items.length})</small></h3>
      <button class="b sm" id="cSortAz" title="Ordenar produtos de A a Z">🔤 A–Z</button>
      <button class="b sm" id="cSortCd" title="Ordenar por código do sistema">🔢 Código</button>
      <button class="b sm" id="cRen">Renomear</button><button class="b sm red" id="cDel">Excluir</button></div>
    <div class="row"><input type="search" id="cSearch" class="grow" value="${esc(catSearchText)}" placeholder="Buscar produto para adicionar (ex: %leite%)..."></div>
    <div id="cRes"></div>
    <div class="cat-scroll"><table class="cat-table"><tr><th style="width:24px"></th><th>#</th><th></th><th>Descrição</th><th>Código</th><th>Preço</th><th>Múltiplo</th><th style="width:105px">Ações</th></tr>
    ${cat.items.map((id, i) => { const p = P.products[id]; if (!p) return ''; return `<tr data-id="${id}" draggable="true"><td><span class="drag-handle" title="Arrastar para reordenar">⋮⋮</span></td><td>${i + 1}</td><td>${p.image ? `<img class="th" src="${p.image}">` : ''}</td><td>${esc(p.desc)}</td><td>${esc(p.code)}</td><td>${esc(fmtPrice(p.price) || '—')}</td><td>${p.hasMultiplo && p.multiplo ? `<span class="badge-mult">${esc(p.multiplo)}</span>` : '<span style="color:#aaa">—</span>'}</td>
     <td><div class="actions-inline"><button class="b sm ed">Editar</button><button class="b sm red rm" title="Tirar da categoria">🗑️</button></div></td></tr>`; }).join('') || '<tr><td colspan="8"><i>Categoria vazia. Busque acima ou use a aba Produtos.</i></td></tr>'}</table></div>` : '<i>Crie uma categoria para começar.</i>'}</div>
  </div>`;
  $('#cAdd').onclick = async () => { const n = await askText('Nome da categoria'); if (!n) return; const c = { id: uid(), name: n, items: [] }; P.categories.push(c); selCat = c.id; touch(); rCatalogo(); };
  document.querySelectorAll('.catlist .item').forEach((el, i) => {
    el.onclick = e => { if (e.target.tagName === 'BUTTON') return; selCat = el.dataset.id; rCatalogo(); };
    el.querySelector('.up').onclick = () => { swap(P.categories, i, i - 1); touch(); rCatalogo(); };
    el.querySelector('.dn').onclick = () => { swap(P.categories, i, i + 1); touch(); rCatalogo(); };
  });
  if (!cat) return;
  $('#cSortAz').onclick = () => { cat.items.sort((a, b) => (P.products[a]?.desc || '').localeCompare(P.products[b]?.desc || '', 'pt-BR')); touch(); rCatalogo(); };
  $('#cSortCd').onclick = () => { cat.items.sort((a, b) => (P.products[a]?.code || '').localeCompare(P.products[b]?.code || '', 'pt-BR', { numeric: true })); touch(); rCatalogo(); };
  $('#cRen').onclick = async () => { const n = await askText('Novo nome', cat.name); if (n) { cat.name = n; touch(); rCatalogo(); } };
  $('#cDel').onclick = () => { if (confirm('Excluir a categoria "' + cat.name + '"? (os produtos continuam cadastrados)')) { P.categories = P.categories.filter(c => c !== cat); touch(); rCatalogo(); } };
  const runCatSearch = () => {
    const raw = catSearchText;
    if (raw.replace(/%/g, '').trim().length < 2) { $('#cRes').innerHTML = ''; return; }
    const match = buildMatcher(raw);
    const r = Object.values(P.products).filter(p => !cat.items.includes(p.id) && match(p)).slice(0, 12);
    $('#cRes').innerHTML = `<div style="border:1px solid #cde;border-radius:8px;margin-bottom:10px;max-height:185px;overflow-y:auto">${r.map(p => `<div class="row" style="padding:4px 10px;margin:0;border-bottom:1px solid #f1f5f9"><span class="grow">${esc(p.desc)} <small>(${esc(p.code)}${p.price ? ' • ' + esc(fmtPrice(p.price)) : ''})</small></span><button class="b sm pri" data-add="${p.id}">Adicionar</button></div>`).join('') || '<i style="padding:8px;display:block">Nada encontrado</i>'}</div>`;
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

function rPreview() {
  const s = P.settings, cv = s.cover;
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
        <summary>🎨 Cores e Fundo das Páginas</summary>
        <div class="pv-body">
          <div class="pv-row"><label>Destaque</label><input type="color" id="pvCA" value="${s.colors.accent || TEMPLATES[s.template].accent}"></div>
          <div class="pv-row"><label>Fundo página</label><input type="color" id="pvCB" value="${s.colors.bg || '#ffffff'}"></div>
          <div class="pv-row"><label>Fundo caixas</label><input type="color" id="pvCC" value="${s.colors.card || '#ffffff'}" ${s.cardTransparent ? 'disabled' : ''}></div>
          <div class="pv-row"><label>Cor do texto</label><input type="color" id="pvCT" value="${s.colors.text || '#222222'}"></div>
          <div class="row" style="margin:4px 0"><button class="b sm" id="pvBgPick">🖼️ Fundo (arquivo)</button><button class="b sm red" id="pvBgClr">Remover</button></div>
          <div class="row" style="margin:0"><input type="text" id="pvBgUrl" class="grow" placeholder="Link da imagem de fundo" style="font-size:12px"><button class="b sm" id="pvBgDl">Baixar</button></div>
          <div class="pv-row"><label>Transpar. fundo</label><input type="range" id="pvBgO" min="5" max="100" value="${s.bgOpacity ?? 30}" ${s.bgImage ? '' : 'disabled'}><span class="pv-val" id="pvBgOV">${s.bgOpacity ?? 30}%</span></div>
          <button class="b sm" id="pvColReset">↺ Voltar às cores do modelo</button>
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
            <div class="row" style="margin:2px 0"><button class="b sm" id="pvCF">🖼️ Escolher capa</button><button class="b sm red" id="pvCFx">Remover</button></div>
            <div class="row" style="margin:0"><input type="text" id="pvCFu" class="grow" placeholder="Link da capa" style="font-size:12px"><button class="b sm" id="pvCFdl">Baixar</button></div>
            <div class="pv-row"><label>Ajuste</label><select id="pvCFit"><option value="cover" ${cv.fit !== 'contain' ? 'selected' : ''}>Preencher página</option><option value="contain" ${cv.fit === 'contain' ? 'selected' : ''}>Mostrar inteira</option></select></div>
          ` : `
            <div class="pv-row"><label>Título</label><input type="text" id="pvCT" value="${esc(cv.title)}"></div>
            <div class="pv-row"><label>Tam. título</label><input type="range" id="pvCTS" min="20" max="72" value="${cv.titleSize || 42}"><span class="pv-val" id="pvCTSV">${cv.titleSize || 42}pt</span></div>
            <div class="pv-row"><label>Cor título</label><input type="color" id="pvCTC" value="${cv.titleColor || '#1f4e8c'}"></div>
            <div class="pv-row"><label>Subtítulo</label><input type="text" id="pvCS" value="${esc(cv.subtitle)}"></div>
            <div class="pv-row"><label>Tam. subtítulo</label><input type="range" id="pvCSS" min="10" max="34" value="${cv.subSize || 16}"><span class="pv-val" id="pvCSSV">${cv.subSize || 16}pt</span></div>
            <div class="pv-row"><label>Cor subtítulo</label><input type="color" id="pvCSC" value="${cv.subColor || '#333333'}"></div>
            <div class="pv-row"><label>Data / texto</label><input type="text" id="pvCD" value="${esc(cv.date)}"></div>
            <div class="pv-row"><label>Alinhamento</label><select id="pvCAl"><option value="center" ${(cv.align || 'center') === 'center' ? 'selected' : ''}>Centralizado</option><option value="left" ${cv.align === 'left' ? 'selected' : ''}>À esquerda</option><option value="right" ${cv.align === 'right' ? 'selected' : ''}>À direita</option></select></div>
            <div class="pv-row"><label>Tam. logo</label><input type="range" id="pvCLS" min="15" max="80" value="${cv.logoSize || 40}"><span class="pv-val" id="pvCLSV">${cv.logoSize || 40}mm</span></div>
            <div class="row" style="margin:2px 0"><button class="b sm" id="pvCL">🖼️ Logo capa</button><button class="b sm red" id="pvCLx">Remover</button></div>
            <div class="row" style="margin:2px 0"><button class="b sm" id="pvCI">🖼️ Fundo capa</button><button class="b sm red" id="pvCIx">Remover</button></div>
            <div class="row" style="margin:0"><input type="text" id="pvCIu" class="grow" placeholder="Link fundo da capa" style="font-size:12px"><button class="b sm" id="pvCIdl">Baixar</button></div>
            <div class="pv-row"><label>Cor película</label><input type="color" id="pvCOC" value="${cv.overlayColor || '#ffffff'}"></div>
            <div class="pv-row"><label>Opac. película</label><input type="range" id="pvCOO" min="0" max="100" value="${cv.overlayOpacity ?? 75}"><span class="pv-val" id="pvCOOV">${cv.overlayOpacity ?? 75}%</span></div>
          `}
        </div>
      </details>

      <details class="pv-group" open>
        <summary>🎨 Modelos Prontos (15 Estilos)</summary>
        <div class="pv-body">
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

  pBind('pvName', i => { P.name = i.value; $('#fileInfo').textContent = P.name + ' • salvando...'; });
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
  pBind('pvCTS', i => { cv.titleSize = +i.value; }, 'oninput', 'pvCTSV', v => v + 'pt');
  pBind('pvCTC', i => { cv.titleColor = i.value; });
  pBind('pvCS', i => { cv.subtitle = i.value; });
  pBind('pvCSS', i => { cv.subSize = +i.value; }, 'oninput', 'pvCSSV', v => v + 'pt');
  pBind('pvCSC', i => { cv.subColor = i.value; });
  pBind('pvCD', i => { cv.date = i.value; });
  pBind('pvCAl', i => { cv.align = i.value; }, 'onchange');
  pBind('pvCLS', i => { cv.logoSize = +i.value; }, 'oninput', 'pvCLSV', v => v + 'mm');
  pickTo('pvCL', cv, 'logo', 600); clrTo('pvCLx', cv, 'logo');
  pickTo('pvCI', cv, 'image', 1600); clrTo('pvCIx', cv, 'image');
  if ($('#pvCIdl')) $('#pvCIdl').onclick = async () => { try { cv.image = await imageFromUrl($('#pvCIu').value); touch(); live(); } catch (e) { toast('Falha: ' + e.message); } };
  pBind('pvCOC', i => { cv.overlayColor = i.value; });
  pBind('pvCOO', i => { cv.overlayOpacity = +i.value; }, 'oninput', 'pvCOOV', v => v + '%');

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
    <h3>🛟 Suporte</h3>
    <p style="margin:6px 0"><b>Responsável:</b> Alexandro F. Santos</p>
    <p style="margin:6px 0"><b>E-mail:</b> <a href="mailto:Alexandro1334@gmail.com">Alexandro1334@gmail.com</a>
      <button class="b sm" id="cfgCopyMail" style="margin-left:8px">📋 Copiar e-mail</button></p>
  </div>`;
  $('#cfgImpCsv').onclick = importCSV;
  $('#cfgOpenDir').onclick = () => ipcRenderer.invoke('img-open');
  $('#cfgCopyMail').onclick = () => { navigator.clipboard?.writeText('Alexandro1334@gmail.com'); toast('E-mail copiado!'); };
  ipcRenderer.invoke('app-version').then(v => { if ($('#cfgAppVer')) $('#cfgAppVer').textContent = 'v' + v; }).catch(() => {});
  $('#cfgChkUpd').onclick = () => checkForUpdates(false);
  if ($('#cfgImpDir')) $('#cfgImpDir').onclick = async () => {
    const res = await ipcRenderer.invoke('pick-folder-images');
    if (!res) return;
    const byCode = new Map();
    for (const p of targetProds) {
      const c = String(p.code || '').trim();
      if (c) byCode.set(c, p);
    }
    let imported = 0, skippedHasImg = 0, notFound = 0;
    const statusEl = $('#cfgImpRes');
    statusEl.textContent = `Processando ${res.entries.length} pasta(s)...`;
    for (const ent of res.entries) {
      const p = byCode.get(ent.code);
      if (!p) { notFound++; continue; }
      if (p.image) { skippedHasImg++; continue; }
      try {
        const f = await ipcRenderer.invoke('read-image-file', ent.filePath);
        const bin = Buffer.from(f.base64, 'base64');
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
      .map(p => ({ code: String(p.code || p.barcode).trim(), dataUrl: p.image }));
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
  for (const [id, prod] of Object.entries(d.products || {})) {
    merged[id] = merged[id] ? { ...merged[id], ...prod, image: prod.image || merged[id].image } : prod;
  }
  P = { ...base, ...d, id: d.id || uid(), products: merged, settings: { ...base.settings, ...ds,
    show: { ...base.settings.show, ...ds.show }, header: { ...base.settings.header, ...ds.header },
    cover: { ...base.settings.cover, ...ds.cover }, colors: { ...base.settings.colors, ...ds.colors } } };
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
  const j = await ipcRenderer.invoke('cat-load', id);
  if (!j) return toast('Catálogo não encontrado');
  try { loadProject(j); } catch (e) { return toast('Arquivo corrompido'); }
  await go('produtos');
  syncImages().then(r => { if (r.restored) { toast(r.restored + ' imagens restauradas do backup'); render(); } });
}
async function newCatalog() {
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

(async () => {
  await loadDB();
  setTimeout(() => checkForUpdates(true), 2500);
  try {
    const sess = await ipcRenderer.invoke('session-get');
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

