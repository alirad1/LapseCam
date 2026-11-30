# LapseCam

Windows and Mac app I built to turn study sessions into time-lapses. Record your screen,
webcam, or both, hit stop, and you get a sped-up video. No editing step after.

Website: [lapsecam.alirad.dev](https://lapsecam.alirad.dev)

## Download

Get the installer or portable exe (Windows 10/11), or the `.dmg` (Apple Silicon Macs,
macOS 11+), from the [releases page](https://github.com/alirad1/LapseCam/releases).

The Mac app isn't notarized yet, so macOS blocks it the first time you open it. Go to
System Settings › Privacy & Security and click "Open Anyway". LapseCam also needs
Screen Recording permission (it asks on first launch); turn it on, then reopen the app.

Until the SignPath signing is live, the exe is unsigned, so SmartScreen will complain the
first time. Click "More info" then "Run anyway", or build from source below.

To confirm your download is intact, compare its SHA-256 against `SHA256SUMS.txt` on the
release:

```
Get-FileHash .\LapseCam-1.3.0-setup.exe
```

On a Mac: `shasum -a 256 LapseCam-1.3.0-mac-arm64.dmg`.

## How it works

Instead of recording full video and speeding it up later, LapseCam grabs one photo
every few seconds and writes it to disk. When you stop, ffmpeg stitches the frames
into a video at whatever speed you picked. Only one frame sits in memory at a time,
so long sessions stay lightweight.

Features:

- Screen only, webcam only, or screen with a draggable webcam overlay
- Draggable blur regions to hide sensitive on-screen content
- Speed presets from 30x to 600x, or custom interval + fps
- Elapsed time stamped into the video, optional floating timer (excluded from capture)
- Pause/resume without splitting the session
- Auto-stop after a set number of hours
- Exports MP4, WebM, MOV, or GIF
- Check for updates on launch
- Everything stays local

## Run from source

Node 24 worked for me.

```
npm install
npm start
```

## Build

Windows (run on Windows):

```
npm run dist
```

Output lands in `dist/` (installer, portable exe, and `SHA256SUMS.txt`).

macOS (run on an Apple Silicon Mac):

```
npm run dist:mac
```

Output is `dist/LapseCam-<version>-mac-arm64.dmg`. There's no Apple Developer ID yet, so
`scripts/mac-sign.js` signs the app with a self-signed certificate called
"LapseCam Self-Signed" from the login keychain. That's enough for macOS to offer
"Open Anyway" instead of calling the app damaged, and because every release is signed
with the same certificate, users keep their Screen Recording permission across updates.
If the certificate is missing the build falls back to an ad-hoc signature, which works
but resets that permission on every update. Run `node scripts/gen-checksums.js` after
copying the Windows builds into `dist/` to get one `SHA256SUMS.txt` covering every file,
and upload everything to the GitHub release.

Run `npm run icon` to regenerate `build/icon.ico` and the macOS `build/icon.png`. It's a tiny script that draws the
icon pixel by pixel (matching `site/favicon.svg`) so I didn't have to mess with an
image editor.

## Mac signing certificate

Every Mac release has to be signed with the same "LapseCam Self-Signed" certificate, or
users lose their Screen Recording permission when they update. It lives only in the login
keychain of the Mac that builds releases, so back it up: in Keychain Access, find
"LapseCam Self-Signed" under My Certificates, right-click > Export, save the `.p12` with a
strong password somewhere safe (a password manager works), and never commit it. To build
on another Mac, import that `.p12` into its login keychain.

## Code signing

Windows releases are signed through [SignPath Foundation](https://signpath.org)'s free
program for open-source projects. See [CODE_SIGNING_POLICY.md](CODE_SIGNING_POLICY.md).

Signed builds come from the [Windows release workflow](.github/workflows/windows-release.yml),
not from a local machine: pushing a `v*` tag (or running it from the Actions tab) builds
the installer and portable exe on `windows-latest`, submits them to SignPath, and waits for
the request to be approved at app.signpath.io. The signed files and a `SHA256SUMS.txt`
come back as the `LapseCam-<version>-windows-signed` artifact on that run; attach those to
the GitHub release. Until SignPath is set up, the workflow skips signing and only uploads
the unsigned build.

One-time setup, after SignPath Foundation accepts the project:

1. In SignPath, add the predefined **GitHub.com** trusted build system to the project, and
   paste [.signpath/artifact-configuration.xml](.signpath/artifact-configuration.xml) in as
   the project's artifact configuration.
2. Create an API token for a user who can submit to the signing policy.
3. In the GitHub repo settings, add secret `SIGNPATH_API_TOKEN`, and variables
   `SIGNPATH_ORGANIZATION_ID`, `SIGNPATH_PROJECT_SLUG` and `SIGNPATH_SIGNING_POLICY_SLUG`.
4. Turn on two-factor authentication on GitHub and SignPath (required).

The macOS build isn't covered by SignPath; it's self-signed (see Build above). Removing
the Gatekeeper prompt needs an Apple Developer ID and notarization.

## Layout

```
src/main/       electron main process, IPC, ffmpeg
src/renderer/   UI and capture loop
scripts/        gen-icon.js, set-exe-icon.js, gen-checksums.js, mac-sign.js (build)
site/           landing page
```

## License

MIT
