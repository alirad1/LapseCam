'use strict';

// Shared by the encoder, the rename IPC and the settings preview (via preload).

const DEFAULT_PREFIX = 'Study Session';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// windows rejects these, plus names ending in a dot or space
function cleanName(raw, maxLen = 120, { whole = true } = {}) {
  let s = String(raw == null ? '' : raw)
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length > maxLen) s = s.slice(0, maxLen).trim();
  s = s.replace(/[. ]+$/, '');
  // reserved device names on windows (CON, NUL, COM1...)
  if (whole && /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(s)) s = `${s} video`;
  return s;
}

function cleanPrefix(raw) {
  return cleanName(raw, 60, { whole: false }) || DEFAULT_PREFIX;
}

function datePart(d) {
  return `${MONTHS[d.getMonth()]} ${d.getDate()} '${String(d.getFullYear()).slice(-2)}`;
}

function timePart(d) {
  let h = d.getHours();
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}.${String(d.getMinutes()).padStart(2, '0')} ${ampm}`;
}

function lengthPart(ms) {
  ms = Math.max(0, ms || 0);
  const secs = Math.round(ms / 1000);
  if (secs < 60) return `${Math.max(1, secs)}s`;
  const totalMin = Math.round(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

// "Study Session Dec 6 '26 at 2.33 PM" (no extension)
function buildBaseName({ prefix, timeStyle, startMs, endMs, activeMs } = {}) {
  const p = cleanPrefix(prefix);
  const start = new Date(startMs || Date.now());
  if (timeStyle === 'length') {
    return `${p} ${datePart(start)} (${lengthPart(activeMs)})`;
  }
  const at = timeStyle === 'end' ? new Date(endMs || Date.now()) : start;
  return `${p} ${datePart(at)} at ${timePart(at)}`;
}

function buildFileName(opts, ext) {
  return `${buildBaseName(opts)}.${ext}`;
}

module.exports = {
  DEFAULT_PREFIX, cleanName, cleanPrefix, buildBaseName, buildFileName, lengthPart, datePart, timePart
};
