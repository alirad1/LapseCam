'use strict';

const $ = (id) => document.getElementById(id);

const els = {
  modeGroup: $('modeGroup'),
  sourceSelect: $('sourceSelect'),
  sourceLabel: $('sourceLabel'),
  webcamSelect: $('webcamSelect'),
  webcamLabel: $('webcamLabel'),
  refreshSources: $('refreshSources'),
  previewCanvas: $('previewCanvas'),
  previewMsg: $('previewMsg'),
  previewHint: $('previewHint'),
  previewHintText: $('previewHintText'),
  previewHintClose: $('previewHintClose'),
  speedSelect: $('speedSelect'),
  speedSummary: $('speedSummary'),
  recordBtn: $('recordBtn'),
  recordBtnLabel: $('recordBtnLabel'),
  stopBtn: $('stopBtn'),
  openFolder: $('openFolder'),
  stateDot: $('stateDot'),
  statusLine: $('statusLine'),
  resultBar: $('resultBar'),
  resultName: $('resultName'),
  resultRename: $('resultRename'),
  resultRenameForm: $('resultRenameForm'),
  resultRenameInput: $('resultRenameInput'),
  resultRenameCancel: $('resultRenameCancel'),
  resultExt: $('resultExt'),
  resultShow: $('resultShow'),
  resultDismiss: $('resultDismiss'),
  cameraPosField: $('cameraPosField'),
  cornerPicker: $('cornerPicker'),
  elapsedStat: $('elapsedStat'),
  framesStat: $('framesStat'),
  videoLenStat: $('videoLenStat'),
  encodeArea: $('encodeArea'),
  encodeFill: $('encodeFill'),
  encodeLabel: $('encodeLabel'),
  settingsBtn: $('settingsBtn'),
  settingsModal: $('settingsModal'),
  settingsX: $('settingsX'),
  themeSelect: $('themeSelect'),
  stampContent: $('stampContent'),
  intervalInput: $('intervalInput'),
  fpsInput: $('fpsInput'),
  folderInput: $('folderInput'),
  browseFolder: $('browseFolder'),
  openFolderSettings: $('openFolderSettings'),
  keepFrames: $('keepFrames'),
  fileNamePrefix: $('fileNamePrefix'),
  fileNameTime: $('fileNameTime'),
  fileNameExample: $('fileNameExample'),
  hideFromRecording: $('hideFromRecording'),
  floatingTimer: $('floatingTimer'),
  stampSize: $('stampSize'),
  stampPos: $('stampPos'),
  autoStopHours: $('autoStopHours'),
  checkForUpdates: $('checkForUpdates'),
  blurDock: $('blurDock'),
  blurDrawBtn: $('blurDrawBtn'),
  blurFullScreenBtn: $('blurFullScreenBtn'),
  blurRemoveSelectedBtn: $('blurRemoveSelectedBtn'),
  updateBanner: $('updateBanner'),
  updateBannerText: $('updateBannerText'),
  updateDownload: $('updateDownload'),
  updateDismiss: $('updateDismiss'),
  menuStart: $('menuStart'),
  menuPause: $('menuPause'),
  menuStop: $('menuStop'),
  topbarVersion: $('topbarVersion'),
  dialogModal: $('dialogModal'),
  dialogTitle: $('dialogTitle'),
  dialogMsg: $('dialogMsg'),
  dialogActions: $('dialogActions'),
  aboutModal: $('aboutModal'),
  aboutX: $('aboutX'),
  aboutVersion: $('aboutVersion')
};

const LINKS = {
  website: 'https://lapsecam.alirad.dev',
  github: 'https://github.com/alirad1/LapseCam',
  paypal: 'https://www.paypal.com/paypalme/theradicalone'
};

const getRadio = (name) => document.querySelector(`input[name="${name}"]:checked`).value;
const setRadio = (name, value) => {
  const el = document.querySelector(`input[name="${name}"][value="${value}"]`);
  if (el) el.checked = true;
};

let settings = null;

let screenStream = null;
let webcamStream = null;
const screenVideo = document.createElement('video');
const webcamVideo = document.createElement('video');
screenVideo.muted = webcamVideo.muted = true;

let recState = 'idle';
let sessionDir = null;
let frameIndex = 0;
let captureTimer = null;
let clockTimer = null;
let recordStartMs = 0;
let pausedAccumMs = 0;
let pauseStartMs = 0;
let activeTimings = null;
let autoStopTimer = null;
let blurModeActive = false;
let selectedBlurIndex = -1;
let pendingUpdate = null;
let speedMarker = null;
let lastSpeedValue = null;
let dialogResolver = null;
let dialogCancelValue = null;
let swapDepth = 0;
let screenSourceId = null;
let cameraDeviceId = null;
let autoPaused = false;
const away = { asleep: false, locked: false };
let recoveryTimer = null;
let recoveryAttempt = 0;
let skipping = false;
let quitAfterEncode = false;
let accentColor = '#7c5cff';
let hover = null;
let overlayKey = '';
const SNAP_MARGIN = 0.025;
const SNAP_ZONE = 0.012;
const HANDLE_PX = 10;
const CANVAS_FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
let cameraHintTimer = null;
let cameraHintDismissedSession = false;
const CAMERA_HINT_MS = 10000;

const MIN_BLUR = 0.05;
const BLUR_PX = 24;
const blurScratch = document.createElement('canvas');
const blurCtx = blurScratch.getContext('2d');

const captureCanvas = document.createElement('canvas');
const captureCtx = captureCanvas.getContext('2d');

const previewCtx = els.previewCanvas.getContext('2d');

function setStatus(msg, isError = false, italic = false) {
  els.statusLine.textContent = msg || '';
  els.statusLine.classList.toggle('error', isError);
  els.statusLine.classList.toggle('italic', italic);
}

// On macOS the native menu bar replaces the in-window File/Help menu.
const IS_MAC = window.lapse.platform === 'darwin';
if (IS_MAC) document.documentElement.classList.add('platform-darwin');

// Turns a raw/IPC error into a short, readable message for the status bar.
function cleanError(err) {
  let m = err && err.message ? err.message : String(err || '');
  m = m.replace(/Error invoking remote method '[^']*':\s*/g, '');
  m = m.replace(/^(Error:\s*)+/, '');
  m = m.split('\n')[0].trim();
  if (m.length > 120) m = m.slice(0, 117) + '…';
  return m;
}

const isActive = () => recState === 'recording' || recState === 'paused';
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

function fmtLength(ms) {
  if (ms < 60000) return 'less than a minute';
  const mins = Math.round(ms / 60000);
  const h = Math.floor(mins / 60), m = mins % 60;
  if (!h) return `${m} min`;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}

function fmtWhen(ms) {
  return new Date(ms).toLocaleString(undefined, {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
  });
}

function setStateDot() {
  els.stateDot.className = 'state-dot' +
    (recState === 'recording' ? ' recording'
      : recState === 'paused' ? ' paused'
      : recState === 'encoding' ? ' encoding' : '');
}

function fmtHMS(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

function elapsedMs() {
  if (!recordStartMs) return 0;
  const pausePart = recState === 'paused' ? Date.now() - pauseStartMs : 0;
  return Date.now() - recordStartMs - pausedAccumMs - pausePart;
}

function effectiveTimings() {
  const preset = els.speedSelect.value;
  if (preset === 'custom') {
    return {
      interval: Math.min(3600, Math.max(0.2, Number(els.intervalInput.value) || 5)),
      fps: Math.min(60, Math.max(5, Number(els.fpsInput.value) || 30))
    };
  }
  const speed = Number(preset);
  return { interval: speed / 30, fps: 30 };
}

function drawCover(ctx, video, dx, dy, dw, dh) {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw || !vh) return;
  const scale = Math.max(dw / vw, dh / vh);
  const sw = dw / scale, sh = dh / scale;
  const sx = (vw - sw) / 2, sy = (vh - sh) / 2;
  ctx.drawImage(video, sx, sy, sw, sh, dx, dy, dw, dh);
}

function drawWebcamOverlay(ctx, W, H) {
  const o = settings.overlay;
  const x = o.x * W, y = o.y * H, w = o.w * W, h = o.h * H;
  const r = Math.min(14, w * 0.08);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.clip();
  drawCover(ctx, webcamVideo, x, y, w, h);
  ctx.restore();
  ctx.beginPath();
  ctx.roundRect(x + 1, y + 1, w - 2, h - 2, r);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.stroke();
}

function applyBlurRegions(ctx, W, H) {
  const regions = settings.blurRegions;
  if (!regions.length) return;
  for (const r of regions) {
    const x = Math.round(r.x * W);
    const y = Math.round(r.y * H);
    const w = Math.max(1, Math.round(r.w * W));
    const h = Math.max(1, Math.round(r.h * H));
    if (blurScratch.width !== w || blurScratch.height !== h) {
      blurScratch.width = w;
      blurScratch.height = h;
    }
    blurCtx.filter = 'none';
    blurCtx.drawImage(ctx.canvas, x, y, w, h, 0, 0, w, h);
    ctx.save();
    ctx.filter = `blur(${BLUR_PX}px)`;
    ctx.drawImage(blurScratch, 0, 0, w, h, x, y, w, h);
    ctx.restore();
  }
}

function clockStrings() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const dateStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  let h = d.getHours();
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  const timeStr = `${h}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${ampm}`;
  return { dateStr, timeStr };
}

function stampLines() {
  const content = els.stampContent.value;
  const elapsed = fmtHMS(elapsedMs());
  if (content === 'clock' || content === 'both') {
    const { dateStr, timeStr } = clockStrings();
    if (content === 'clock') return [dateStr, timeStr];
    return [`${dateStr}  ${timeStr}`, elapsed];
  }
  return [elapsed];
}

function drawTimeStamp(ctx, W, H) {
  const sizes = { small: 0.032, medium: 0.05, large: 0.075 };
  const f = Math.max(12, Math.round(H * (sizes[els.stampSize.value] || 0.05)));
  const lines = stampLines();
  ctx.save();
  ctx.font = `600 ${f}px ${CANVAS_FONT}`;
  const padX = f * 0.45, padY = f * 0.28, gap = f * 0.3;
  let textW = 0;
  for (const line of lines) textW = Math.max(textW, ctx.measureText(line).width);
  const bw = textW + padX * 2;
  const bh = lines.length * f + (lines.length - 1) * gap + padY * 2;
  const margin = Math.round(H * 0.02);
  const pos = els.stampPos.value;
  const x = pos.includes('right') ? W - margin - bw : margin;
  const y = pos.includes('bottom') ? H - margin - bh : margin;
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath();
  ctx.roundRect(x, y, bw, bh, f * 0.25);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'top';
  lines.forEach((line, i) => {
    ctx.fillText(line, x + padX, y + padY + i * (f + gap));
  });
  ctx.restore();
}

function drawSpeedMarker(ctx, W, H) {
  if (!speedMarker || Date.now() > speedMarker.until) {
    if (speedMarker && Date.now() > speedMarker.until) speedMarker = null;
    return;
  }
  const f = Math.max(14, Math.round(H * 0.045));
  ctx.save();
  ctx.font = `600 ${f}px ${CANVAS_FONT}`;
  const padX = f * 0.6, padY = f * 0.4;
  const bw = ctx.measureText(speedMarker.text).width + padX * 2;
  const bh = f + padY * 2;
  const x = (W - bw) / 2;
  const y = Math.round(H * 0.06);
  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.roundRect(x, y, bw, bh, bh / 2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'middle';
  ctx.fillText(speedMarker.text, x + padX, y + bh / 2 + f * 0.05);
  ctx.restore();
}

function composeFrame(ctx, W, H) {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  const mode = settings.mode;
  if (mode === 'webcam') {
    drawCover(ctx, webcamVideo, 0, 0, W, H);
  } else {
    // cover, so a source of another shape mid-recording fills the frame
    if (screenVideo.videoWidth) drawCover(ctx, screenVideo, 0, 0, W, H);
    if (settings.blurRegions.length) applyBlurRegions(ctx, W, H);
    if (mode === 'screen-overlay' && webcamVideo.videoWidth) {
      drawWebcamOverlay(ctx, W, H);
    }
  }
  if (recState === 'recording' || recState === 'paused') {
    drawTimeStamp(ctx, W, H);
    drawSpeedMarker(ctx, W, H);
  }
}

function computeCanvasSize() {
  const cap = Number(getRadio('res')) || 1920;
  const src = settings.mode === 'webcam' ? webcamVideo : screenVideo;
  let w = src.videoWidth || 1280;
  let h = src.videoHeight || 720;
  const scale = Math.min(1, cap / Math.max(w, h));
  w = Math.round(w * scale); h = Math.round(h * scale);
  w -= w % 2; h -= h % 2;
  return { w, h };
}

function stopStream(stream) {
  if (stream) stream.getTracks().forEach((t) => t.stop());
}

async function getScreenStream(sourceId) {
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      mandatory: {
        chromeMediaSource: 'desktop',
        chromeMediaSourceId: sourceId,
        maxWidth: 3840,
        maxHeight: 2160,
        maxFrameRate: 10
      }
    }
  });
}

async function getWebcamStream(deviceId) {
  const video = { width: { ideal: 1280 }, height: { ideal: 720 } };
  if (deviceId) video.deviceId = { exact: deviceId };
  return navigator.mediaDevices.getUserMedia({ audio: false, video });
}

// macOS only lets apps capture the screen after the user turns on Screen
// Recording for them in System Settings, and the app has to be reopened
// before the change takes effect.
function showScreenPermissionHelp() {
  const wrap = document.createElement('div');
  const text = document.createElement('p');
  text.textContent =
    'LapseCam needs Screen Recording permission. Turn it on for LapseCam in ' +
    'System Settings › Privacy & Security › Screen & System Audio Recording, ' +
    'then quit and reopen LapseCam. If it’s already on and you still see ' +
    'this, remove LapseCam from that list with the – button and try again.';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn';
  btn.textContent = 'Open System Settings';
  btn.addEventListener('click', () => window.lapse.openScreenPermissionSettings());
  wrap.append(text, btn);
  els.previewMsg.replaceChildren(wrap);
  els.previewMsg.hidden = false;
  setStatus('Screen Recording permission needed', true);
}

// macOS reports "denied" until the user has granted access, including before
// it has ever asked. Listing sources makes macOS show its prompt (first time)
// and adds LapseCam to the Screen Recording list in System Settings.
async function screenPermissionBlocked() {
  if (!IS_MAC) return false;
  const status = await window.lapse.screenPermission();
  if (status === 'granted') return false;
  await window.lapse.listSources().catch(() => {});
  return true;
}

function videoTrack(stream) {
  return stream ? stream.getVideoTracks()[0] : null;
}

function trackLive(stream) {
  const t = videoTrack(stream);
  return !!t && t.readyState === 'live';
}

function streamsHealthy() {
  const mode = settings.mode;
  const ok = (stream) => trackLive(stream) && !videoTrack(stream).muted;
  if (mode !== 'webcam' && !ok(screenStream)) return false;
  if (mode !== 'screen' && !ok(webcamStream)) return false;
  return true;
}

const muteTimers = {};
// a track that ends, or stays muted (display asleep, camera taken), gets restarted
function watchStream(stream, kind) {
  const track = videoTrack(stream);
  if (!track) return;
  const current = () => (kind === 'screen' ? screenStream : webcamStream) === stream;
  track.addEventListener('ended', () => { if (current()) scheduleRecovery(); });
  track.addEventListener('mute', () => {
    clearTimeout(muteTimers[kind]);
    muteTimers[kind] = setTimeout(() => {
      if (current() && track.muted) scheduleRecovery();
    }, 2000);
  });
  track.addEventListener('unmute', () => clearTimeout(muteTimers[kind]));
}

// new stream first, old one stopped after, so a swap mid-recording has no gap
async function acquireScreen(id, force) {
  if (!force && screenSourceId === id && trackLive(screenStream)) return;
  const stream = await getScreenStream(id);
  const old = screenStream;
  screenStream = stream;
  screenSourceId = id;
  watchStream(stream, 'screen');
  screenVideo.srcObject = stream;
  await screenVideo.play().catch(() => {});
  if (old !== stream) stopStream(old);
}

async function acquireCamera(deviceId, force) {
  if (!force && cameraDeviceId === deviceId && trackLive(webcamStream)) return;
  const stream = await getWebcamStream(deviceId);
  const old = webcamStream;
  webcamStream = stream;
  cameraDeviceId = deviceId;
  watchStream(stream, 'camera');
  webcamVideo.srcObject = stream;
  await webcamVideo.play().catch(() => {});
  if (old !== stream) stopStream(old);
}

function releaseScreen() {
  stopStream(screenStream);
  screenStream = null;
  screenSourceId = null;
  screenVideo.srcObject = null;
}

function releaseCamera() {
  stopStream(webcamStream);
  webcamStream = null;
  cameraDeviceId = null;
  webcamVideo.srcObject = null;
}

async function resolveSourceId() {
  let id = els.sourceSelect.value || settings.sourceId;
  if (id) return id;
  const sources = await window.lapse.listSources();
  const primary = sources.find((s) => s.isScreen) || sources[0];
  if (!primary) throw new Error('No screens found to capture.');
  return primary.id;
}

async function doEnsureStreams({ force = false } = {}) {
  const mode = settings.mode;
  const needScreen = mode !== 'webcam';
  const needWebcam = mode !== 'screen';
  const live = isActive();
  const shown = mode === 'webcam' ? webcamVideo : screenVideo;

  if (!live && !shown.videoWidth) {
    els.previewMsg.hidden = false;
    els.previewMsg.textContent = 'Starting preview…';
  }

  swapDepth++;
  try {
    if (needScreen) {
      if (await screenPermissionBlocked()) {
        showScreenPermissionHelp();
        throw new Error('Screen Recording permission needed');
      }
      await acquireScreen(await resolveSourceId(), force);
    } else {
      releaseScreen();
    }

    if (needWebcam) {
      if (IS_MAC && !(await window.lapse.requestCameraPermission())) {
        throw new Error(
          'Camera access is off. Turn it on for LapseCam in System Settings › Privacy & Security › Camera.'
        );
      }
      const wasLive = trackLive(webcamStream);
      await acquireCamera(els.webcamSelect.value || settings.webcamDeviceId, force);
      if (!wasLive) await populateWebcams();
    } else {
      releaseCamera();
    }

    els.previewMsg.hidden = true;
    if (!live) setStatus('Ready');
  } catch (err) {
    if (needScreen && !trackLive(screenStream) && (await screenPermissionBlocked())) {
      showScreenPermissionHelp();
      throw err;
    }
    if (!live) els.previewMsg.textContent = `Couldn’t start capture. ${cleanError(err)}`;
    setStatus(cleanError(err), true);
    throw err;
  } finally {
    swapDepth--;
  }
}

// one stream change at a time; wake, refresh and scene clicks can overlap
let streamQueue = Promise.resolve();
function ensureStreams(opts) {
  const run = streamQueue.then(() => doEnsureStreams(opts));
  streamQueue = run.catch(() => {});
  return run;
}

const RETRY_MS = [500, 1500, 3000, 6000];

function scheduleRecovery(delay) {
  if (away.asleep || recState === 'encoding') return;
  clearTimeout(recoveryTimer);
  const wait = delay != null ? delay : RETRY_MS[Math.min(recoveryAttempt, RETRY_MS.length - 1)];
  recoveryTimer = setTimeout(runRecovery, wait);
}

async function runRecovery() {
  recoveryTimer = null;
  if (away.asleep) return;
  try {
    await ensureStreams({ force: true });
    recoveryAttempt = 0;
    maybeAutoResume();
  } catch {
    // after the last try, Refresh or the next wake starts over
    recoveryAttempt++;
    if (recoveryAttempt < RETRY_MS.length) scheduleRecovery();
    else recoveryAttempt = 0;
  }
}

function maybeAutoResume() {
  if (!autoPaused || recState !== 'paused' || away.asleep || away.locked) return;
  resumeRecording({ auto: true });
}

function cleanSourceName(name) {
  const n = name.replace(/\s+/g, ' ').trim();
  return n.length > 42 ? n.slice(0, 40) + '…' : n;
}

async function populateSources() {
  const sources = await window.lapse.listSources();
  const prev = els.sourceSelect.value || settings.sourceId;
  els.sourceSelect.innerHTML = '';
  const screens = sources.filter((s) => s.isScreen);
  const windows = sources.filter((s) => !s.isScreen);
  const addGroup = (label, items, nameFor) => {
    if (!items.length) return;
    const g = document.createElement('optgroup');
    g.label = label;
    items.forEach((s, i) => {
      const o = document.createElement('option');
      o.value = s.id;
      o.textContent = nameFor(s, i);
      g.appendChild(o);
    });
    els.sourceSelect.appendChild(g);
  };
  addGroup('Screens', screens, (s, i) =>
    screens.length === 1 ? 'Entire Screen' : `Screen ${i + 1}`
  );
  addGroup('Windows', windows, (s) => cleanSourceName(s.name));
  if (prev && [...els.sourceSelect.options].some((o) => o.value === prev)) {
    els.sourceSelect.value = prev;
  }
}

async function populateWebcams() {
  const devices = await navigator.mediaDevices.enumerateDevices();
  const cams = devices.filter((d) => d.kind === 'videoinput');
  const prev = els.webcamSelect.value || settings.webcamDeviceId;
  els.webcamSelect.innerHTML = '';
  cams.forEach((c, i) => {
    const o = document.createElement('option');
    o.value = c.deviceId;
    const label = (c.label || '').replace(/\s*\([0-9a-fA-F]{4}:[0-9a-fA-F]{4}\)\s*$/, '').trim();
    o.textContent = label || `Camera ${i + 1}`;
    els.webcamSelect.appendChild(o);
  });
  if (prev && cams.some((c) => c.deviceId === prev)) els.webcamSelect.value = prev;
}

let dragState = null;

function isFullScreenRegion(r) {
  return r.x === 0 && r.y === 0 && r.w === 1 && r.h === 1;
}

function cornerTolerance() {
  const r = els.previewCanvas.getBoundingClientRect();
  return { x: HANDLE_PX / (r.width || 1), y: HANDLE_PX / (r.height || 1) };
}

// corners first so a handle wins over "move" at the edges
function hitRect(p, r) {
  const t = cornerTolerance();
  const corners = {
    nw: [r.x, r.y], ne: [r.x + r.w, r.y],
    sw: [r.x, r.y + r.h], se: [r.x + r.w, r.y + r.h]
  };
  for (const [corner, [cx, cy]] of Object.entries(corners)) {
    if (Math.abs(p.x - cx) <= t.x && Math.abs(p.y - cy) <= t.y) return { type: 'resize', corner };
  }
  if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) return { type: 'move' };
  return null;
}

function hitTestBlurRegions(p) {
  const regions = settings.blurRegions;
  for (let i = regions.length - 1; i >= 0; i--) {
    if (isFullScreenRegion(regions[i])) continue;
    const hit = hitRect(p, regions[i]);
    if (hit) return { index: i, ...hit };
  }
  return null;
}

function hitTestWebcam(p) {
  if (settings.mode !== 'screen-overlay') return null;
  return hitRect(p, settings.overlay);
}

function cursorFor(hit) {
  if (!hit) return 'default';
  if (hit.type === 'move') return dragState ? 'grabbing' : 'grab';
  return hit.corner === 'nw' || hit.corner === 'se' ? 'nwse-resize' : 'nesw-resize';
}

// the corner opposite the one being dragged stays put
function resizeFree(orig, corner, dx, dy, min) {
  const west = corner.includes('w'), north = corner.includes('n');
  const ax = west ? orig.x + orig.w : orig.x;
  const ay = north ? orig.y + orig.h : orig.y;
  const px = clamp((west ? orig.x : orig.x + orig.w) + dx, 0, 1);
  const py = clamp((north ? orig.y : orig.y + orig.h) + dy, 0, 1);
  const w = Math.max(west ? ax - px : px - ax, min);
  const h = Math.max(north ? ay - py : py - ay, min);
  const x = west ? Math.max(0, ax - w) : Math.min(ax, 1 - w);
  const y = north ? Math.max(0, ay - h) : Math.min(ay, 1 - h);
  return { x, y, w: Math.min(w, west ? ax : 1 - ax), h: Math.min(h, north ? ay : 1 - ay) };
}

// k is height/width in frame units, so the camera keeps its shape
function resizeLocked(orig, corner, dx, dy, k, minW) {
  const west = corner.includes('w'), north = corner.includes('n');
  const ax = west ? orig.x + orig.w : orig.x;
  const ay = north ? orig.y + orig.h : orig.y;
  const px = (west ? orig.x : orig.x + orig.w) + dx;
  const py = (north ? orig.y : orig.y + orig.h) + dy;
  const wantW = Math.max(west ? ax - px : px - ax, (north ? ay - py : py - ay) / k, minW);
  const maxW = Math.min(west ? ax : 1 - ax, (north ? ay : 1 - ay) / k);
  const w = Math.min(wantW, maxW);
  const h = w * k;
  return { x: west ? ax - w : ax, y: north ? ay - h : ay, w, h };
}

function cameraAspectK() {
  const c = els.previewCanvas;
  const canvasAR = c.width / c.height;
  const camAR = webcamVideo.videoWidth ? webcamVideo.videoWidth / webcamVideo.videoHeight : 16 / 9;
  return canvasAR / camAR;
}

function margins() {
  const c = els.previewCanvas;
  return { x: SNAP_MARGIN, y: SNAP_MARGIN * (c.width / c.height) };
}

function snapToEdges(o) {
  const m = margins();
  const zx = SNAP_ZONE, zy = SNAP_ZONE * (m.y / m.x);
  if (Math.abs(o.x - m.x) < zx) o.x = m.x;
  else if (Math.abs(1 - o.x - o.w - m.x) < zx) o.x = 1 - o.w - m.x;
  if (Math.abs(o.y - m.y) < zy) o.y = m.y;
  else if (Math.abs(1 - o.y - o.h - m.y) < zy) o.y = 1 - o.h - m.y;
}

function overlayCorner() {
  const o = settings.overlay, m = margins(), e = 0.002;
  const left = Math.abs(o.x - m.x) < e, right = Math.abs(1 - o.x - o.w - m.x) < e;
  const top = Math.abs(o.y - m.y) < e, bottom = Math.abs(1 - o.y - o.h - m.y) < e;
  if (top && left) return 'tl';
  if (top && right) return 'tr';
  if (bottom && left) return 'bl';
  if (bottom && right) return 'br';
  return null;
}

function placeOverlay(corner) {
  const o = settings.overlay, m = margins();
  o.x = corner.includes('l') ? m.x : 1 - o.w - m.x;
  o.y = corner.includes('t') ? m.y : 1 - o.h - m.y;
  o.x = clamp(o.x, 0, 1 - o.w);
  o.y = clamp(o.y, 0, 1 - o.h);
}

// keeps the camera box its true shape and inside the frame when the frame
// or the camera changes shape
function normalizeOverlay(corner = overlayCorner()) {
  const o = settings.overlay;
  const k = cameraAspectK();
  o.w = clamp(o.w || 0.24, 0.08, 1);
  if (o.w * k > 1) o.w = 1 / k;
  o.h = o.w * k;
  o.x = clamp(o.x, 0, 1 - o.w);
  o.y = clamp(o.y, 0, 1 - o.h);
  if (corner) placeOverlay(corner);
  updateCornerPicker();
}

function updateCornerPicker() {
  if (!els.cornerPicker) return;
  const at = overlayCorner();
  els.cornerPicker.querySelectorAll('[data-corner]').forEach((b) =>
    b.setAttribute('aria-pressed', String(b.dataset.corner === at))
  );
}

function drawHandles(ctx, r, W, H, color, outline) {
  const box = els.previewCanvas.getBoundingClientRect();
  const k = box.width ? W / box.width : 1;
  const x = r.x * W, y = r.y * H, w = r.w * W, h = r.h * H;
  ctx.save();
  if (outline) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5 * k;
    ctx.strokeRect(x, y, w, h);
  }
  for (const [cx, cy] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 4.5 * k, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.lineWidth = 2 * k;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  ctx.restore();
}

function drawBlurPreviewOverlays(ctx, W, H) {
  settings.blurRegions.forEach((r, i) => {
    if (isFullScreenRegion(r)) return;
    const x = r.x * W, y = r.y * H, w = r.w * W, h = r.h * H;
    const selected = i === selectedBlurIndex;
    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = selected ? 'rgba(255, 180, 50, 0.95)' : 'rgba(255, 180, 50, 0.7)';
    ctx.lineWidth = selected ? 2.5 : 1.5;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    ctx.setLineDash([]);
    ctx.restore();
    if (selected) drawHandles(ctx, r, W, H, 'rgba(255, 180, 50, 0.95)', false);
  });
}

function isFullScreenBlur() {
  const r = settings.blurRegions;
  return r.length === 1 && isFullScreenRegion(r[0]);
}

function clearCameraHintTimer() {
  if (cameraHintTimer) {
    clearTimeout(cameraHintTimer);
    cameraHintTimer = null;
  }
}

function dismissCameraHint() {
  cameraHintDismissedSession = true;
  clearCameraHintTimer();
  els.previewHint.hidden = true;
  els.previewHintClose.hidden = true;
}

function showCameraHintTimed() {
  if (cameraHintDismissedSession) return;
  clearCameraHintTimer();
  els.previewHintText.textContent =
    'Drag the camera to move it. Drag any corner to resize.';
  els.previewHintClose.hidden = false;
  els.previewHint.hidden = false;
  cameraHintTimer = setTimeout(dismissCameraHint, CAMERA_HINT_MS);
}

function updateBlurUI() {
  const show = settings.mode !== 'webcam';
  const fullScreen = isFullScreenBlur();
  if (fullScreen) blurModeActive = false;

  els.blurDock.hidden = !show;
  els.blurDrawBtn.disabled = fullScreen;
  els.blurDrawBtn.classList.toggle('outline-active', blurModeActive);
  els.blurFullScreenBtn.classList.toggle('outline-active', fullScreen);
  const hasSelection = selectedBlurIndex >= 0;
  els.blurRemoveSelectedBtn.disabled = !hasSelection;
  els.blurRemoveSelectedBtn.classList.toggle('primary', hasSelection);
  updatePreviewHint();
}

function updatePreviewHint() {
  if (recState === 'recording' || recState === 'paused' || recState === 'encoding') {
    clearCameraHintTimer();
    els.previewHint.hidden = true;
    return;
  }
  if (blurModeActive && settings.mode !== 'webcam') {
    clearCameraHintTimer();
    els.previewHintText.textContent = 'Click and drag on the preview to draw a blur area.';
    els.previewHintClose.hidden = true;
    els.previewHint.hidden = false;
    return;
  }
  if (settings.mode === 'screen-overlay' && !cameraHintDismissedSession) {
    showCameraHintTimed();
    return;
  }
  clearCameraHintTimer();
  els.previewHint.hidden = true;
  els.previewHintClose.hidden = true;
}

function deleteSelectedBlur() {
  if (selectedBlurIndex < 0) return;
  settings.blurRegions.splice(selectedBlurIndex, 1);
  selectedBlurIndex = -1;
  updateBlurUI();
  saveSettingsDebounced();
}

function blurEntireScreen() {
  if (isFullScreenBlur()) {
    settings.blurRegions = [];
    selectedBlurIndex = -1;
  } else {
    settings.blurRegions = [{ x: 0, y: 0, w: 1, h: 1 }];
    selectedBlurIndex = 0;
  }
  blurModeActive = false;
  updateBlurUI();
  saveSettingsDebounced();
}

// sizes the canvas element to fit the stage; the stage changes height when
// banners come and go
function fitPreview() {
  const area = els.previewCanvas.parentElement.parentElement;
  const availW = Math.max(0, area.clientWidth - 20);
  const availH = Math.max(0, area.clientHeight - 20);
  const ar = els.previewCanvas.width / els.previewCanvas.height;
  let w = availW, h = w / ar;
  if (h > availH) { h = availH; w = h * ar; }
  els.previewCanvas.style.width = `${Math.floor(w)}px`;
  els.previewCanvas.style.height = `${Math.floor(h)}px`;
}

function previewLoop() {
  const mode = settings.mode;
  const src = mode === 'webcam' ? webcamVideo : screenVideo;
  // while recording the preview shows the saved frame's shape exactly
  const aspect = isActive()
    ? captureCanvas.width / captureCanvas.height
    : (src.videoWidth ? src.videoWidth / src.videoHeight : 0);
  if (aspect && src.videoWidth) {
    const targetW = 1280;
    const targetH = Math.round(targetW / aspect);
    // corner is read against the old frame shape, before the canvas changes
    const cornerBefore = overlayCorner();
    if (els.previewCanvas.width !== targetW || els.previewCanvas.height !== targetH) {
      els.previewCanvas.width = targetW;
      els.previewCanvas.height = targetH;
      fitPreview();
    }
    const key = `${targetW}x${targetH}:${webcamVideo.videoWidth}x${webcamVideo.videoHeight}`;
    if (mode === 'screen-overlay' && webcamVideo.videoWidth && key !== overlayKey && !dragState) {
      overlayKey = key;
      normalizeOverlay(cornerBefore);
    }

    composeFrame(previewCtx, els.previewCanvas.width, els.previewCanvas.height);

    const W = els.previewCanvas.width, H = els.previewCanvas.height;
    if (mode !== 'webcam') drawBlurPreviewOverlays(previewCtx, W, H);

    if (dragState && dragState.kind === 'blur-create') {
      const x1 = Math.min(dragState.startX, dragState.curX) * W;
      const y1 = Math.min(dragState.startY, dragState.curY) * H;
      const rw = Math.abs(dragState.curX - dragState.startX) * W;
      const rh = Math.abs(dragState.curY - dragState.startY) * H;
      previewCtx.save();
      previewCtx.setLineDash([6, 4]);
      previewCtx.strokeStyle = 'rgba(255, 180, 50, 0.9)';
      previewCtx.lineWidth = 2;
      previewCtx.strokeRect(x1 + 0.5, y1 + 0.5, rw - 1, rh - 1);
      previewCtx.restore();
    }

    if (mode === 'screen-overlay' && webcamVideo.videoWidth) {
      const engaged = (dragState && dragState.kind === 'webcam') || (hover && hover.kind === 'webcam');
      // handles stay visible before recording so people find them; during
      // recording only on hover
      if (engaged || !isActive()) {
        drawHandles(previewCtx, settings.overlay, W, H, accentColor, engaged);
      }
    }
  }
  requestAnimationFrame(previewLoop);
}

function canvasPos(evt) {
  const r = els.previewCanvas.getBoundingClientRect();
  return {
    x: (evt.clientX - r.left) / r.width,
    y: (evt.clientY - r.top) / r.height
  };
}

els.previewCanvas.addEventListener('pointerdown', (evt) => {
  const mode = settings.mode;
  const p = canvasPos(evt);

  const webcamHit = hitTestWebcam(p);
  if (webcamHit) {
    dragState = {
      kind: 'webcam',
      type: webcamHit.type,
      corner: webcamHit.corner,
      startX: p.x, startY: p.y,
      orig: { ...settings.overlay }
    };
    els.previewCanvas.setPointerCapture(evt.pointerId);
    els.previewCanvas.style.cursor = cursorFor(webcamHit);
    return;
  }

  if (mode !== 'webcam') {
    const blurHit = hitTestBlurRegions(p);
    if (blurHit) {
      selectedBlurIndex = blurHit.index;
      updateBlurUI();
      const r = settings.blurRegions[blurHit.index];
      dragState = {
        kind: 'blur',
        type: blurHit.type,
        corner: blurHit.corner,
        index: blurHit.index,
        startX: p.x, startY: p.y,
        orig: { ...r }
      };
      els.previewCanvas.setPointerCapture(evt.pointerId);
      return;
    }
    if (blurModeActive) {
      selectedBlurIndex = -1;
      updateBlurUI();
      dragState = { kind: 'blur-create', startX: p.x, startY: p.y, curX: p.x, curY: p.y };
      els.previewCanvas.setPointerCapture(evt.pointerId);
      return;
    }
    selectedBlurIndex = -1;
    updateBlurUI();
  }
});

els.previewCanvas.addEventListener('pointermove', (evt) => {
  const mode = settings.mode;
  const p = canvasPos(evt);

  if (!dragState) {
    let cursor = 'default';
    hover = null;
    const webcamHit = hitTestWebcam(p);
    if (webcamHit) {
      hover = { kind: 'webcam' };
      cursor = cursorFor(webcamHit);
    } else if (mode !== 'webcam') {
      const blurHit = hitTestBlurRegions(p);
      if (blurHit) {
        hover = { kind: 'blur', index: blurHit.index };
        cursor = cursorFor(blurHit);
      } else if (blurModeActive) {
        cursor = 'crosshair';
      }
    }
    els.previewCanvas.style.cursor = cursor;
    return;
  }

  const dx = p.x - dragState.startX;
  const dy = p.y - dragState.startY;

  if (dragState.kind === 'blur-create') {
    dragState.curX = p.x;
    dragState.curY = p.y;
    const x1 = Math.min(dragState.startX, p.x);
    const y1 = Math.min(dragState.startY, p.y);
    const w = Math.abs(p.x - dragState.startX);
    const h = Math.abs(p.y - dragState.startY);
    if (w >= MIN_BLUR && h >= MIN_BLUR) {
      const temp = { x: x1, y: y1, w, h };
      if (!dragState.preview) {
        dragState.preview = true;
        settings.blurRegions.push(temp);
        selectedBlurIndex = settings.blurRegions.length - 1;
      } else {
        Object.assign(settings.blurRegions[selectedBlurIndex], temp);
      }
      updateBlurUI();
    }
    return;
  }

  if (dragState.kind === 'blur') {
    const r = settings.blurRegions[dragState.index];
    const orig = dragState.orig;
    if (dragState.type === 'move') {
      r.x = clamp(orig.x + dx, 0, 1 - r.w);
      r.y = clamp(orig.y + dy, 0, 1 - r.h);
    } else {
      Object.assign(r, resizeFree(orig, dragState.corner, dx, dy, MIN_BLUR));
    }
    return;
  }

  if (dragState.kind === 'webcam') {
    const o = settings.overlay;
    const orig = dragState.orig;
    if (dragState.type === 'move') {
      o.x = clamp(orig.x + dx, 0, 1 - o.w);
      o.y = clamp(orig.y + dy, 0, 1 - o.h);
      snapToEdges(o);
    } else {
      Object.assign(o, resizeLocked(orig, dragState.corner, dx, dy, cameraAspectK(), 0.08));
    }
    updateCornerPicker();
  }
});

els.previewCanvas.addEventListener('pointerleave', () => {
  if (!dragState) hover = null;
});

els.previewCanvas.addEventListener('pointerup', () => {
  if (!dragState) return;
  if (dragState.kind === 'webcam') hover = { kind: 'webcam' };
  if (dragState.kind === 'blur-create') {
    if (!dragState.preview) {
      selectedBlurIndex = -1;
    } else {
      const r = settings.blurRegions[selectedBlurIndex];
      if (r.w < MIN_BLUR || r.h < MIN_BLUR) {
        settings.blurRegions.splice(selectedBlurIndex, 1);
        selectedBlurIndex = -1;
      } else {
        blurModeActive = false;
        dismissCameraHint();
      }
    }
    updateBlurUI();
  }
  dragState = null;
  saveSettingsDebounced();
});

// false while a stream is being swapped or is down, so no black frames get saved
function sourcesReady() {
  if (swapDepth > 0) return false;
  const mode = settings.mode;
  if (mode === 'webcam') return trackLive(webcamStream) && webcamVideo.videoWidth > 0;
  return trackLive(screenStream) && screenVideo.videoWidth > 0;
}

async function captureFrame() {
  if (!sourcesReady()) {
    if (!skipping && swapDepth === 0) {
      skipping = true;
      setStatus('Waiting for the picture to come back. No photos are taken until it does.', false, true);
    }
    return;
  }
  if (skipping) {
    skipping = false;
    setRecordingStatus();
  }
  try {
    const idx = frameIndex++;
    composeFrame(captureCtx, captureCanvas.width, captureCanvas.height);
    const blob = await new Promise((res) =>
      captureCanvas.toBlob(res, 'image/jpeg', settings.jpegQuality || 0.9)
    );
    if (!blob) throw new Error('Photo capture failed');
    await window.lapse.writeFrame(sessionDir, idx, await blob.arrayBuffer());
    els.framesStat.textContent = String(frameIndex);
    els.videoLenStat.textContent = `${(frameIndex / activeTimings.fps).toFixed(1)}s`;
    window.lapse.updateSessionMeta({ frames: frameIndex, activeMs: elapsedMs(), lastFrameAt: Date.now() });
  } catch (err) {
    setStatus(`Couldn’t save photo. ${cleanError(err)}`, true);
  }
}

function startClock() {
  clockTimer = setInterval(() => {
    const ms = elapsedMs();
    els.elapsedStat.textContent = fmtHMS(ms);
    window.lapse.updateOverlay({ elapsed: fmtHMS(ms), state: recState });
    if (recState === 'recording' && autoStopLimitMs() > 0) setRecordingStatus();
  }, 500);
}

function autoStopLimitMs() {
  const h = Number(els.autoStopHours.value) || 0;
  return h > 0 ? h * 3600 * 1000 : 0;
}

function clearAutoStop() {
  if (autoStopTimer) {
    clearTimeout(autoStopTimer);
    autoStopTimer = null;
  }
}

function scheduleAutoStop() {
  clearAutoStop();
  const limit = autoStopLimitMs();
  if (!limit || recState !== 'recording') return;
  const remaining = limit - elapsedMs();
  if (remaining <= 0) {
    onAutoStopFired();
    return;
  }
  autoStopTimer = setTimeout(onAutoStopFired, remaining);
}

async function onAutoStopFired() {
  autoStopTimer = null;
  if (recState === 'recording' || recState === 'paused') {
    setStatus('Auto-stop reached. Saving video…');
    await stopRecording();
  }
}

function trimNum(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

async function startRecording() {
  try {
    await ensureStreams();
  } catch {
    return;
  }
  const { w, h } = computeCanvasSize();
  captureCanvas.width = w;
  captureCanvas.height = h;

  activeTimings = effectiveTimings();
  recordStartMs = Date.now();
  pausedAccumMs = 0;
  autoPaused = false;
  skipping = false;
  sessionDir = await window.lapse.startSession({
    startMs: recordStartMs,
    outputFps: activeTimings.fps,
    format: getRadio('format')
  });
  frameIndex = 0;
  recState = 'recording';

  const intervalMs = Math.max(200, activeTimings.interval * 1000);
  captureFrame();
  captureTimer = setInterval(captureFrame, intervalMs);
  startClock();
  scheduleAutoStop();
  window.lapse.blockSleep();

  if (els.floatingTimer.checked) window.lapse.showOverlay();
  hideResult();
  updateControls();
  setRecordingStatus();
}

function setRecordingStatus() {
  let msg = `Recording (1 photo every ${trimNum(activeTimings.interval)} seconds)`;
  const limit = autoStopLimitMs();
  if (limit > 0) {
    const rem = limit - elapsedMs();
    if (rem > 0) msg += ` · Auto-stopping in ${fmtHMS(rem)}`;
  }
  setStatus(msg, false, true);
}

function pauseRecording({ auto = false } = {}) {
  if (recState !== 'recording') return;
  recState = 'paused';
  autoPaused = auto;
  clearInterval(captureTimer); captureTimer = null;
  clearAutoStop();
  pauseStartMs = Date.now();
  window.lapse.allowSleep();
  window.lapse.updateOverlay({ elapsed: fmtHMS(elapsedMs()), state: recState });
  window.lapse.updateSessionMeta({ activeMs: elapsedMs() });
  updateControls();
  setStatus(auto ? 'Paused while your computer was away. Recording continues when you’re back.' : 'Paused');
}

function resumeRecording() {
  if (recState !== 'paused') return;
  autoPaused = false;
  pausedAccumMs += Date.now() - pauseStartMs;
  recState = 'recording';
  const intervalMs = Math.max(200, activeTimings.interval * 1000);
  captureTimer = setInterval(captureFrame, intervalMs);
  scheduleAutoStop();
  window.lapse.blockSleep();
  updateControls();
  setRecordingStatus();
}

// stops capture and the clock; the session folder is left alone
function endCapture() {
  clearAutoStop();
  clearInterval(captureTimer); captureTimer = null;
  clearInterval(clockTimer); clockTimer = null;
  if (recState === 'paused') pausedAccumMs += Date.now() - pauseStartMs;
  autoPaused = false;
  skipping = false;
  speedMarker = null;
  window.lapse.hideOverlay();
  window.lapse.allowSleep();
}

async function runEncode({ sessionDir: dir, outputFps, format, naming }) {
  els.encodeArea.hidden = false;
  els.encodeFill.style.width = '0%';
  els.encodeLabel.textContent = 'Making video… 0%';
  setStatus('Making your video…');
  try {
    const outputPath = await window.lapse.encodeSession({
      sessionDir: dir,
      outputFps,
      format,
      naming,
      outputFolder: els.folderInput.value,
      keepFrames: els.keepFrames.checked
    });
    showResult(outputPath);
    setStatus('Video saved');
    return true;
  } catch (err) {
    setStatus(cleanError(err), true);
    return false;
  } finally {
    els.encodeArea.hidden = true;
  }
}

async function stopRecording() {
  if (!isActive()) return;
  endCapture();
  recState = 'encoding';
  updateControls();

  const frameCount = frameIndex;
  const dir = sessionDir;
  const naming = {
    prefix: els.fileNamePrefix.value,
    timeStyle: els.fileNameTime.value,
    startMs: recordStartMs,
    endMs: Date.now(),
    activeMs: elapsedMs()
  };

  const ok = await runEncode({ sessionDir: dir, outputFps: activeTimings.fps, format: getRadio('format'), naming });
  if (!ok) {
    if (frameCount < 2) {
      await window.lapse.discardSession(dir);
    } else {
      // keep the photos; the next launch offers to try again
      await window.lapse.releaseSession();
      setStatus('Couldn’t make the video. Your photos are kept, and LapseCam will offer to try again next time it opens.', true);
    }
  }
  sessionDir = null;
  recState = 'idle';
  recordStartMs = 0;
  updateControls();
  if (quitAfterEncode) window.lapse.quitNow();
}

async function discardRecording() {
  if (!isActive()) return;
  endCapture();
  await window.lapse.discardSession(sessionDir);
  sessionDir = null;
  recState = 'idle';
  recordStartMs = 0;
  updateControls();
  setStatus('Recording discarded');
}

function updateControls() {
  const btn = els.recordBtn;
  document.body.classList.toggle('recording', recState === 'recording' || recState === 'paused');
  setStateDot();
  updatePreviewHint();

  switch (recState) {
    case 'idle':
      els.recordBtnLabel.textContent = 'Start Recording';
      btn.disabled = false;
      els.stopBtn.disabled = true;
      break;
    case 'recording':
      els.recordBtnLabel.textContent = 'Pause Recording';
      btn.disabled = false;
      els.stopBtn.disabled = false;
      break;
    case 'paused':
      els.recordBtnLabel.textContent = 'Resume Recording';
      btn.disabled = false;
      els.stopBtn.disabled = false;
      break;
    case 'encoding':
      els.recordBtnLabel.textContent = 'Making video…';
      btn.disabled = true;
      els.stopBtn.disabled = true;
      break;
  }

  // Keep the File menu in step with the buttons.
  els.menuStart.disabled = recState !== 'idle';
  els.menuStop.disabled = !(recState === 'recording' || recState === 'paused');
  els.menuPause.disabled = !(recState === 'recording' || recState === 'paused');
  els.menuPause.textContent = recState === 'paused' ? 'Resume Recording' : 'Pause Recording';
  window.lapse.setMenuState({ recState });
}

els.recordBtn.addEventListener('click', () => {
  if (recState === 'idle') startRecording();
  else if (recState === 'recording') pauseRecording();
  else if (recState === 'paused') resumeRecording();
});
els.stopBtn.addEventListener('click', () => {
  if (recState === 'recording' || recState === 'paused') stopRecording();
});

window.lapse.onEncodeProgress((pct) => {
  els.encodeFill.style.width = `${pct}%`;
  els.encodeLabel.textContent = `Making video… ${pct}%`;
});

let saveTimer = null;
function saveSettingsDebounced() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    window.lapse.saveSettings({
      theme: els.themeSelect.value,
      mode: settings.mode,
      sourceId: els.sourceSelect.value,
      webcamDeviceId: els.webcamSelect.value,
      speedPreset: els.speedSelect.value,
      intervalSeconds: Number(els.intervalInput.value) || 5,
      outputFps: Number(els.fpsInput.value) || 30,
      format: getRadio('format'),
      maxDimension: Number(getRadio('res')) || 1920,
      overlay: settings.overlay,
      blurRegions: settings.blurRegions,
      outputFolder: els.folderInput.value,
      keepFrames: els.keepFrames.checked,
      fileNamePrefix: els.fileNamePrefix.value,
      fileNameTime: els.fileNameTime.value,
      hideFromRecording: els.hideFromRecording.checked,
      showFloatingTimer: els.floatingTimer.checked,
      stampSize: els.stampSize.value,
      stampPosition: els.stampPos.value,
      stampContent: els.stampContent.value,
      autoStopHours: Number(els.autoStopHours.value) || 0,
      checkForUpdates: els.checkForUpdates.checked,
      dismissedVersion: settings.dismissedVersion || ''
    });
  }, 350);
}

function updateSpeedSummary() {
  const { interval, fps } = effectiveTimings();
  const speedup = interval * fps;
  const perHour = 3600 / speedup;
  els.speedSummary.textContent =
    `1 hour of studying becomes ` +
    `${perHour < 60 ? perHour.toFixed(0) + ' seconds' : (perHour / 60).toFixed(1) + ' minutes'} of video.`;
}

function applyTheme() {
  const t = settings.theme;
  document.body.dataset.theme = t === 'light' || t === 'dark' ? t : 'purple';
  accentColor = getComputedStyle(document.body).getPropertyValue('--accent').trim() || accentColor;
}

function updateFileNameExample() {
  const now = Date.now();
  const name = window.lapse.fileNameExample({
    prefix: els.fileNamePrefix.value,
    timeStyle: els.fileNameTime.value,
    startMs: now,
    endMs: now,
    activeMs: 102 * 60000
  }, getRadio('format'));
  els.fileNameExample.textContent = name;
}

function applyModeToUI() {
  const mode = settings.mode;
  document.querySelectorAll('.select-item').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === mode);
    b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
  });
  els.sourceLabel.style.display = mode === 'webcam' ? 'none' : '';
  els.webcamLabel.style.display = mode === 'screen' ? 'none' : '';
  els.cameraPosField.hidden = mode !== 'screen-overlay';
  updateBlurUI();
}

els.modeGroup.addEventListener('click', (evt) => {
  const btn = evt.target.closest('.select-item');
  if (!btn || btn.dataset.mode === settings.mode) return;
  settings.mode = btn.dataset.mode;
  applyModeToUI();
  saveSettingsDebounced();
  ensureStreams().catch(() => {});
});

els.sourceSelect.addEventListener('change', () => {
  saveSettingsDebounced();
  ensureStreams().catch(() => {});
});
els.webcamSelect.addEventListener('change', () => {
  saveSettingsDebounced();
  ensureStreams().catch(() => {});
});
// also restarts the picture; after sleep the old stream can be dead
els.refreshSources.addEventListener('click', async () => {
  try {
    await populateSources();
  } catch (err) {
    setStatus(cleanError(err), true);
  }
  recoveryAttempt = 0;
  ensureStreams({ force: true }).catch(() => {});
});

els.cornerPicker.addEventListener('click', (evt) => {
  const btn = evt.target.closest('[data-corner]');
  if (!btn) return;
  placeOverlay(btn.dataset.corner);
  updateCornerPicker();
  dismissCameraHint();
  saveSettingsDebounced();
});

// focus lands on the cancel choice so Enter never discards anything
function choiceDialog({ title, message, actions, cancel }) {
  if (dialogResolver) closeDialog(dialogCancelValue);
  els.dialogTitle.textContent = title;
  els.dialogMsg.textContent = message;
  const buttons = actions.map((a) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn' + (a.kind ? ` ${a.kind}` : '');
    b.textContent = a.label;
    b.addEventListener('click', () => closeDialog(a.value));
    return b;
  });
  els.dialogActions.replaceChildren(...buttons);
  dialogCancelValue = cancel;
  els.dialogModal.hidden = false;
  const focusIdx = Math.max(0, actions.findIndex((a) => a.value === cancel));
  buttons[focusIdx].focus();
  return new Promise((resolve) => { dialogResolver = resolve; });
}

function closeDialog(result) {
  if (!dialogResolver) return;
  els.dialogModal.hidden = true;
  const resolve = dialogResolver;
  dialogResolver = null;
  resolve(result);
}

els.dialogModal.addEventListener('click', (evt) => {
  if (evt.target === els.dialogModal) closeDialog(dialogCancelValue);
});

function applySpeedChange(timings) {
  activeTimings.interval = timings.interval; // fps stays fixed for the session
  if (recState === 'recording') {
    clearInterval(captureTimer);
    captureTimer = setInterval(captureFrame, Math.max(200, activeTimings.interval * 1000));
    scheduleAutoStop();
  }
  const factor = Math.round(activeTimings.interval * activeTimings.fps);
  speedMarker = { until: Date.now() + 2500, text: `${factor}×` };
  if (recState === 'recording') setRecordingStatus();
}

els.speedSelect.addEventListener('change', async () => {
  if (recState === 'recording' || recState === 'paused') {
    const timings = effectiveTimings();
    const factor = Math.round(timings.interval * activeTimings.fps);
    const ok = await choiceDialog({
      title: 'Change speed?',
      message: `Switch to about ${factor}× for the rest of this recording? ` +
        'Photos already taken keep their speed.',
      actions: [
        { label: 'Cancel', value: false },
        { label: 'Change Speed', value: true, kind: 'primary' }
      ],
      cancel: false
    });
    if (!ok) {
      els.speedSelect.value = lastSpeedValue;
      updateSpeedSummary();
      return;
    }
    applySpeedChange(timings);
    lastSpeedValue = els.speedSelect.value;
    updateSpeedSummary();
    saveSettingsDebounced();
    return;
  }
  lastSpeedValue = els.speedSelect.value;
  updateSpeedSummary();
  saveSettingsDebounced();
});
for (const el of [els.intervalInput, els.fpsInput]) {
  el.addEventListener('input', () => { updateSpeedSummary(); saveSettingsDebounced(); });
}
document.querySelectorAll('input[name="format"], input[name="res"]').forEach((el) =>
  el.addEventListener('change', saveSettingsDebounced)
);
els.keepFrames.addEventListener('change', saveSettingsDebounced);
els.hideFromRecording.addEventListener('change', saveSettingsDebounced);
els.fileNamePrefix.addEventListener('input', () => { updateFileNameExample(); saveSettingsDebounced(); });
els.fileNameTime.addEventListener('change', () => { updateFileNameExample(); saveSettingsDebounced(); });
document.querySelectorAll('input[name="format"]').forEach((el) =>
  el.addEventListener('change', updateFileNameExample)
);
for (const el of [els.floatingTimer, els.stampSize, els.stampPos, els.stampContent, els.autoStopHours, els.checkForUpdates]) {
  el.addEventListener('change', saveSettingsDebounced);
}
els.autoStopHours.addEventListener('input', saveSettingsDebounced);

els.blurDrawBtn.addEventListener('click', () => {
  if (isFullScreenBlur()) return;
  blurModeActive = !blurModeActive;
  if (blurModeActive) dismissCameraHint();
  if (!blurModeActive) selectedBlurIndex = -1;
  updateBlurUI();
});
els.previewHintClose.addEventListener('click', dismissCameraHint);
els.blurFullScreenBtn.addEventListener('click', () => {
  blurEntireScreen();
});
els.blurRemoveSelectedBtn.addEventListener('click', () => {
  deleteSelectedBlur();
});
els.openFolderSettings.addEventListener('click', () =>
  window.lapse.openPath(els.folderInput.value)
);

els.settingsBtn.addEventListener('click', () => { els.settingsModal.hidden = false; });
els.settingsX.addEventListener('click', () => { els.settingsModal.hidden = true; });
els.settingsModal.addEventListener('click', (evt) => {
  if (evt.target === els.settingsModal) els.settingsModal.hidden = true;
});
document.addEventListener('keydown', (evt) => {
  if (evt.key === 'Escape') {
    if (dialogResolver) { closeDialog(dialogCancelValue); return; }
    if (!els.resultRenameForm.hidden) { closeRename(); return; }
    if (!els.aboutModal.hidden) { els.aboutModal.hidden = true; return; }
    if (menuOpen) { closeAllMenus(); return; }
    els.settingsModal.hidden = true;
    if (blurModeActive) {
      blurModeActive = false;
      updateBlurUI();
    }
  }
  if ((evt.key === 'Delete' || evt.key === 'Backspace') && selectedBlurIndex >= 0 && els.dialogModal.hidden) {
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    evt.preventDefault();
    deleteSelectedBlur();
  }
});
els.themeSelect.addEventListener('change', () => {
  settings.theme = els.themeSelect.value;
  applyTheme();
  saveSettingsDebounced();
});

els.browseFolder.addEventListener('click', async () => {
  const folder = await window.lapse.chooseFolder();
  if (folder) {
    els.folderInput.value = folder;
    saveSettingsDebounced();
  }
});
els.openFolder.addEventListener('click', () => window.lapse.openPath(els.folderInput.value));
let resultPath = null;

function baseAndExt(p) {
  const name = p.split(/[\\/]/).pop();
  const dot = name.lastIndexOf('.');
  return dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
}

function showResult(p) {
  resultPath = p;
  const [base, ext] = baseAndExt(p);
  els.resultName.textContent = base + ext;
  els.resultName.title = p;
  els.resultExt.textContent = ext;
  closeRename();
  els.resultBar.hidden = false;
  fitPreview();
}

function hideResult() {
  closeRename();
  els.resultBar.hidden = true;
  fitPreview();
}

function openRename() {
  if (!resultPath) return;
  els.resultRenameInput.value = baseAndExt(resultPath)[0];
  els.resultBar.classList.add('renaming');
  els.resultRenameForm.hidden = false;
  els.resultRenameInput.focus();
  els.resultRenameInput.select();
}

function closeRename() {
  els.resultBar.classList.remove('renaming');
  els.resultRenameForm.hidden = true;
}

els.resultRename.addEventListener('click', openRename);
els.resultRenameCancel.addEventListener('click', closeRename);
els.resultRenameForm.addEventListener('submit', async (evt) => {
  evt.preventDefault();
  try {
    const p = await window.lapse.renameOutput(els.resultRenameInput.value);
    showResult(p);
    setStatus('Video renamed');
  } catch (err) {
    setStatus(cleanError(err), true);
    els.resultRenameInput.focus();
  }
});
els.resultShow.textContent = IS_MAC ? 'Show in Finder' : 'Show in Explorer';
els.resultShow.addEventListener('click', () => {
  if (resultPath) window.lapse.showItemInFolder(resultPath);
});
els.resultDismiss.addEventListener('click', hideResult);

const menuRoots = [...document.querySelectorAll('.menu-root')];
let menuOpen = false;

function onDocDownMenu(evt) {
  if (!evt.target.closest('.menu-root')) closeAllMenus();
}

function closeAllMenus() {
  menuRoots.forEach((root) => {
    root.querySelector('.menu').hidden = true;
    root.querySelector('.menu-trigger').setAttribute('aria-expanded', 'false');
  });
  menuOpen = false;
  document.removeEventListener('mousedown', onDocDownMenu, true);
}

function openMenu(root) {
  menuRoots.forEach((r) => {
    const open = r === root;
    r.querySelector('.menu').hidden = !open;
    r.querySelector('.menu-trigger').setAttribute('aria-expanded', String(open));
  });
  menuOpen = true;
  document.addEventListener('mousedown', onDocDownMenu, true);
}

menuRoots.forEach((root) => {
  const trigger = root.querySelector('.menu-trigger');
  const menu = root.querySelector('.menu');
  trigger.addEventListener('click', (evt) => {
    evt.stopPropagation();
    if (menu.hidden) openMenu(root);
    else closeAllMenus();
  });
  // Once a menu is open, hovering a sibling switches to it (native menu-bar feel).
  trigger.addEventListener('mouseenter', () => {
    if (menuOpen && menu.hidden) openMenu(root);
  });
  menu.addEventListener('click', (evt) => {
    const item = evt.target.closest('.menu-item');
    if (!item || item.disabled) return;
    closeAllMenus();
    handleMenuAction(item.dataset.action);
  });
});

async function runManualUpdateCheck() {
  setStatus('Checking for updates…');
  const res = await window.lapse.checkForUpdatesNow();
  if (!res || res.status === 'error') {
    setStatus('Couldn’t check for updates', true);
  } else if (res.status === 'update') {
    showUpdateBanner(res);
    setStatus(`LapseCam ${res.version} is available`);
  } else {
    setStatus(`You’re on the latest version (${res.version})`);
  }
}

function handleMenuAction(action) {
  switch (action) {
    case 'start': if (recState === 'idle') startRecording(); break;
    case 'pause':
      if (recState === 'recording') pauseRecording();
      else if (recState === 'paused') resumeRecording();
      break;
    case 'stop': if (recState === 'recording' || recState === 'paused') stopRecording(); break;
    case 'recordings': window.lapse.openPath(els.folderInput.value); break;
    case 'settings': els.settingsModal.hidden = false; break;
    case 'exit': window.close(); break;
    case 'website': window.lapse.openExternal(LINKS.website); break;
    case 'github': window.lapse.openExternal(LINKS.github); break;
    case 'update': runManualUpdateCheck(); break;
    case 'about': els.aboutModal.hidden = false; break;
  }
}

// The macOS menu bar sends the same actions as the in-window menu.
window.lapse.onMenuAction(handleMenuAction);

els.aboutX.addEventListener('click', () => { els.aboutModal.hidden = true; });
els.aboutModal.addEventListener('click', (evt) => {
  if (evt.target === els.aboutModal) { els.aboutModal.hidden = true; return; }
  const link = evt.target.closest('.link-btn');
  if (link && LINKS[link.dataset.action]) window.lapse.openExternal(LINKS[link.dataset.action]);
});

function showUpdateBanner(info) {
  pendingUpdate = info;
  els.updateBannerText.textContent = `LapseCam ${info.version} is available.`;
  els.updateBanner.hidden = false;
}

window.lapse.onUpdateAvailable((info) => showUpdateBanner(info));

els.updateDownload.addEventListener('click', () => {
  if (pendingUpdate) window.lapse.openExternal(pendingUpdate.url);
});
els.updateDismiss.addEventListener('click', () => {
  if (pendingUpdate) {
    settings.dismissedVersion = pendingUpdate.version;
    window.lapse.saveSettings({ dismissedVersion: pendingUpdate.version });
  }
  els.updateBanner.hidden = true;
});

window.lapse.onPowerSleep(({ reason } = {}) => {
  if (reason === 'suspend') away.asleep = true;
  else away.locked = true;
  clearTimeout(recoveryTimer);
  recoveryTimer = null;
  if (recState === 'recording') pauseRecording({ auto: true });
});

window.lapse.onPowerWake(({ reason, locked } = {}) => {
  away.asleep = false;
  away.locked = reason === 'unlock' ? false : !!locked;
  // still on the lock screen: wait for unlock so it isn't recorded
  if (away.locked) return;
  recoveryAttempt = 0;
  scheduleRecovery(800);
});

window.lapse.onDisplayChanged(async ({ kind } = {}) => {
  if (kind === 'metrics') {
    if (!streamsHealthy()) scheduleRecovery(500);
    return;
  }
  try { await populateSources(); } catch { /* list refresh is best effort */ }
  recoveryAttempt = 0;
  scheduleRecovery(500);
});

// catches anything the events above miss (display sleep, camera unplugged)
setInterval(() => {
  if (!settings || recoveryTimer || swapDepth || away.asleep || away.locked) return;
  if (recState === 'encoding') return;
  if (!streamsHealthy()) scheduleRecovery(0);
}, 4000);

window.addEventListener('focus', () => {
  if (settings && !recoveryTimer && !away.asleep && !streamsHealthy()) scheduleRecovery(0);
});

window.lapse.onCloseRequested(async () => {
  if (recState === 'encoding') {
    quitAfterEncode = true;
    setStatus('Finishing your video. LapseCam will close when it’s done.');
    return;
  }
  if (!isActive()) { window.lapse.quitNow(); return; }
  if (dialogResolver) return;
  const choice = await choiceDialog({
    title: 'Save your recording?',
    message: `You’ve recorded ${fmtLength(elapsedMs())}. Save it as a video before LapseCam closes, or discard it.`,
    actions: [
      { label: 'Discard', value: 'discard', kind: 'danger' },
      { label: 'Keep Recording', value: 'cancel' },
      { label: 'Save and Quit', value: 'save', kind: 'primary' }
    ],
    cancel: 'cancel'
  });
  if (choice === 'save') {
    quitAfterEncode = true;
    await stopRecording();
  } else if (choice === 'discard') {
    await discardRecording();
    window.lapse.quitNow();
  }
});

async function offerRecovery() {
  let found = [];
  try { found = await window.lapse.scanUnfinished(); } catch { return; }
  for (const s of found) {
    if (recState !== 'idle') return;
    const active = s.activeMs || Math.max(0, s.endMs - s.startMs);
    const choice = await choiceDialog({
      title: 'Unfinished recording',
      message: `LapseCam closed before your recording from ${fmtWhen(s.startMs)} ` +
        `(${fmtLength(active)}, ${s.frames} photos) was saved. Make the video now?`,
      actions: [
        { label: 'Delete Photos', value: 'delete', kind: 'danger' },
        { label: 'Not Now', value: 'later' },
        { label: 'Make Video', value: 'save', kind: 'primary' }
      ],
      cancel: 'later'
    });
    if (choice === 'delete') {
      await window.lapse.discardSession(s.dir);
    } else if (choice === 'save') {
      recState = 'encoding';
      updateControls();
      await runEncode({
        sessionDir: s.dir,
        outputFps: s.outputFps,
        format: s.format || getRadio('format'),
        naming: {
          prefix: els.fileNamePrefix.value,
          timeStyle: els.fileNameTime.value,
          startMs: s.startMs,
          endMs: s.endMs,
          activeMs: active
        }
      });
      recState = 'idle';
      updateControls();
      if (quitAfterEncode) { window.lapse.quitNow(); return; }
    }
  }
}

new ResizeObserver(fitPreview).observe(els.previewCanvas.parentElement.parentElement);

(async function init() {
  settings = await window.lapse.getSettings();
  if (!Array.isArray(settings.blurRegions)) settings.blurRegions = [];

  els.themeSelect.value = ['purple', 'dark', 'light'].includes(settings.theme)
    ? settings.theme : 'purple';
  els.speedSelect.value = ['30', '60', '150', '300', '600', 'custom'].includes(String(settings.speedPreset))
    ? String(settings.speedPreset) : '150';
  lastSpeedValue = els.speedSelect.value;
  els.intervalInput.value = settings.intervalSeconds;
  els.fpsInput.value = settings.outputFps;
  setRadio('format', settings.format);
  setRadio('res', String(settings.maxDimension));
  els.keepFrames.checked = settings.keepFrames;
  els.fileNamePrefix.value = settings.fileNamePrefix || 'Study Session';
  els.fileNameTime.value = ['start', 'end', 'length'].includes(settings.fileNameTime)
    ? settings.fileNameTime : 'start';
  els.hideFromRecording.checked = settings.hideFromRecording !== false;
  updateFileNameExample();
  els.folderInput.value = settings.outputFolder;
  els.floatingTimer.checked = !!settings.showFloatingTimer;
  els.stampSize.value = ['small', 'medium', 'large'].includes(settings.stampSize)
    ? settings.stampSize : 'medium';
  els.stampPos.value = ['topleft', 'topright', 'bottomleft', 'bottomright'].includes(settings.stampPosition)
    ? settings.stampPosition : 'topleft';
  els.stampContent.value = ['elapsed', 'clock', 'both'].includes(settings.stampContent)
    ? settings.stampContent : 'elapsed';
  els.autoStopHours.value = settings.autoStopHours || 0;
  els.checkForUpdates.checked = settings.checkForUpdates !== false;

  applyTheme();
  applyModeToUI();
  updateBlurUI();
  updateSpeedSummary();
  updateControls();
  setStatus('Ready');

  try {
    const v = await window.lapse.getAppVersion();
    els.topbarVersion.textContent = `v${v}`;
    els.aboutVersion.textContent = `v${v}`;
  } catch { /* version is cosmetic */ }

  // On macOS this fails until Screen Recording is allowed; keep going so
  // ensureStreams() can show the permission help instead of hanging here.
  try {
    await populateSources();
    if (settings.sourceId) els.sourceSelect.value = settings.sourceId;
  } catch (err) {
    console.error('Could not list capture sources:', err);
  }

  previewLoop();
  ensureStreams().catch(() => {});
  offerRecovery();
})();
