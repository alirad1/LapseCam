'use strict';

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { buildBaseName } = require('./filename');

function ffmpegPath() {
  const p = require('ffmpeg-static');
  return p.replace('app.asar', 'app.asar.unpacked');
}

function uniqueOutputPath(folder, base, ext) {
  let candidate = path.join(folder, `${base}.${ext}`);
  let n = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(folder, `${base} ${n}.${ext}`);
    n++;
  }
  return candidate;
}

// ffmpeg's image sequence input stops at the first missing number, so a
// failed write or a crash mid-write would cut the video short. renumber.
function compactFrames(sessionDir) {
  const names = fs.readdirSync(sessionDir)
    .filter((n) => /^frame_\d{6}\.jpg$/.test(n))
    .sort();
  let next = 0;
  for (const name of names) {
    const full = path.join(sessionDir, name);
    if (fs.statSync(full).size === 0) { fs.rmSync(full, { force: true }); continue; }
    const want = `frame_${String(next).padStart(6, '0')}.jpg`;
    if (name !== want) fs.renameSync(full, path.join(sessionDir, want));
    next++;
  }
  return next;
}

function buildArgs({ sessionDir, outputFps, format, outputPath }) {
  const input = [
    '-y',
    '-framerate', String(outputFps),
    '-start_number', '0',
    '-i', path.join(sessionDir, 'frame_%06d.jpg')
  ];
  const evenScale = 'scale=trunc(iw/2)*2:trunc(ih/2)*2';

  switch (format) {
    case 'mp4':
      return [
        ...input,
        '-vf', evenScale,
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
        '-threads', '0',
        '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
        '-an', outputPath
      ];
    case 'mov':
      return [
        ...input,
        '-vf', evenScale,
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
        '-threads', '0',
        '-pix_fmt', 'yuv420p',
        '-an', outputPath
      ];
    case 'webm':
      return [
        ...input,
        '-vf', evenScale,
        '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '32',
        '-row-mt', '1', '-deadline', 'good', '-cpu-used', '4',
        '-an', outputPath
      ];
    case 'gif':
      return [
        ...input,
        '-filter_complex',
        "[0:v]scale='min(640,iw)':-2:flags=lanczos,split[a][b];" +
          '[a]palettegen=stats_mode=diff[p];' +
          '[b][p]paletteuse=dither=bayer:bayer_scale=4',
        outputPath
      ];
    default:
      throw new Error(`Unknown format: ${format}`);
  }
}

function encode(opts, onProgress) {
  const { sessionDir, outputFps, format, outputFolder } = opts;
  return new Promise((resolve, reject) => {
    let frameCount = 0;
    try {
      frameCount = compactFrames(sessionDir);
    } catch (err) {
      reject(new Error('Couldn’t read the recorded photos.'));
      return;
    }
    if (frameCount < 2) {
      reject(new Error('Not enough photos yet. Record a little longer.'));
      return;
    }
    fs.mkdirSync(outputFolder, { recursive: true });
    const outputPath = uniqueOutputPath(outputFolder, buildBaseName(opts.naming), format);
    const args = buildArgs({ sessionDir, outputFps, format, outputPath });

    const proc = spawn(ffmpegPath(), args, { windowsHide: true });
    let stderrTail = '';

    proc.stderr.on('data', (chunk) => {
      const text = chunk.toString();
      stderrTail = (stderrTail + text).slice(-4000);
      const m = /frame=\s*(\d+)/.exec(text);
      if (m && onProgress) {
        const pct = Math.min(99, Math.round((parseInt(m[1], 10) / frameCount) * 100));
        onProgress(pct);
      }
    });

    proc.on('error', (err) => {
      console.error('Failed to launch ffmpeg:', err);
      reject(new Error('Could not start the video encoder.'));
    });
    proc.on('close', (code) => {
      if (code === 0 && fs.existsSync(outputPath)) {
        if (onProgress) onProgress(100);
        resolve(outputPath);
      } else {
        console.error(`ffmpeg exited with code ${code}:\n${stderrTail}`);
        reject(new Error(`Video encoding failed (code ${code}).`));
      }
    });
  });
}

module.exports = { encode, uniqueOutputPath };
