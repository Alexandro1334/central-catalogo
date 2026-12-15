const { contextBridge, ipcRenderer } = require('electron');
const render = require('./render.js');

const INVOKE_ALLOW = new Set([
  'db-load', 'db-save', 'session-get', 'session-set',
  'styles-list', 'styles-save', 'catgroups-list', 'catgroups-save',
  'search-images', 'img-dir', 'img-open', 'img-index', 'img-save', 'img-load-many',
  'cat-list', 'cat-save', 'cat-load', 'cat-delete',
  'save-project', 'open-project', 'open-csv', 'export-pdf', 'download-image',
  'pick-folder-images', 'read-image-file', 'export-images-zip',
  'app-version', 'check-update', 'download-install-update', 'app-quit'
]);
const SYNC_ALLOW = new Set(['db-save-sync', 'cat-save-sync']);
const EVENT_ALLOW = new Set(['update-progress']);

const listenerMap = new WeakMap();

contextBridge.exposeInMainWorld('api', {
  invoke(channel, ...args) {
    if (!INVOKE_ALLOW.has(channel)) return Promise.reject(new Error('Canal IPC não permitido: ' + channel));
    return ipcRenderer.invoke(channel, ...args);
  },
  sendSync(channel, ...args) {
    if (!SYNC_ALLOW.has(channel)) throw new Error('Canal IPC sync não permitido: ' + channel);
    return ipcRenderer.sendSync(channel, ...args);
  },
  on(channel, fn) {
    if (!EVENT_ALLOW.has(channel)) return;
    const wrapped = (e, ...args) => fn(...args);
    listenerMap.set(fn, wrapped);
    ipcRenderer.on(channel, wrapped);
  },
  off(channel, fn) {
    if (!EVENT_ALLOW.has(channel)) return;
    const wrapped = listenerMap.get(fn);
    if (wrapped) ipcRenderer.removeListener(channel, wrapped);
  },
  base64ToBytes(b64) {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  },
  render: {
    TEMPLATES: render.TEMPLATES,
    PRESETS: render.PRESETS,
    WORD_FONTS: render.WORD_FONTS,
    CSS: render.CSS,
    buildPages: render.buildPages,
    buildDocument: render.buildDocument,
    fmtPrice: render.fmtPrice,
  }
});
