// Matches the download buttons to the visitor's computer.
//
// The HTML already defaults to Windows (filled Windows button, plain Mac
// button), so without JavaScript, or on phones and Linux, nothing changes.
// On a Mac this makes the Mac download the filled one and moves it first.
//
//   data-os-item="mac|windows"     moved to the front of its [data-os-reorder]
//                                  parent and marked .is-detected for that OS
//   data-os-primary="mac|windows"  gets .btn--primary only for that OS
//   data-os-note="mac|windows"     shown only for that OS (others hidden)

function detectOS(ua, platform, maxTouchPoints, uaDataPlatform) {
  const u = String(ua || '').toLowerCase();
  const p = String(uaDataPlatform || platform || '').toLowerCase();
  if (/iphone|ipad|ipod|android/.test(u)) return 'other';
  if (p.startsWith('mac') || u.includes('macintosh')) {
    // iPadOS Safari reports itself as a Mac; Macs don't have touch screens.
    return maxTouchPoints > 1 ? 'other' : 'mac';
  }
  if (p.startsWith('win') || u.includes('windows')) return 'windows';
  return 'other';
}

function applyOS(os) {
  if (os !== 'mac' && os !== 'windows') return;
  document.documentElement.dataset.os = os;

  document.querySelectorAll('[data-os-primary]').forEach((el) => {
    const mine = el.dataset.osPrimary === os;
    el.classList.toggle('btn--primary', mine);
    el.classList.toggle('btn--secondary', !mine);
  });

  document.querySelectorAll('[data-os-note]').forEach((el) => {
    el.hidden = el.dataset.osNote !== os;
  });

  document.querySelectorAll('[data-os-reorder]').forEach((parent) => {
    const match = parent.querySelector(`:scope > [data-os-item="${os}"]`);
    if (match) parent.prepend(match);
  });

  document.querySelectorAll('[data-os-item]').forEach((el) => {
    el.classList.toggle('is-detected', el.dataset.osItem === os);
  });
}

applyOS(detectOS(
  navigator.userAgent,
  navigator.platform,
  navigator.maxTouchPoints,
  navigator.userAgentData && navigator.userAgentData.platform
));
