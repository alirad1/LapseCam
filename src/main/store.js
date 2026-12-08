'use strict';

const path = require('path');
const os = require('os');
// electron-store is ESM-only from v9; electron's node loads it through require
const storeModule = require('electron-store');
const Store = storeModule.default || storeModule;

// Windows keeps videos in ~/Videos, macOS in ~/Movies.
const videosDirName = process.platform === 'darwin' ? 'Movies' : 'Videos';
const defaultOutputFolder = path.join(os.homedir(), videosDirName, 'LapseCam');

const defaults = {
  theme: 'purple',
  mode: 'screen-overlay',
  sourceId: '',
  webcamDeviceId: '',
  showFloatingTimer: false,
  stampSize: 'medium',
  stampPosition: 'topleft',
  stampContent: 'elapsed',
  speedPreset: '150',
  intervalSeconds: 5,
  outputFps: 30,
  format: 'mp4',
  jpegQuality: 0.9,
  maxDimension: 1920,
  overlay: { x: 0.73, y: 0.7, w: 0.24, h: 0.27 },
  blurRegions: [],
  outputFolder: defaultOutputFolder,
  keepFrames: false,
  fileNamePrefix: 'Study Session',
  fileNameTime: 'start',
  hideFromRecording: true,
  autoStopHours: 0,
  checkForUpdates: true,
  dismissedVersion: ''
};

const store = new Store({
  name: 'lapsecam-settings',
  defaults
});

function getSettings() {
  return { ...defaults, ...store.store };
}

function saveSettings(partial) {
  const merged = { ...getSettings(), ...(partial || {}) };
  store.set(merged);
  return merged;
}

module.exports = { getSettings, saveSettings };
