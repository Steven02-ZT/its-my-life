#!/usr/bin/env node
/**
 * Prepares the site's song for the "Sonido" button.
 *
 *   node scripts/prepare-song.mjs <audio> [--start 0] [--length 0]
 *
 * Trims the start, converts to a 128 kbps MP3 with a short fade-in and writes
 * public/audio/song.mp3. --length 0 keeps the rest of the track.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ffmpeg from 'ffmpeg-static';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = join(root, 'public/audio/song.mp3');
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? Number(args[index + 1]) : fallback;
};
const input = args.find((arg, index) => !arg.startsWith('--') && !args[index - 1]?.startsWith('--'));
if (!input) {
  console.error('Uso: node scripts/prepare-song.mjs <audio> [--start 0] [--length 0]');
  process.exit(1);
}
const start = option('start', 0);
const length = option('length', 0);

mkdirSync(dirname(output), { recursive: true });
execFileSync(ffmpeg, [
  '-hide_banner', '-loglevel', 'error', '-y',
  '-ss', String(start), ...(length > 0 ? ['-t', String(length)] : []), '-i', input,
  '-vn', '-map_metadata', '-1', '-ac', '2', '-ar', '44100',
  '-af', 'afade=t=in:d=0.4', '-c:a', 'libmp3lame', '-b:a', '128k',
  output,
], { stdio: 'inherit' });
console.log(`public/audio/song.mp3 listo (${(statSync(output).size / 1_048_576).toFixed(1)} MB).`);
