'use strict';

// electron-builder afterPack hook that signs the macOS app.
//
// LapseCam has no Apple Developer ID yet, so `mac.identity` is null and
// electron-builder skips signing. Packaging changes the bundle anyway, which
// breaks Electron's original signature; an app with a broken signature shows
// "LapseCam is damaged" once downloaded, with no way to open it.
//
// So this signs with a self-signed "LapseCam Self-Signed" certificate from the
// login keychain. The point of a fixed certificate (rather than an ad-hoc
// signature) is that macOS keys privacy permissions (Screen Recording, Camera)
// on the app's designated requirement. Ad-hoc, that's a hash of the exact
// build, so every update looks like a new app and users have to allow Screen
// Recording again. With the certificate it's "identifier + certificate", which
// stays the same from one release to the next.
//
// Every release must be signed with the same certificate, so keep it backed up
// (see "Mac signing certificate" in README). If it's missing, this falls back
// to ad-hoc signing with a warning; that build works but won't keep users'
// permissions across updates.
//
// Override the identity with LAPSECAM_MAC_IDENTITY. Once there's a Developer
// ID, set `mac.identity` in package.json and drop this hook.

const path = require('path');
const { execFileSync } = require('child_process');

const DEFAULT_IDENTITY = 'LapseCam Self-Signed';

function hasIdentity(name) {
  try {
    const out = execFileSync('security', ['find-identity', '-p', 'codesigning'], {
      encoding: 'utf8'
    });
    return out.includes(`"${name}"`);
  } catch {
    return false;
  }
}

exports.default = async function macSign(context) {
  if (context.electronPlatformName !== 'darwin') return;

  const appName = `${context.packager.appInfo.productFilename}.app`;
  const appPath = path.join(context.appOutDir, appName);
  const wanted = process.env.LAPSECAM_MAC_IDENTITY || DEFAULT_IDENTITY;

  let identity = wanted;
  if (!hasIdentity(wanted)) {
    console.warn(
      `  ⚠ signing identity "${wanted}" not found in the keychain; falling back to ad-hoc.\n` +
      '    This build will NOT keep users\' Screen Recording permission across updates.'
    );
    identity = '-';
  }

  console.log(`  • signing        ${appName} with ${identity === '-' ? 'ad-hoc signature' : `"${identity}"`}`);
  execFileSync('codesign', ['--force', '--deep', '--sign', identity, appPath], { stdio: 'inherit' });
  execFileSync('codesign', ['--verify', '--deep', '--strict', appPath], { stdio: 'inherit' });
};
