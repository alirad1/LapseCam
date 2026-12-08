'use strict';

const {
  app, BrowserWindow, ipcMain, dialog, desktopCapturer, screen, shell, Menu, session,
  powerSaveBlocker, systemPreferences, nativeImage, powerMonitor
} = require('electron');
const path = require('path');
const fs = require('fs');

const { getSettings, saveSettings } = require('./store');
const { encode } = require('./encoder');
const { cleanName } = require('./filename');
const { checkForUpdates, checkNow } = require('./updater');

const isMac = process.platform === 'darwin';

// Keeps the display awake while recording. Tracked by id so repeated
// start/stop calls never stack multiple blockers.
let displayBlockerId = null;
function startDisplayBlocker() {
  if (displayBlockerId === null || !powerSaveBlocker.isStarted(displayBlockerId)) {
    displayBlockerId = powerSaveBlocker.start('prevent-display-sleep');
  }
}
function stopDisplayBlocker() {
  if (displayBlockerId !== null && powerSaveBlocker.isStarted(displayBlockerId)) {
    powerSaveBlocker.stop(displayBlockerId);
  }
  displayBlockerId = null;
}

app.setName('LapseCam');
if (process.platform === 'win32') {
  app.setAppUserModelId('com.lapsecam.app');
}

let mainWin = null;
let overlayWin = null;
let currentSessionDir = null;
let sessionMeta = null;
let metaWrite = Promise.resolve();
let lastOutputPath = null;
// mirrored from the renderer so closing mid-recording can be caught
let recState = 'idle';
let allowClose = false;

const sessionsBase = () => path.join(app.getPath('temp'), 'LapseCam');

function getAppIcon() {
  // macOS takes the app icon from the bundle (.icns), not the window.
  if (isMac) return undefined;
  const packaged = path.join(process.resourcesPath, 'icon.ico');
  if (app.isPackaged && fs.existsSync(packaged)) return packaged;
  return path.join(__dirname, '..', '..', 'build', 'icon.ico');
}

// In development there's no bundle, so give the Dock the same icon.
function setDevDockIcon() {
  if (!isMac || app.isPackaged || !app.dock) return;
  const png = path.join(__dirname, '..', '..', 'build', 'icon.png');
  if (fs.existsSync(png)) app.dock.setIcon(nativeImage.createFromPath(png));
}

// Native menu bar for macOS. On Windows the app draws its own File/Help menu
// in the window; on macOS that in-window menu is hidden and these items send
// the same actions to the renderer instead.
function sendMenuAction(action) {
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send('menu:action', action);
  } else if (action === 'about' || action === 'settings') {
    createMainWindow();
  }
}

// Rebuilt whenever the renderer's recording state changes, so the File
// items' enabled state and the Pause/Resume label stay in step with the UI.
function buildMacMenu(recState = 'idle') {
  const active = recState === 'recording' || recState === 'paused';
  const item = (id, label, action, extra = {}) => ({
    id, label, click: () => sendMenuAction(action), ...extra
  });
  const template = [
    {
      label: app.name,
      submenu: [
        item('about', 'About LapseCam', 'about'),
        item('update', 'Check for Updates…', 'update'),
        { type: 'separator' },
        item('settings', 'Settings…', 'settings', { accelerator: 'Cmd+,' }),
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'File',
      submenu: [
        item('start', 'Start Recording', 'start', { enabled: recState === 'idle' }),
        item('pause', recState === 'paused' ? 'Resume Recording' : 'Pause Recording', 'pause',
          { enabled: active }),
        // "&&" renders a literal "&" (a single one is eaten as a mnemonic).
        item('stop', 'Stop && Save', 'stop', { enabled: active }),
        { type: 'separator' },
        item('recordings', 'Show Recordings', 'recordings'),
        { type: 'separator' },
        { role: 'close' }
      ]
    },
    { role: 'editMenu' },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [
        item('website', 'Visit Website', 'website'),
        item('github', 'View on GitHub', 'github')
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

let lastMenuState = null;
function updateMacMenuState(state) {
  if (!isMac || !state || state === lastMenuState) return;
  lastMenuState = state;
  buildMacMenu(state);
}

function applyContentProtection() {
  if (!mainWin || mainWin.isDestroyed()) return;
  mainWin.setContentProtection(getSettings().hideFromRecording !== false);
}

function sendToMain(channel, payload) {
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send(channel, payload);
}

function isScreenLocked() {
  try {
    return powerMonitor.getSystemIdleState(1) === 'locked';
  } catch {
    return false;
  }
}

function watchPower() {
  powerMonitor.on('suspend', () => sendToMain('power:sleep', { reason: 'suspend' }));
  powerMonitor.on('lock-screen', () => sendToMain('power:sleep', { reason: 'lock' }));
  powerMonitor.on('resume', () => sendToMain('power:wake', { reason: 'resume', locked: isScreenLocked() }));
  powerMonitor.on('unlock-screen', () => sendToMain('power:wake', { reason: 'unlock', locked: false }));
  screen.on('display-added', () => sendToMain('display:changed', { kind: 'added' }));
  screen.on('display-removed', () => sendToMain('display:changed', { kind: 'removed' }));
  screen.on('display-metrics-changed', () => sendToMain('display:changed', { kind: 'metrics' }));
}

function writeSessionMeta() {
  if (!currentSessionDir || !sessionMeta) return;
  const dir = currentSessionDir;
  const json = JSON.stringify(sessionMeta);
  metaWrite = metaWrite
    .then(() => fs.promises.writeFile(path.join(dir, 'session.json'), json))
    .catch(() => {});
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

// sessions left in temp by a crash or a force quit
function scanUnfinished() {
  const base = sessionsBase();
  let entries = [];
  try { entries = fs.readdirSync(base, { withFileTypes: true }); } catch { return []; }
  const found = [];
  for (const e of entries) {
    if (!e.isDirectory() || !e.name.startsWith('session-')) continue;
    const dir = path.join(base, e.name);
    if (dir === currentSessionDir) continue;
    const meta = readJson(path.join(dir, 'session.json')) || {};
    if (meta.done) continue;
    let frames = 0;
    try { frames = fs.readdirSync(dir).filter((n) => /^frame_\d{6}\.jpg$/.test(n)).length; } catch {}
    if (frames < 2) {
      fs.rm(dir, { recursive: true, force: true }, () => {});
      continue;
    }
    let mtime = Date.now();
    try { mtime = fs.statSync(dir).mtimeMs; } catch {}
    found.push({
      dir,
      frames,
      startMs: meta.startMs || mtime,
      endMs: meta.lastFrameAt || mtime,
      activeMs: meta.activeMs || 0,
      outputFps: meta.outputFps || 30,
      format: meta.format || null
    });
  }
  return found.sort((a, b) => b.startMs - a.startMs);
}

function createMainWindow() {
  mainWin = new BrowserWindow({
    width: 980,
    height: 760,
    minWidth: 920,
    minHeight: 640,
    title: 'LapseCam',
    icon: getAppIcon(),
    backgroundColor: '#12121a',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      // capture runs on timers; keep them at full speed when the window is hidden
      backgroundThrottling: false
    }
  });
  applyContentProtection();
  mainWin.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  mainWin.webContents.on('did-finish-load', () => runUpdateCheck());
  mainWin.webContents.on('render-process-gone', () => { recState = 'idle'; });
  mainWin.on('close', (evt) => {
    if (allowClose || recState === 'idle') return;
    evt.preventDefault();
    if (mainWin.isMinimized()) mainWin.restore();
    mainWin.show();
    mainWin.focus();
    mainWin.webContents.send('app:close-requested');
  });
  mainWin.on('closed', () => {
    mainWin = null;
    closeOverlay();
  });
}

function createOverlay() {
  if (overlayWin) return;
  const { workArea } = screen.getPrimaryDisplay();
  const W = 190, H = 56;
  overlayWin = new BrowserWindow({
    width: W,
    height: H,
    x: workArea.x + workArea.width - W - 24,
    y: workArea.y + 24,
    frame: false,
    transparent: true,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'overlay-preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  overlayWin.setAlwaysOnTop(true, 'screen-saver');
  if (isMac) overlayWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayWin.setContentProtection(true);
  overlayWin.loadFile(path.join(__dirname, '..', 'renderer', 'overlay.html'));
  overlayWin.on('closed', () => { overlayWin = null; });
}

function closeOverlay() {
  if (overlayWin) {
    overlayWin.destroy();
    overlayWin = null;
  }
}

function registerIpc() {
  ipcMain.handle('settings:get', () => getSettings());
  ipcMain.handle('settings:save', (_e, partial) => {
    const merged = saveSettings(partial);
    if (partial && 'hideFromRecording' in partial) applyContentProtection();
    return merged;
  });

  ipcMain.handle('sources:list', async () => {
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 0, height: 0 },
      fetchWindowIcons: false
    });
    return sources.map((s) => ({
      id: s.id,
      name: s.name,
      isScreen: s.id.startsWith('screen:')
    }));
  });

  ipcMain.handle('session:start', (_e, meta) => {
    const base = sessionsBase();
    fs.mkdirSync(base, { recursive: true });
    currentSessionDir = fs.mkdtempSync(path.join(base, 'session-'));
    sessionMeta = { ...(meta || {}), done: false };
    writeSessionMeta();
    return currentSessionDir;
  });

  ipcMain.on('session:meta', (_e, partial) => {
    if (!sessionMeta) return;
    Object.assign(sessionMeta, partial);
    writeSessionMeta();
  });

  ipcMain.handle('frame:write', async (_e, sessionDir, index, bytes) => {
    const name = `frame_${String(index).padStart(6, '0')}.jpg`;
    // write then rename so a crash never leaves a half-written frame
    const tmp = path.join(sessionDir, `${name}.part`);
    await fs.promises.writeFile(tmp, Buffer.from(bytes));
    await fs.promises.rename(tmp, path.join(sessionDir, name));
    return true;
  });

  ipcMain.handle('recovery:scan', () => scanUnfinished());

  ipcMain.handle('session:encode', async (_e, opts) => {
    if (!opts || !path.resolve(opts.sessionDir || '').startsWith(sessionsBase())) {
      throw new Error('That recording can’t be found.');
    }
    // Keep the machine awake through the whole encode so a long job isn't
    // interrupted by sleep.
    const encodeBlockerId = powerSaveBlocker.start('prevent-app-suspension');
    try {
      const outputPath = await encode(opts, (pct) => {
        if (mainWin && !mainWin.isDestroyed()) {
          mainWin.webContents.send('encode:progress', pct);
        }
      });
      lastOutputPath = outputPath;
      if (!opts.keepFrames) {
        fs.rm(opts.sessionDir, { recursive: true, force: true }, () => {});
      } else {
        const metaFile = path.join(opts.sessionDir, 'session.json');
        const meta = readJson(metaFile) || {};
        try { fs.writeFileSync(metaFile, JSON.stringify({ ...meta, done: true })); } catch {}
      }
      if (opts.sessionDir === currentSessionDir) {
        currentSessionDir = null;
        sessionMeta = null;
      }
      return outputPath;
    } finally {
      if (powerSaveBlocker.isStarted(encodeBlockerId)) {
        powerSaveBlocker.stop(encodeBlockerId);
      }
    }
  });

  ipcMain.handle('session:discard', (_e, sessionDir) => {
    if (!sessionDir || !path.resolve(sessionDir).startsWith(sessionsBase())) return false;
    fs.rm(sessionDir, { recursive: true, force: true }, () => {});
    if (sessionDir === currentSessionDir) {
      currentSessionDir = null;
      sessionMeta = null;
    }
    return true;
  });

  // the session stays in temp so it can be offered again on next launch
  ipcMain.handle('session:release', () => {
    currentSessionDir = null;
    sessionMeta = null;
    return true;
  });

  // only ever renames the video this app just saved
  ipcMain.handle('file:rename', async (_e, newBase) => {
    if (!lastOutputPath || !fs.existsSync(lastOutputPath)) {
      throw new Error('That video has been moved or deleted.');
    }
    const name = cleanName(newBase);
    if (!name) throw new Error('Enter a name for the video.');
    const { dir, ext } = path.parse(lastOutputPath);
    const target = path.join(dir, `${name}${ext}`);
    if (target === lastOutputPath) return lastOutputPath;
    const caseOnly = target.toLowerCase() === lastOutputPath.toLowerCase();
    if (!caseOnly && fs.existsSync(target)) {
      throw new Error('A video with that name already exists.');
    }
    await fs.promises.rename(lastOutputPath, target);
    lastOutputPath = target;
    return target;
  });

  ipcMain.on('overlay:show', () => createOverlay());
  ipcMain.on('overlay:hide', () => closeOverlay());
  ipcMain.on('overlay:update', (_e, payload) => {
    if (overlayWin && !overlayWin.isDestroyed()) {
      overlayWin.webContents.send('overlay:update', payload);
    }
  });

  ipcMain.handle('dialog:chooseFolder', async () => {
    const res = await dialog.showOpenDialog(mainWin, {
      title: 'Choose output folder',
      properties: ['openDirectory', 'createDirectory']
    });
    return res.canceled ? null : res.filePaths[0];
  });

  ipcMain.handle('shell:showItem', (_e, p) => shell.showItemInFolder(p));
  ipcMain.handle('shell:openPath', (_e, p) => shell.openPath(p));
  ipcMain.handle('shell:openExternal', (_e, url) => shell.openExternal(url));

  ipcMain.on('power:block', () => startDisplayBlocker());
  ipcMain.on('power:unblock', () => stopDisplayBlocker());

  ipcMain.handle('update:checkNow', () => checkNow());
  ipcMain.handle('app:version', () => app.getVersion());

  ipcMain.on('menu:state', (_e, state) => {
    if (state && state.recState) recState = state.recState;
    updateMacMenuState(recState);
  });

  ipcMain.on('app:quit', () => {
    allowClose = true;
    app.quit();
  });

  // macOS privacy permissions. Windows has no equivalent prompts, so these
  // report "granted" there.
  ipcMain.handle('permissions:screen', () =>
    isMac ? systemPreferences.getMediaAccessStatus('screen') : 'granted'
  );
  ipcMain.handle('permissions:camera', async () =>
    isMac ? systemPreferences.askForMediaAccess('camera') : true
  );
  ipcMain.handle('permissions:openScreenSettings', () =>
    shell.openExternal(
      'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture'
    )
  );
}

function runUpdateCheck() {
  const { checkForUpdates: enabled, dismissedVersion } = getSettings();
  if (!enabled) return;
  setTimeout(async () => {
    const info = await checkForUpdates(dismissedVersion);
    if (info && mainWin && !mainWin.isDestroyed()) {
      mainWin.webContents.send('update:available', info);
    }
  }, 2000);
}

app.whenReady().then(() => {
  if (isMac) {
    buildMacMenu();
    setDevDockIcon();
  } else {
    Menu.setApplicationMenu(null);
  }

  // camera is 'media'; screen capture through chromeMediaSource is
  // 'display-capture' (electron 33+). only our own window gets either.
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => {
    const ours = !!mainWin && !mainWin.isDestroyed() && wc === mainWin.webContents;
    cb(ours && (permission === 'media' || permission === 'display-capture'));
  });

  registerIpc();
  watchPower();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  stopDisplayBlocker();
  if (currentSessionDir) {
    try { fs.rmSync(currentSessionDir, { recursive: true, force: true }); } catch {}
  }
  app.quit();
});
