import sharp, { type OverlayOptions } from 'sharp';
import ffmpegPath from 'ffmpeg-static';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const normalizeImage = (bytes: Buffer) => sharp(bytes, { limitInputPixels: 60_000_000, animated: false }).rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 86 }).toBuffer();
const escapeMarkup = (value: string) => value.replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[char]!));

async function label(value: string, size: number, color: string, width: number): Promise<Buffer> {
  return sharp({ text: {
    text: `<span foreground="${color}">${escapeMarkup(value)}</span>`,
    font: `Anton ${size}`, fontfile: resolve('server/assets/Anton-Regular.ttf'), rgba: true, width,
  } }).png().toBuffer();
}

export async function mosaic(images: Buffer[], poster = false): Promise<Buffer> {
  if (!images.length) throw new Error('Se necesita al menos una fotografía.');
  const width = 1080, height = poster ? 1920 : 1350;
  const columns = poster ? 2 : images.length === 1 ? 1 : 2;
  const count = Math.min(images.length, poster ? 8 : 6);
  const rows = Math.ceil(count / columns);
  const margin = 36, gap = 14, top = 210, bottom = height - 130;
  const cellWidth = Math.floor((width - margin * 2 - gap * (columns - 1)) / columns);
  const cellHeight = Math.floor((bottom - top - gap * (rows - 1)) / rows);
  const overlays: OverlayOptions[] = [];
  for (let index = 0; index < count; index++) {
    overlays.push({ input: await sharp(images[index]).resize(cellWidth, cellHeight, { fit: 'cover', position: 'attention' }).jpeg({ quality: 88 }).toBuffer(), left: margin + (index % columns) * (cellWidth + gap), top: top + Math.floor(index / columns) * (cellHeight + gap) });
  }
  overlays.push({ input: await label(poster ? 'NUESTRO LADO B.' : 'IT’S MY LIFE.', 62, '#e9c54b', 1008), left: margin, top: 44 });
  overlays.push({ input: await label('AMOR, CARRETERA & ROCK N’ ROLL', 22, '#ece9e1', 1008), left: margin, top: 143 });
  overlays.push({ input: await label('MUCHO RUIDO. MUCHA VIDA.', 31, '#ff493c', 1008), left: margin, top: height - 80 });
  return sharp({ create: { width, height, channels: 3, background: '#0a0909' } }).composite(overlays).jpeg({ quality: 90 }).toBuffer();
}

export async function movie(images: Buffer[]): Promise<{ bytes: Buffer; duration: number }> {
  if (images.length < 2) throw new Error('Se necesitan dos fotos para crear una película.');
  if (!ffmpegPath) throw new Error('El generador de video no está disponible en este servidor.');
  const executable = ffmpegPath;
  const directory = await mkdtemp(join(tmpdir(), 'life-movie-'));
  const selected = images.slice(0, 10), duration = selected.length * 2.5;
  try {
    const playlist: string[] = [];
    for (let index = 0; index < selected.length; index++) {
      const frame = await sharp(selected[index]).resize(720, 1280, { fit: 'contain', background: '#0a0909' }).jpeg({ quality: 90 }).toBuffer();
      await writeFile(join(directory, `${index}.jpg`), frame);
      playlist.push(`file '${index}.jpg'`, 'duration 2.5');
    }
    playlist.push(`file '${selected.length - 1}.jpg'`);
    await writeFile(join(directory, 'frames.txt'), playlist.join('\n'));
    const output = join(directory, 'recuerdos.mp4');
    await new Promise<void>((resolvePromise, reject) => {
      const child = spawn(executable, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', join(directory, 'frames.txt'), '-t', String(duration), '-vf', 'fps=24,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-b:v', '800k', '-maxrate', '1000k', '-bufsize', '2000k', '-movflags', '+faststart', '-an', output], { stdio: ['ignore', 'ignore', 'pipe'], timeout: 180_000 });
      // Never log photos, file names, credentials, or raw subprocess output.
      child.stderr.resume();
      child.on('error', () => reject(new Error('No se pudo iniciar el generador de video.')));
      child.on('exit', code => code === 0 ? resolvePromise() : reject(new Error('No se pudo completar la película.')));
    });
    const bytes = await readFile(output);
    if (bytes.byteLength > 4_000_000) throw new Error('La película supera el tamaño disponible para la descarga.');
    return { bytes, duration };
  } finally { await rm(directory, { recursive: true, force: true }); }
}
