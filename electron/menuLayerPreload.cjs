// menuLayerPreload.cjs: the menu layer's document talks to the main process
// through these six calls and nothing else (electron/browserMenuLayer.cjs).

'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('parallxMenuLayer', {
  onShow: (callback) => { ipcRenderer.on('menu-layer:show', (_e, request) => { try { callback(request); } catch (err) { console.warn('[menu layer]', err); } }); },
  onHide: (callback) => { ipcRenderer.on('menu-layer:hide', () => { try { callback(); } catch { /* ignore */ } }); },
  ready: () => ipcRenderer.send('menu-layer:ready'),
  shown: (token) => ipcRenderer.send('menu-layer:shown', token),
  select: (token, id) => ipcRenderer.send('menu-layer:select', token, String(id)),
  closed: (token) => ipcRenderer.send('menu-layer:closed', token),
});
