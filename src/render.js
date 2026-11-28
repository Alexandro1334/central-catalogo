// Gera o HTML das páginas do catálogo (usado na pré-visualização e no PDF)
const JsBarcode = require('jsbarcode');

const WORD_FONTS = [
  ['', 'Padrão do modelo'],
  ['Calibri, sans-serif', 'Calibri'],
  ["'Calibri Light', Calibri, sans-serif", 'Calibri Light'],
  ['Cambria, serif', 'Cambria'],
  ['Candara, sans-serif', 'Candara'],
  ['Consolas, monospace', 'Consolas'],
  ['Constantia, serif', 'Constantia'],
  ['Corbel, sans-serif', 'Corbel'],
  ["'Segoe UI', sans-serif", 'Segoe UI'],
  ["'Segoe UI Light', 'Segoe UI', sans-serif", 'Segoe UI Light'],
  ["'Segoe Print', cursive", 'Segoe Print'],
  ["'Segoe Script', cursive", 'Segoe Script'],
  ['Arial, sans-serif', 'Arial'],
  ["'Arial Black', sans-serif", 'Arial Black'],
  ["'Arial Narrow', Arial, sans-serif", 'Arial Narrow'],
  ['Bahnschrift, sans-serif', 'Bahnschrift'],
  ["'Book Antiqua', serif", 'Book Antiqua'],
  ["'Bookman Old Style', serif", 'Bookman Old Style'],
  ["'Century Gothic', sans-serif", 'Century Gothic'],
  ["'Comic Sans MS', cursive", 'Comic Sans MS'],
  ["'Courier New', monospace", 'Courier New'],
  ["'Franklin Gothic Medium', sans-serif", 'Franklin Gothic Medium'],
  ['Garamond, serif', 'Garamond'],
  ['Georgia, serif', 'Georgia'],
  ['Impact, sans-serif', 'Impact'],
  ["'Lucida Console', monospace", 'Lucida Console'],
  ["'Lucida Sans Unicode', sans-serif", 'Lucida Sans Unicode'],
  ["'Microsoft Sans Serif', sans-serif", 'Microsoft Sans Serif'],
  ["'Palatino Linotype', serif", 'Palatino Linotype'],
  ["'Sitka Text', Georgia, serif", 'Sitka Text'],
  ['Sylfaen, serif', 'Sylfaen'],
  ['Tahoma, sans-serif', 'Tahoma'],
  ["'Times New Roman', serif", 'Times New Roman'],
  ["'Trebuchet MS', sans-serif", 'Trebuchet MS'],
  ['Verdana, sans-serif', 'Verdana'],
  ['Gabriola, cursive', 'Gabriola'],
  ["'Ink Free', cursive", 'Ink Free'],
];

const PRESETS = [
  { id: 'sobrio_branco', name: 'Branco Sóbrio (Padrão)', swatch: ['#ffffff', '#374151', '#e5e7eb'],
    apply: { template: 'classico', perRow: 3, font: 'Segoe UI, Arial, sans-serif', cardBorder: 'solid', borderColor: '#d1d5db', borderWidth: '0.3', cardTransparent: false, cardShadow: 'none', radius: '1.5', colors: { bg: '#ffffff', card: '#ffffff', text: '#111827', accent: '#374151' }, cover: { align: 'center', titleColor: '#111827', subColor: '#4b5563', overlayColor: '#ffffff', overlayOpacity: 95, showBar: true } } },
  { id: 'sobrio_cinza', name: 'Cinza Executivo (Neutro)', swatch: ['#f3f4f6', '#4b5563', '#ffffff'],
    apply: { template: 'classico', perRow: 3, font: 'Arial, sans-serif', cardBorder: 'solid', borderColor: '#d1d5db', borderWidth: '0.3', cardTransparent: false, cardShadow: 'none', radius: '1', colors: { bg: '#f3f4f6', card: '#ffffff', text: '#1f2937', accent: '#4b5563' }, cover: { align: 'left', titleColor: '#1f2937', subColor: '#4b5563', overlayColor: '#f3f4f6', overlayOpacity: 94, showBar: true } } },
  { id: 'sobrio_pb', name: 'Preto & Branco (Impresso)', swatch: ['#ffffff', '#000000', '#ffffff'],
    apply: { template: 'classico', perRow: 3, font: 'Arial, sans-serif', cardBorder: 'solid', borderColor: '#000000', borderWidth: '0.35', cardTransparent: false, cardShadow: 'none', radius: '0', colors: { bg: '#ffffff', card: '#ffffff', text: '#000000', accent: '#000000' }, cover: { align: 'center', titleColor: '#000000', subColor: '#333333', overlayColor: '#ffffff', overlayOpacity: 96, showBar: true } } },
  { id: 'canva_min', name: 'Minimalista Neutro (Canva)', swatch: ['#f8f5f0', '#78350f', '#f8f5f0'],
    apply: { template: 'minimalista', perRow: 3, font: 'Georgia, serif', cardBorder: 'none', cardTransparent: true, cardShadow: 'none', radius: '0', colors: { bg: '#f8f5f0', card: '#ffffff', text: '#292524', accent: '#78350f' }, cover: { align: 'center', titleColor: '#78350f', subColor: '#57534e', overlayColor: '#f8f5f0', overlayOpacity: 92, showBar: true } } },
  { id: 'canva_b2b', name: 'Atacado Corporativo', swatch: ['#f8fafc', '#0369a1', '#ffffff'],
    apply: { template: 'atacado', perRow: 3, font: 'Segoe UI, Arial, sans-serif', cardBorder: 'solid', borderColor: '#cbd5e1', borderWidth: '0.35', cardTransparent: false, cardShadow: 'none', radius: '2', colors: { bg: '#f8fafc', card: '#ffffff', text: '#0f172a', accent: '#0369a1' }, cover: { align: 'left', titleColor: '#ffffff', subColor: '#e2e8f0', overlayColor: '#0369a1', overlayOpacity: 90, showBar: true } } },
  { id: 'canva_encarte', name: 'Encarte Ofertas', swatch: ['#fef08a', '#dc2626', '#ffffff'],
    apply: { template: 'encarte', perRow: 4, font: 'Impact, sans-serif', cardBorder: 'solid', borderColor: '#dc2626', borderWidth: '0.6', cardTransparent: false, cardShadow: 'soft', radius: '3', colors: { bg: '#fef08a', card: '#ffffff', text: '#111111', accent: '#dc2626' }, cover: { align: 'center', titleColor: '#fef08a', subColor: '#ffffff', overlayColor: '#b91c1c', overlayOpacity: 92, showBar: true } } },
  { id: 'canva_lookbook', name: 'Lookbook Vitrine (Canva)', swatch: ['#fdf2f8', '#be185d', '#ffffff'],
    apply: { template: 'vitrine', perRow: 2, font: 'Georgia, serif', cardBorder: 'solid', borderColor: '#fbcfe8', borderWidth: '0.3', cardTransparent: false, cardShadow: 'soft', radius: '3', colors: { bg: '#fdf2f8', card: '#ffffff', text: '#1f2937', accent: '#be185d' }, cover: { align: 'center', titleColor: '#be185d', subColor: '#4b5563', overlayColor: '#fdf2f8', overlayOpacity: 90, showBar: true } } },
  { id: 'canva_boho', name: 'Boho / Orgânico Natural', swatch: ['#f2f5ee', '#3f6212', '#f2f5ee'],
    apply: { template: 'minimalista', perRow: 3, font: "'Trebuchet MS', sans-serif", cardBorder: 'none', cardTransparent: true, cardShadow: 'none', radius: '2', colors: { bg: '#f2f5ee', card: '#ffffff', text: '#1a2e05', accent: '#3f6212' }, cover: { align: 'center', titleColor: '#3f6212', subColor: '#365314', overlayColor: '#f2f5ee', overlayOpacity: 90, showBar: true } } },
  { id: 'canva_luxo', name: 'Luxo Dourado Escuro', swatch: ['#14141a', '#c9a24b', '#1e1e27'],
    apply: { template: 'elegante', perRow: 3, font: "'Times New Roman', serif", cardBorder: 'solid', borderColor: '#c9a24b', borderWidth: '0.35', cardTransparent: false, cardShadow: 'none', radius: '1.5', colors: { bg: '#14141a', card: '#1e1e27', text: '#f3f4f6', accent: '#c9a24b' }, cover: { align: 'center', titleColor: '#c9a24b', subColor: '#e5e7eb', overlayColor: '#09090b', overlayOpacity: 88, showBar: true } } },
  { id: 'gh_tech', name: 'Tech / Eletrônicos Dark', swatch: ['#0f172a', '#38bdf8', '#1e293b'],
    apply: { template: 'moderno', perRow: 3, font: 'Verdana, sans-serif', cardBorder: 'solid', borderColor: '#334155', borderWidth: '0.3', cardTransparent: false, cardShadow: 'soft', radius: '4', colors: { bg: '#0f172a', card: '#1e293b', text: '#f1f5f9', accent: '#38bdf8' }, cover: { align: 'left', titleColor: '#38bdf8', subColor: '#cbd5e1', overlayColor: '#0f172a', overlayOpacity: 92, showBar: true } } },
  { id: 'canva_beleza', name: 'Beleza & Cosméticos', swatch: ['#f5f3ff', '#7c3aed', '#ffffff'],
    apply: { template: 'moderno', perRow: 3, font: 'Calibri, sans-serif', cardBorder: 'none', cardTransparent: false, cardShadow: 'soft', radius: '5', colors: { bg: '#f5f3ff', card: '#ffffff', text: '#2e1065', accent: '#7c3aed' }, cover: { align: 'center', titleColor: '#ffffff', subColor: '#ede9fe', overlayColor: '#7c3aed', overlayOpacity: 88, showBar: true } } },
  { id: 'canva_saude', name: 'Farmácia & Saúde', swatch: ['#ecfdf5', '#047857', '#ffffff'],
    apply: { template: 'classico', perRow: 3, font: 'Arial, sans-serif', cardBorder: 'solid', borderColor: '#a7f3d0', borderWidth: '0.35', cardTransparent: false, cardShadow: 'none', radius: '2.5', colors: { bg: '#ecfdf5', card: '#ffffff', text: '#064e3b', accent: '#047857' }, cover: { align: 'center', titleColor: '#047857', subColor: '#065f46', overlayColor: '#ecfdf5', overlayOpacity: 92, showBar: true } } },
  { id: 'gh_industrial', name: 'Industrial / Ferramentas', swatch: ['#f1f5f9', '#ea580c', '#ffffff'],
    apply: { template: 'executivo', perRow: 3, font: 'Tahoma, sans-serif', cardBorder: 'solid', borderColor: '#cbd5e1', borderWidth: '0.4', cardTransparent: false, cardShadow: 'none', radius: '1', colors: { bg: '#f1f5f9', card: '#ffffff', text: '#1e293b', accent: '#ea580c' }, cover: { align: 'left', titleColor: '#ffffff', subColor: '#fed7aa', overlayColor: '#1e293b', overlayOpacity: 92, showBar: true } } },
  { id: 'gh_lista', name: 'Lista de Preços Compacta', swatch: ['#ffffff', '#0f766e', '#f3f8f7'],
    apply: { template: 'lista', perRow: 1, font: 'Arial, sans-serif', cardBorder: 'none', cardTransparent: false, cardShadow: 'none', radius: '0', colors: { bg: '#ffffff', card: '#ffffff', text: '#1f2937', accent: '#0f766e' }, cover: { align: 'center', titleColor: '#0f766e', subColor: '#374151', overlayColor: '#f0fdfa', overlayOpacity: 92, showBar: true } } },
  { id: 'canva_kids', name: 'Kids / Colorido Vibrante', swatch: ['#fffbeb', '#e11d48', '#ffffff'],
    apply: { template: 'moderno', perRow: 3, font: "'Comic Sans MS', cursive", cardBorder: 'solid', borderColor: '#fda4af', borderWidth: '0.5', cardTransparent: false, cardShadow: 'soft', radius: '6', colors: { bg: '#fffbeb', card: '#ffffff', text: '#4c0519', accent: '#e11d48' }, cover: { align: 'center', titleColor: '#ffffff', subColor: '#ffe4e6', overlayColor: '#e11d48', overlayOpacity: 88, showBar: true } } },
];

const TEMPLATES = {
  classico:   { name: 'Clássico',     desc: 'Cartões com borda, azul sóbrio',            accent: '#1f4e8c' },
  moderno:    { name: 'Moderno',      desc: 'Cartões arredondados com sombra',           accent: '#7c3aed' },
  minimalista:{ name: 'Minimalista',  desc: 'Limpo, sem bordas, muito branco',           accent: '#222222' },
  varejo:     { name: 'Varejo / Ofertas', desc: 'Colorido, estilo encarte de mercado',   accent: '#e11d26' },
  elegante:   { name: 'Elegante Escuro', desc: 'Fundo escuro com detalhes dourados',     accent: '#c9a24b' },
  lista:      { name: 'Lista Compacta', desc: 'Uma linha por produto, foto à esquerda',  accent: '#0f766e' },
  atacado:    { name: 'Atacado / B2B', desc: 'Foco em código, múltiplo e preço atacado', accent: '#0369a1' },
  vitrine:    { name: 'Vitrine / Lookbook', desc: 'Fotos grandes e visual editorial',    accent: '#be185d' },
  encarte:    { name: 'Encarte / Promo', desc: 'Etiqueta de preço em destaque',          accent: '#dc2626' },
  executivo:  { name: 'Executivo',    desc: 'Corporativo sóbrio com faixa lateral',      accent: '#0f766e' },
};

function fmtPrice(v) {
  if (v === undefined || v === null || String(v).trim() === '') return '';
  let t = String(v).replace(/[^\d,.-]/g, '');
  if (t.includes(',')) t = t.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  const n = parseFloat(t); if (isNaN(n)) return '';
  return 'R$ ' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function lum(h) { h = String(h).replace('#', ''); if (h.length !== 6) return 0; const c = [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16) / 255); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function eanCheck(d) {
  let s = 0;
  for (let i = 0; i < d.length - 1; i++) s += (+d[i]) * ((d.length - i) % 2 === 0 ? 3 : 1);
  return (10 - (s % 10)) % 10 === +d[d.length - 1];
}
const bcCache = new Map();
function barcodeSVG(code, dark) {
  code = String(code || '').trim();
  if (!code) return '';
  const key = code + dark;
  if (bcCache.has(key)) return bcCache.get(key);
  let format = 'CODE128';
  if (/^\d{13}$/.test(code) && eanCheck(code)) format = 'EAN13';
  else if (/^\d{8}$/.test(code) && eanCheck(code)) format = 'EAN8';
  else if (/^\d{12}$/.test(code) && eanCheck(code + '0') === false) format = 'UPC';
  let out = '';
  try {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    JsBarcode(svg, code, { format, height: 40, width: 2, fontSize: 14, margin: 0, displayValue: true,
      background: 'transparent', lineColor: dark ? '#fff' : '#000', xmlDocument: document });
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    out = svg.outerHTML;
  } catch (e) {
    try {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      JsBarcode(svg, code, { format: 'CODE128', height: 40, width: 2, fontSize: 14, margin: 0,
        background: 'transparent', lineColor: dark ? '#fff' : '#000', xmlDocument: document });
      out = svg.outerHTML;
    } catch (e2) { out = ''; }
  }
  bcCache.set(key, out);
  return out;
}

function defaultRows(perRow, landscape) {
  const p = { 1: 5, 2: 4, 3: 4, 4: 3, 5: 3, 6: 3 }[perRow] || 3;
  return landscape ? Math.max(2, p - 1) : p;
}

const CSS = (landscape) => `
@page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 0; }
* { box-sizing: border-box; }
.pages { font-family: 'Segoe UI', Arial, sans-serif; }
.page { width: ${landscape ? 297 : 210}mm; height: ${landscape ? 210 : 297}mm; padding: 9mm; position: relative;
  display: flex; flex-direction: column; overflow: hidden; page-break-after: always; break-after: page; background: var(--bg); color: var(--fg); }
.page:last-child { page-break-after: auto; break-after: auto; }
.bgl { position: absolute; inset: 0; background-size: cover; background-position: center; z-index: 0; pointer-events: none; }
.page > .hdr, .page > .cat, .page > .grid, .page > .ftr { position: relative; z-index: 1; }
.card .p { font-weight: 800; font-size: var(--pricesz, 1.35em); color: var(--accent); margin-top: 1mm; }
.card .m { font-size: var(--multsz, 7.5pt); font-weight: 600; background: #eef6ff; color: var(--accent); padding: .5mm 2mm; border-radius: 1.5mm; margin-top: .8mm; }
.hdr { display: flex; align-items: center; gap: 4mm; padding-bottom: 3mm; margin-bottom: 3mm; border-bottom: 0.7mm solid var(--accent); min-height: 16mm; }
.hdr img { max-height: 14mm; max-width: 40mm; object-fit: contain; }
.hdr .t { font-size: 18pt; font-weight: 700; color: var(--accent); line-height: 1.1; }
.hdr .s { font-size: 9pt; opacity: .75; }
.cat { background: var(--accent); color: var(--accentfg); font-weight: 700; font-size: var(--catsz, 12pt); padding: 1.6mm 4mm; margin-bottom: 3mm; letter-spacing: .5px; text-transform: uppercase; border-radius: var(--r); }
.grid { flex: 1; display: grid; gap: 2.5mm; min-height: 0; }
.card { background: var(--card); border: var(--border); border-radius: var(--r); box-shadow: var(--shadow); padding: 2.2mm; display: flex; flex-direction: column; align-items: center; min-width: 0; min-height: 0; overflow: hidden; }
.card .im { flex: 1; width: 100%; min-height: 0; display: flex; align-items: center; justify-content: center; overflow: hidden; }
.card .im img { max-width: 100%; max-height: 100%; object-fit: var(--imgfit, contain); }
.card .noimg { color: #bbb; font-size: 8pt; border: 1px dashed #ccc; padding: 4mm; border-radius: 2mm; }
.card .d { font-weight: 600; text-align: var(--talign, center); margin-top: 1.5mm; line-height: 1.15; max-height: 3.4em; overflow: hidden; width: 100%; }
.card .c { font-size: var(--codesz, 8pt); opacity: .8; margin-top: .8mm; text-align: var(--talign, center); width: 100%; }
.card .b { width: 100%; margin-top: 1.2mm; text-align: center; }
.card .b svg { width: 100%; max-height: var(--bch, 13mm); height: var(--bch, auto); }
.ftr { display: flex; justify-content: space-between; font-size: 8pt; opacity: .7; padding-top: 2mm; margin-top: 2mm; border-top: 0.3mm solid var(--accent); }
.cover { justify-content: center; align-items: center; text-align: center; padding: 0; }
.cover .bgimg { position: absolute; inset: 0; background-size: cover; background-position: center; }
.cover .ov { position: absolute; inset: 0; background: var(--coverov); }
.cover .in { position: relative; z-index: 1; padding: 20mm; width: 100%; }
.cover .logo { max-height: 40mm; max-width: 90mm; margin-bottom: 12mm; object-fit: contain; }
.cover h1 { font-size: 42pt; margin: 0 0 6mm; line-height: 1.05; color: var(--covertitle); }
.cover .bar { width: 50mm; height: 2mm; background: var(--accent); margin: 0 auto 6mm; }
.cover h2 { font-size: 16pt; font-weight: 400; margin: 0 0 4mm; color: var(--coversub); }
.cover .dt { font-size: 11pt; color: var(--coversub); opacity: .8; }
.cover .cframe { position: absolute; pointer-events: none; z-index: 2; }
.cover .cfooter { position: absolute; left: 16mm; right: 16mm; bottom: 12mm; z-index: 3; font-size: 10pt; color: var(--coversub); opacity: .88; }
.backcover { padding: 14mm; display: flex; flex-direction: column; position: relative; overflow: hidden; }
.backcover .bc-in { position: relative; z-index: 2; display: flex; flex-direction: column; gap: 5mm; width: 100%; }
.backcover .bc-logo { max-height: 36mm; max-width: 80mm; object-fit: contain; }
.backcover .bc-company { font-size: 24pt; font-weight: 800; line-height: 1.1; margin: 0; }
.backcover .bc-slogan { font-size: 12pt; opacity: .85; margin: 0; }
.backcover .bc-meta { display: flex; flex-wrap: wrap; gap: 3mm 7mm; align-items: center; }
.backcover .bc-item { display: inline-flex; align-items: center; gap: 2mm; }
.backcover .bc-ico { width: 4.5mm; height: 4.5mm; flex-shrink: 0; vertical-align: middle; }
.backcover .bc-addrs { display: grid; gap: 3.5mm; width: 100%; }
.backcover .bc-addr { border: 0.3mm solid rgba(128,128,128,.35); border-radius: 2.5mm; padding: 3mm 3.5mm; background: rgba(255,255,255,.12); }
.backcover .bc-addr b { display: flex; align-items: center; gap: 1.5mm; margin-bottom: 1mm; }
/* temas */
.t-classico { --bg:#fff; --fg:#222; --card:#fff; --border:0.3mm solid #c9d3e0; --r:1mm; --shadow:none; --accentfg:#fff; --coverov:linear-gradient(160deg,rgba(255,255,255,.9),rgba(220,230,245,.92)); --covertitle:var(--accent); --coversub:#333; }
.t-moderno { --bg:#f5f3ff; --fg:#241a3d; --card:#fff; --border:none; --r:4mm; --shadow:0 1mm 3mm rgba(80,50,160,.18); --accentfg:#fff; --coverov:linear-gradient(135deg,#7c3aedee,#c026d3dd); --covertitle:#fff; --coversub:#fff; }
.t-moderno .cover .bar { background:#fff; }
.t-minimalista { --bg:#fff; --fg:#222; --card:#fff; --border:none; --r:0; --shadow:none; --accentfg:#fff; --coverov:rgba(255,255,255,.88); --covertitle:#111; --coversub:#555; }
.t-minimalista .cat { background: none; color: var(--accent); border-bottom: 0.3mm solid #999; padding-left: 0; }
.t-minimalista .hdr { border-bottom-width: 0.2mm; }
.t-varejo { --bg:#fff7d6; --fg:#222; --card:#fff; --border:0.6mm solid #e11d26; --r:3mm; --shadow:none; --accentfg:#ffe600; --coverov:linear-gradient(160deg,#e11d26ee,#b30e17ee); --covertitle:#ffe600; --coversub:#fff; }
.t-varejo .cat { font-size: 15pt; transform: skew(-6deg); }
.t-varejo .card .d { color: #b30e17; font-weight: 800; text-transform: uppercase; }
.t-varejo .cover .bar { background:#ffe600; }
.t-elegante { --bg:#14141a; --fg:#eee; --card:#1e1e27; --border:0.3mm solid var(--accent); --r:1.5mm; --shadow:none; --accentfg:#14141a; --coverov:rgba(10,10,14,.82); --covertitle:var(--accent); --coversub:#ddd; }
.t-elegante .card .noimg { border-color:#555; color:#777; }
.t-elegante .cover .bar { height: .6mm; }
.t-lista { --bg:#fff; --fg:#222; --card:#fff; --border:none; --r:0; --shadow:none; --accentfg:#fff; --coverov:linear-gradient(160deg,rgba(255,255,255,.92),rgba(210,240,236,.94)); --covertitle:var(--accent); --coversub:#333; }
.t-lista .grid { grid-template-columns: 1fr !important; gap: 0; }
.t-lista .card { flex-direction: row; align-items: center; border-bottom: 0.25mm solid #ccc; border-radius: 0; padding: 1.5mm 2mm; gap: 4mm; }
.t-lista .card:nth-child(even) { background: #f3f8f7; }
.t-lista .card .im { flex: 0 0 22mm; height: 100%; }
.t-lista .card .d { flex: 1; text-align: left; margin: 0; font-size: 11pt; max-height: none; }
.t-lista .card .c { margin: 0; font-size: 10pt; width: 30mm; }
.t-lista .card .b { width: 55mm; margin: 0; }
.t-lista .card .p { margin: 0; width: 28mm; text-align: right; }
.t-lista .card .m { margin: 0; white-space: nowrap; }
.t-atacado { --bg:#f8fafc; --fg:#0f172a; --card:#fff; --border:0.35mm solid #cbd5e1; --r:2mm; --shadow:none; --accentfg:#fff; --coverov:linear-gradient(150deg,#0f172aee,#0369a1ee); --covertitle:#fff; --coversub:#e2e8f0; }
.t-atacado .cat { border-left: 3mm solid #0ea5e9; }
.t-atacado .card .p { background: var(--accent); color: var(--accentfg); padding: .6mm 3mm; border-radius: 2mm; font-size: 1.2em; }
.t-vitrine { --bg:#fff; --fg:#1f2937; --card:#fff; --border:0.2mm solid #f3e8ff; --r:3mm; --shadow:0 1mm 4mm rgba(0,0,0,.06); --accentfg:#fff; --coverov:linear-gradient(160deg,rgba(255,255,255,.88),rgba(253,242,248,.94)); --covertitle:var(--accent); --coversub:#4b5563; }
.t-vitrine .card { padding: 1.5mm; }
.t-vitrine .card .im { flex: 1.6; }
.t-vitrine .cat { background: none; color: var(--accent); border-bottom: 0.6mm solid var(--accent); text-align: center; font-size: 14pt; }
.t-encarte { --bg:#fef08a; --fg:#111; --card:#fff; --border:0.7mm solid var(--accent); --r:3mm; --shadow:0 1mm 2mm rgba(0,0,0,.15); --accentfg:#fef08a; --coverov:linear-gradient(150deg,#dc2626f0,#991b1bf0); --covertitle:#fef08a; --coversub:#fff; }
.t-encarte .cat { text-align: center; font-size: 15pt; border-radius: 6mm; }
.t-encarte .card .p { background: #fef08a; color: #b91c1c; padding: .8mm 3mm; border-radius: 3mm; border: 0.4mm solid #b91c1c; }
.t-executivo { --bg:#f1f5f9; --fg:#1e293b; --card:#fff; --border:0.3mm solid #cbd5e1; --r:1.5mm; --shadow:0 0.5mm 2mm rgba(15,23,42,.08); --accentfg:#fff; --coverov:linear-gradient(145deg,#0f172af0,#1e293bf0); --covertitle:#fff; --coversub:#cbd5e1; }
.t-executivo .cat { background: #1e293b; border-left: 4mm solid var(--accent); }
`;

function fontSizeFor(perRow) { return { 1: 14, 2: 11.5, 3: 10, 4: 9, 5: 8, 6: 7 }[perRow] || 9; }

function buildPages(p) {
  const s = p.settings;
  const tpl = TEMPLATES[s.template] ? s.template : 'classico';
  const dark = tpl === 'elegante';
  const land = s.orientation === 'landscape';
  const perRow = tpl === 'lista' ? 1 : s.perRow;
  const rows = tpl === 'lista' ? (s.listRows || 10) : (s.rowsPerPage || defaultRows(perRow, land));
  const perPage = perRow * rows;
  const col = s.colors || {};
  const accent = col.accent || s.accent || TEMPLATES[tpl].accent;
  let accentfg = tpl === 'varejo' ? '#ffe600' : tpl === 'elegante' ? '#14141a' : '#fff';
  if (col.accent) accentfg = lum(col.accent) > 0.55 ? '#111' : '#fff';
  const ov = (col.bg ? '--bg:' + col.bg + ';' : '')
    + (col.text ? '--fg:' + col.text + ';' : '')
    + (s.cardTransparent ? '--card:transparent;' : (col.card ? '--card:' + col.card + ';' : ''))
    + (s.radius !== undefined && s.radius !== '' ? '--r:' + s.radius + 'mm;' : '')
    + (s.cardBorder === 'none' ? '--border:none;' : s.cardBorder === 'solid' ? `--border:${s.borderWidth || 0.35}mm solid ${s.borderColor || '#cbd5e1'};` : (s.borderColor ? `--border:${s.borderWidth || 0.35}mm solid ${s.borderColor};` : ''))
    + (s.cardShadow === 'none' ? '--shadow:none;' : s.cardShadow === 'soft' ? '--shadow:0 1.2mm 3.5mm rgba(0,0,0,.12);' : '')
    + (s.barcodeHeight ? '--bch:' + s.barcodeHeight + 'mm;' : '')
    + (s.imgFit ? '--imgfit:' + s.imgFit + ';' : '')
    + (s.textAlign ? '--talign:' + s.textAlign + ';' : '')
    + (s.priceSize && +s.priceSize > 0 ? '--pricesz:' + s.priceSize + 'pt;' : '')
    + (s.multiploSize && +s.multiploSize > 0 ? '--multsz:' + s.multiploSize + 'pt;' : '')
    + (s.codeSize && +s.codeSize > 0 ? '--codesz:' + s.codeSize + 'pt;' : '')
    + (s.catSize && +s.catSize > 0 ? '--catsz:' + s.catSize + 'pt;' : '');
  const fontCss = s.font ? `font-family:${s.font};` : '';
  const extraCss = (s.gap !== undefined && s.gap !== '' ? `.grid{gap:${s.gap}mm !important}` : '')
    + (s.cardTransparent ? `.t-lista .card:nth-child(even){background:transparent !important}` : '')
    + (s.cardPadding !== undefined && s.cardPadding !== '' ? `.card{padding:${s.cardPadding}mm !important}` : '')
    + (s.cardHeight && +s.cardHeight > 0 ? `.grid{grid-auto-rows:${s.cardHeight}mm !important;align-content:start}` : '')
    + (s.imgHeight && +s.imgHeight > 0 ? `.card .im{flex:0 0 ${s.imgHeight}mm !important;height:${s.imgHeight}mm !important}` : '');
  const bgOp = s.bgImage ? (s.bgOpacity ?? 30) / 100 : 0;
  const bgl = s.bgImage ? '<div class="bgl" style="opacity:' + bgOp + '"></div>' : '';
  const bgStyle = (s.bgImage || extraCss) ? `<style>${s.bgImage ? `.bgl{background-image:url(${s.bgImage})}` : ''}${extraCss}</style>` : '';
  const fs = (s.descSize && +s.descSize > 0) ? +s.descSize : fontSizeFor(perRow);

  const hdr = () => !s.header.enabled ? '' : `<div class="hdr">${s.header.logo ? `<img src="${s.header.logo}">` : ''}
    <div><div class="t">${esc(s.header.title)}</div>${s.header.subtitle ? `<div class="s">${esc(s.header.subtitle)}</div>` : ''}</div></div>`;

  const pages = [];
  if (s.cover.enabled && s.cover.mode === 'image' && s.cover.full) {
    pages.push(`<div class="page cover" style="padding:0"><img src="${s.cover.full}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:${s.cover.fit || 'cover'};background:#fff"></div>`);
  } else if (s.cover.enabled) {
    const cv = s.cover;
    const calign = cv.align || 'center';
    const sc = cv.shadowColor || '#000000';
    const mkShad = (sh) => ({
      none: '',
      soft: `text-shadow:0 1mm 2.5mm ${sc}55;`,
      medium: `text-shadow:0 1.5mm 4mm ${sc}99;`,
      strong: `text-shadow:1mm 1.5mm 5mm ${sc}dd;`,
      glow: `text-shadow:0 0 4mm ${sc}cc, 0 0 9mm ${sc}88;`
    }[sh || cv.textShadow || 'none'] || '');
    const mkFmt = (it, un, sh, y) =>
      (it ? 'font-style:italic;' : '')
      + (un ? 'text-decoration:underline;' : '')
      + mkShad(sh)
      + (y ? `transform:translateY(${y}mm);display:inline-block;` : '');

    const cts = (cv.titleSize ? `font-size:${cv.titleSize}pt;` : '') + (cv.titleColor ? `color:${cv.titleColor};` : '') + (cv.titleFont ? `font-family:${cv.titleFont};` : '') + (cv.titleWeight ? `font-weight:${cv.titleWeight};` : '') + mkFmt(cv.titleItalic, cv.titleUnderline, cv.titleShadow, cv.titleY);
    const css = (cv.subSize ? `font-size:${cv.subSize}pt;` : '') + (cv.subColor ? `color:${cv.subColor};` : '') + (cv.subFont ? `font-family:${cv.subFont};` : '') + (cv.subWeight ? `font-weight:${cv.subWeight};` : '') + mkFmt(cv.subItalic, cv.subUnderline, cv.subShadow, cv.subY);
    const cdf = (cv.dateFont ? `font-family:${cv.dateFont};` : '') + (cv.dateWeight ? `font-weight:${cv.dateWeight};` : '') + (cv.subColor ? `color:${cv.subColor};` : '') + mkFmt(cv.dateItalic, cv.dateUnderline, cv.dateShadow, cv.dateY);
    const cls = (cv.logoSize ? `max-height:${cv.logoSize}mm;` : '') + (cv.logoY ? `transform:translateY(${cv.logoY}mm);` : '');
    const bShad = cv.boxShadow === 'inset'
      ? `box-shadow:inset 0 0 28mm ${sc}66;`
      : cv.boxShadow === 'card'
        ? `background:rgba(255,255,255,.12);backdrop-filter:blur(3px);border-radius:4mm;box-shadow:0 4mm 14mm ${sc}55;`
        : '';
    let ovStyle = '';
    if (cv.overlayColor) {
      const op = (cv.overlayOpacity ?? 75) / 100;
      const hex = cv.overlayColor.replace('#', '');
      if (hex.length === 6) {
        const r = parseInt(hex.substr(0, 2), 16), g = parseInt(hex.substr(2, 2), 16), b = parseInt(hex.substr(4, 2), 16);
        ovStyle = `style="background:rgba(${r},${g},${b},${op})"`;
      }
    }
    const cvBgOp = (cv.bgOpacity ?? 100) / 100;
    const bs = cv.borderStyle && cv.borderStyle !== 'none' ? cv.borderStyle : '';
    const bw = cv.borderWidth || 1.5;
    const bi = cv.borderInset ?? 8;
    const bc = cv.borderColor || '#1f4e8c';
    const frameHtml = bs ? `<div class="cframe" style="inset:${bi}mm;border:${bw}mm ${bs} ${bc};"></div>` : '';
    const barMargin = calign === 'left' ? '0 0 6mm 0' : calign === 'right' ? '0 0 6mm auto' : '0 auto 6mm';
    const barHtml = cv.showBar === false ? '' : `<div class="bar" style="margin:${barMargin}"></div>`;
    const cfStyle = (cv.footerFont ? `font-family:${cv.footerFont};` : '')
      + (cv.footerSize ? `font-size:${cv.footerSize}pt;` : '')
      + (cv.footerColor ? `color:${cv.footerColor};` : '')
      + (cv.footerWeight ? `font-weight:${cv.footerWeight};` : '')
      + (cv.footerItalic ? 'font-style:italic;' : '')
      + (cv.footerUnderline ? 'text-decoration:underline;' : '')
      + mkShad(cv.footerShadow);
    const cfBottom = 12 - (cv.footerY || 0);
    const footerHtml = cv.footer ? `<div class="cfooter" style="text-align:${calign};bottom:${cfBottom}mm;${cfStyle}">${esc(cv.footer)}</div>` : '';
    pages.push(`<div class="page cover" style="text-align:${calign}">${cv.image ? `<div class="bgimg" style="background-image:url('${cv.image}');opacity:${cvBgOp}"></div>` : ''}<div class="ov" ${ovStyle}></div>${cv.boxShadow === 'inset' ? `<div class="cframe" style="inset:0;${bShad}"></div>` : ''}${frameHtml}
      <div class="in" style="${cv.boxShadow === 'card' ? bShad : ''}">${cv.logo ? `<img class="logo" src="${cv.logo}" style="${cls}"><br>` : ''}
      <h1 style="${cts}">${esc(cv.title)}</h1>${barHtml}
      ${cv.subtitle ? `<h2 style="${css}">${esc(cv.subtitle)}</h2>` : ''}${cv.date ? `<div class="dt" style="${cdf}">${esc(cv.date)}</div>` : ''}</div>${footerHtml}</div>`);
  }
  const body = [];
  for (const cat of p.categories) {
    if (cat.enabled === false) continue;
    const items = cat.items.map(id => p.products[id]).filter(Boolean);
    if (!items.length) continue;
    for (let i = 0; i < items.length; i += perPage) body.push({ cat: cat.name, items: items.slice(i, i + perPage), cont: i > 0 });
  }
  const hasBack = !!(s.backCover && s.backCover.enabled);
  const total = body.length + pages.length + (hasBack ? 1 : 0);
  body.forEach((pg, idx) => {
    const cards = pg.items.map(it => `<div class="card">
      <div class="im">${it.image ? `<img src="${it.image}">` : '<div class="noimg">sem foto</div>'}</div>
      ${s.show.desc ? `<div class="d">${esc(it.desc)}</div>` : ''}
      ${s.show.code ? `<div class="c">Cód: ${esc(it.code)}</div>` : ''}
      ${s.show.multiplo && it.hasMultiplo && it.multiplo ? `<div class="m">Múltiplo: ${esc(it.multiplo)}</div>` : ''}
      ${s.show.price && fmtPrice(it.price) ? `<div class="p">${fmtPrice(it.price)}</div>` : ''}
      ${s.show.barcode && it.barcode ? `<div class="b">${barcodeSVG(it.barcode, dark)}</div>` : ''}</div>`).join('');
    pages.push(`<div class="page">${bgl}${hdr()}<div class="cat">${esc(pg.cat)}${pg.cont ? ' (cont.)' : ''}</div>
      <div class="grid" style="grid-template-columns:repeat(${perRow},1fr);${s.cardHeight && +s.cardHeight > 0 ? '' : `grid-template-rows:repeat(${rows},1fr)`}">${cards}</div>
      <div class="ftr"><span>${esc(s.footer)}</span><span>${pages.length + 1} / ${total}</span></div></div>`);
  });
  if (hasBack) {
    const bc = s.backCover;
    const icoWA = `<svg class="bc-ico" viewBox="0 0 24 24" fill="#25D366"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.5 14.2c-.2.6-1.3 1.1-1.8 1.2-.5.1-1 .1-1.7-.1-.4-.1-.9-.3-1.6-.6-2.8-1.2-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.8 0-1.3.7-2 .9-2.2.2-.2.5-.3.7-.3h.5c.2 0 .4 0 .6.4.2.5.7 1.7.8 1.8.1.1.1.3 0 .5-.1.2-.2.3-.3.5-.2.2-.3.3-.4.5-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1.1 2.2 1.4 2.5 1.6.3.1.5.1.7-.1.2-.2.8-.9 1-1.2.2-.3.4-.2.7-.1.3.1 1.8.8 2.1 1 .3.2.5.2.6.4.1.2.1.9-.1 1.5z"/></svg>`;
    const icoMail = `<svg class="bc-ico" viewBox="0 0 24 24" fill="currentColor"><path d="M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 4-8 5-8-5V6l8 5 8-5v2z"/></svg>`;
    const icoPin = `<svg class="bc-ico" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/></svg>`;
    const icoWeb = `<svg class="bc-ico" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.9 6h-3a15 15 0 0 0-1.4-3.6A8 8 0 0 1 18.9 8zM12 4.1c.9 1.2 1.6 2.5 2 3.9h-4c.4-1.4 1.1-2.7 2-3.9zM4.3 14a8.2 8.2 0 0 1 0-4h3.3a16 16 0 0 0 0 4H4.3zm.8 2h3a15 15 0 0 0 1.4 3.6A8 8 0 0 1 5.1 16zm3-8h-3a8 8 0 0 1 4.4-3.6A15 15 0 0 0 8.1 8zm3.9 11.9c-.9-1.2-1.6-2.5-2-3.9h4c-.4 1.4-1.1 2.7-2 3.9zM14.3 14H9.7a14 14 0 0 1 0-4h4.6a14 14 0 0 1 0 4zm.2 5.6A15 15 0 0 0 15.9 16h3a8 8 0 0 1-4.4 3.6zM16.4 14a16 16 0 0 0 0-4h3.3a8.2 8.2 0 0 1 0 4h-3.3z"/></svg>`;
    const icoDoc = `<svg class="bc-ico" viewBox="0 0 24 24" fill="currentColor"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z"/></svg>`;

    const bcBgOp = (bc.bgOpacity ?? 100) / 100;
    const bcAlign = bc.align || 'center';
    const bcValign = bc.valign === 'top' ? 'flex-start' : bc.valign === 'bottom' ? 'flex-end' : 'center';
    const bcFg = bc.textColor || '#1e293b';
    const bcAcc = bc.accentColor || accent;
    const bcFont = bc.font ? `font-family:${bc.font};` : '';
    const bcTextFmt = (bc.bold ? 'font-weight:700;' : '') + (bc.italic ? 'font-style:italic;' : '') + (bc.underline ? 'text-decoration:underline;' : '') + (bc.textShadow && bc.textShadow !== 'none' ? 'text-shadow:0 1mm 2.5mm rgba(0,0,0,.35);' : '');
    let bcOv = '';
    if (bc.overlayColor) {
      const op = (bc.overlayOpacity ?? 0) / 100;
      const hex = bc.overlayColor.replace('#', '');
      if (hex.length === 6 && op > 0) {
        const r = parseInt(hex.substr(0, 2), 16), g = parseInt(hex.substr(2, 2), 16), b = parseInt(hex.substr(4, 2), 16);
        bcOv = `<div class="ov" style="background:rgba(${r},${g},${b},${op})"></div>`;
      }
    }
    const bcBorder = bc.borderStyle && bc.borderStyle !== 'none' ? `<div class="cframe" style="inset:8mm;border:${bc.borderWidth || 1}mm ${bc.borderStyle} ${bc.borderColor || bcAcc};"></div>` : '';
    const logoSrc = bc.logo || (bc.useCoverLogo ? s.cover.logo : '');
    const logoAlignCss = bc.logoAlign === 'left' ? 'align-self:flex-start;' : bc.logoAlign === 'right' ? 'align-self:flex-end;' : 'align-self:center;';
    const logoHtml = logoSrc && bc.logoPos !== 'none' ? `<img class="bc-logo" src="${logoSrc}" style="max-height:${bc.logoSize || 34}mm;${logoAlignCss}">` : '';
    const phones = String(bc.phones || '').split(/\n|,/).map(x => x.trim()).filter(Boolean);
    const addrs = (bc.addresses || []).slice(0, bc.addrCount || 1).filter(a => a.address || a.label || a.phone);
    const justify = bcAlign === 'left' ? 'flex-start' : bcAlign === 'right' ? 'flex-end' : 'center';
    pages.push(`<div class="page backcover" style="justify-content:${bcValign};text-align:${bcAlign};background:${bc.bgColor || '#ffffff'};color:${bcFg};${bcFont}font-size:${bc.textSize || 11}pt;${bcTextFmt}">
      ${bc.bgImage ? `<div class="bgimg" style="position:absolute;inset:0;background-size:cover;background-position:center;background-image:url('${bc.bgImage}');opacity:${bcBgOp}"></div>` : ''}${bcOv}${bcBorder}
      <div class="bc-in" style="align-items:${bcAlign === 'left' ? 'flex-start' : bcAlign === 'right' ? 'flex-end' : 'center'}">
        ${bc.logoPos !== 'bottom' ? logoHtml : ''}
        ${bc.company ? `<h1 class="bc-company" style="font-size:${bc.titleSize || 24}pt;color:${bcAcc}">${esc(bc.company)}</h1>` : ''}
        ${bc.slogan ? `<p class="bc-slogan">${esc(bc.slogan)}</p>` : ''}
        <div class="bc-meta" style="justify-content:${justify}">
          ${bc.cnpj ? `<span class="bc-item">${icoDoc} <b>CNPJ:</b> ${esc(bc.cnpj)}</span>` : ''}
          ${phones.map(ph => `<span class="bc-item">${icoWA} ${esc(ph)}</span>`).join('')}
          ${bc.email ? `<span class="bc-item">${icoMail} ${esc(bc.email)}</span>` : ''}
          ${bc.website ? `<span class="bc-item">${icoWeb} ${esc(bc.website)}</span>` : ''}
        </div>
        ${addrs.length ? `<div class="bc-addrs" style="grid-template-columns:repeat(${bc.addrPerRow || 2},1fr);text-align:left">
          ${addrs.map(a => `<div class="bc-addr" style="border-color:${bcAcc}55">
            ${a.label ? `<b style="color:${bcAcc}">${icoPin} ${esc(a.label)}</b>` : ''}
            ${a.address ? `<div>${!a.label ? icoPin + ' ' : ''}${esc(a.address)}</div>` : ''}
            ${a.phone ? `<div style="margin-top:1mm;opacity:.9">${icoWA} ${esc(a.phone)}</div>` : ''}
          </div>`).join('')}
        </div>` : ''}
        ${bc.logoPos === 'bottom' ? logoHtml : ''}
      </div>
    </div>`);
  }
  const html = pages.join('').replace(/<div class="page( cover)?">/g, m => m); // noop
  return `<div class="pages t-${tpl}" style="--accent:${accent};--accentfg:${accentfg};${ov}${fontCss}font-size:${fs}pt">${bgStyle}${html}</div>`
    .replace(/^/, '') + '';
}

function buildDocument(p) {
  const land = p.settings.orientation === 'landscape';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${CSS(land)} body{margin:0}</style></head><body>${buildPages(p)}</body></html>`;
}

module.exports = { fmtPrice, TEMPLATES, PRESETS, WORD_FONTS, CSS, buildPages, buildDocument, barcodeSVG };

