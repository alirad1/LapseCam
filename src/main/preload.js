'use strict';

const { contextBridge, ipcRenderer } = require('electron');
const { buildFileName } = require('./filename');

function on(channel, cb) {
  ipcRenderer.removeAllListeners(channel);
  ipcRenderer.on(channel, (_e, payload) => cb(payload));
}

contextBridge.exposeInMainWorld('lapse', {
  platform: process.platform,

  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (partial) => ipcRenderer.invoke('settings:save', partial),

  listSources: () => ipcRenderer.invoke('sources:list'),

  startSession: (meta) => ipcRenderer.invoke('session:start', meta),
  updateSessionMeta: (partial) => ipcRenderer.send('session:meta', partial),
  releaseSession: () => ipcRenderer.invoke('session:release'),
  scanUnfinished: () => ipcRenderer.invoke('recovery:scan'),
  renameOutput: (newBase) => ipcRenderer.invoke('file:rename', newBase),
  fileNameExample: (opts, ext) => buildFileName(opts, ext),
  writeFrame: (sessionDir, index, arrayBuffer) =>
    ipcRenderer.invoke('frame:write', sessionDir, index, new Uint8Array(arrayBuffer)),
  encodeSession: (opts) => ipcRenderer.invoke('session:encode', opts),
  discardSession: (sessionDir) => ipcRenderer.invoke('session:discard', sessionDir),
  onEncodeProgress: (cb) => {
    ipcRenderer.removeAllListeners('encode:progress');
    ipcRenderer.on('encode:progress', (_e, pct) => cb(pct));
  },

  showOverlay: () => ipcRenderer.send('overlay:show'),
  hideOverlay: () => ipcRenderer.send('overlay:hide'),
  updateOverlay: (payload) => ipcRenderer.send('overlay:update', payload),

  chooseFolder: () => ipcRenderer.invoke('dialog:chooseFolder'),
  showItemInFolder: (p) => ipcRenderer.invoke('shell:showItem', p),
  openPath: (p) => ipcRenderer.invoke('shell:openPath', p),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),

  blockSleep: () => ipcRenderer.send('power:block'),
  allowSleep: () => ipcRenderer.send('power:unblock'),

  checkForUpdatesNow: () => ipcRenderer.invoke('update:checkNow'),
  getAppVersion: () => ipcRenderer.invoke('app:version'),

  setMenuState: (state) => ipcRenderer.send('menu:state', state),
  onMenuAction: (cb) => {
    ipcRenderer.removeAllListeners('menu:action');
    ipcRenderer.on('menu:action', (_e, action) => cb(action));
  },

  screenPermission: () => ipcRenderer.invoke('permissions:screen'),
  requestCameraPermission: () => ipcRenderer.invoke('permissions:camera'),
  openScreenPermissionSettings: () => ipcRenderer.invoke('permissions:openScreenSettings'),

  onUpdateAvailable: (cb) => on('update:available', cb),

  onPowerSleep: (cb) => on('power:sleep', cb),
  onPowerWake: (cb) => on('power:wake', cb),
  onDisplayChanged: (cb) => on('display:changed', cb),
  onCloseRequested: (cb) => on('app:close-requested', cb),
  quitNow: () => ipcRenderer.send('app:quit')
});
