import ffmpegPath from 'ffmpeg-static';
import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { uploadConfiguration } from './config';
import { byteRange, HttpError, internalSignature } from './security';
import { getJSON, setBytes, setJSON, store } from './storage';
import { albumKey, requireUploadSession, type ManualAlbum, type ManualPhoto } from './manualUploads';
import { maxRangeBytes, partKey, previewKey } from './videoStream';

/**
 * Phone videos are often 4K at 10+ Mbps: one plays fine, but a layout with
 * seven of them playing at once (polaroids, posters…) chokes the connection.
 * Each video gets a light copy for that: 480p, silent, about 1 Mbps.
 * The original stays for the video's own page, with its sound.
 */
const previewSeconds = 90;
/** A queued preview that never arrived can be asked for again after this. */
const retryAfter = 20 * 60_000;

const findVideo = (album: ManualAlbum, id: string) => album.photos.find(item => item.id === id && item.kind === 'video');

/** Asks the background function to build the preview. Never throws: a missing preview only costs speed. */
export async function queuePreview(id: string): Promise<boolean> {
  const config = uploadConfiguration();
  if (config.missing.length) return false;
  const timestamp = String(Date.now());
  try {
    const response = await fetch(`${config.origin}/api/internal/video-preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-album-time': timestamp, 'x-album-signature': internalSignature(timestamp, config.secret) },
      body: JSON.stringify({ id }),
      signal: AbortSignal.timeout(10_000),
    });
    return response.status === 202;
  } catch {
    return false;
  }
}

/** Whether a video still needs its preview asked for (none yet, and none on its way). */
export const needsPreview = (video: ManualPhoto, now = Date.now()) => video.kind === 'video' && !video.preview
  && (!video.previewQueuedAt || now - Date.parse(video.previewQueuedAt) > retryAfter);

/** Backstage asks for the previews that are missing, e.g. for videos uploaded before they existed. */
export async function requestPreview(request: Request, id: string) {
  await requireUploadSession(request, true);
  const album = await getJSON<ManualAlbum>(albumKey) ?? { photos: [] };
  const video = findVideo(album, id);
  if (!video) throw new HttpError(404, 'Ese video no existe.');
  if (!needsPreview(video)) return { queued: false, ready: Boolean(video.preview) };
  video.previewQueuedAt = new Date().toISOString();
  await setJSON(albumKey, album);
  return { queued: await queuePreview(id), ready: false };
}

/** ffmpeg arguments: short side 480 px at most, 30 fps, no sound, quick start. */
export function previewArguments(input: string, output: string): string[] {
  const scale = "scale='trunc(iw*min(1,480/min(iw,ih))/2)*2':'trunc(ih*min(1,480/min(iw,ih))/2)*2'";
  return ['-hide_banner', '-loglevel', 'error', '-y', '-i', input, '-t', String(previewSeconds), '-an', '-sn', '-dn',
    '-vf', `${scale},fps=30,format=yuv420p`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28',
    '-maxrate', '1200k', '-bufsize', '2400k', '-movflags', '+faststart', output];
}

/** Runs in the background function: joins the parts, shrinks the video and records the preview. */
export async function buildPreview(id: string): Promise<void> {
  if (!/^[a-f0-9]{64}$/.test(id) || !ffmpegPath) return;
  const executable = ffmpegPath;
  const video = findVideo(await getJSON<ManualAlbum>(albumKey) ?? { photos: [] }, id);
  if (!video || video.preview) return;
  // Built before but never recorded (e.g. the album write lost a race): just record it.
  if (await store().getMetadata(previewKey(id))) { await markPreview(id); return; }
  const directory = await mkdtemp(join(tmpdir(), 'life-preview-'));
  try {
    const input = join(directory, 'input'), output = join(directory, 'preview.mp4');
    const file = createWriteStream(input);
    for (let index = 0; index < (video.parts ?? 0); index++) {
      const bytes = await store().get(partKey(id, index), { type: 'arrayBuffer' }) as ArrayBuffer | null;
      if (!bytes) throw new Error('missing video part');
      if (!file.write(new Uint8Array(bytes))) await once(file, 'drain');
    }
    file.end();
    await once(file, 'finish');
    await new Promise<void>((resolve, reject) => {
      const child = spawn(executable, previewArguments(input, output), { stdio: ['ignore', 'ignore', 'pipe'], timeout: 12 * 60_000 });
      // Never log file names or raw subprocess output.
      child.stderr.resume();
      child.on('error', () => reject(new Error('ffmpeg did not start')));
      child.on('exit', code => code === 0 ? resolve() : reject(new Error('ffmpeg failed')));
    });
    await setBytes(previewKey(id), await readFile(output), 'video/mp4');
    await markPreview(id);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

/**
 * Records the preview in the album. Several previews finish around the same
 * time, so the write only lands if the album did not change since it was read;
 * otherwise it reads again and retries.
 */
export async function markPreview(id: string): Promise<void> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const entry = await store().getWithMetadata(albumKey, { type: 'json' });
    const album = (entry?.data ?? { photos: [] }) as ManualAlbum;
    const current = findVideo(album, id);
    if (!current) { await store().delete(previewKey(id)); return; } // Deleted meanwhile.
    if (current.preview) return;
    current.preview = true;
    delete current.previewQueuedAt;
    album.updatedAt = new Date().toISOString();
    const result = await store().setJSON(albumKey, album, entry ? { onlyIfMatch: entry.etag } : { onlyIfNew: true });
    if (result.modified) return;
    await new Promise(resolve => setTimeout(resolve, 150 + Math.random() * 400 * (attempt + 1)));
  }
  throw new Error('could not record the preview');
}

/** Serves a preview in byte ranges, small enough for a function response. */
export async function servePreview(request: Request, id: string): Promise<Response> {
  if (!/^[a-f0-9]{64}$/.test(id)) throw new HttpError(404, 'Ese video no existe.');
  const album = await getJSON<ManualAlbum>(albumKey) ?? { photos: [] };
  const bytes = findVideo(album, id)?.preview && await store().get(previewKey(id), { type: 'arrayBuffer' }) as ArrayBuffer | null;
  if (!bytes) throw new HttpError(404, 'Este video todavía no tiene versión ligera.');
  const headers: Record<string, string> = {
    'Content-Type': 'video/mp4',
    'Cache-Control': 'public, max-age=86400',
    'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': 'bytes',
  };
  if (request.method === 'HEAD') return new Response(null, { headers: { ...headers, 'Content-Length': String(bytes.byteLength) } });
  const asked = byteRange(request.headers.get('range') ?? 'bytes=0-', bytes.byteLength) ?? { start: 0, end: bytes.byteLength - 1 };
  const end = Math.min(asked.end, asked.start + maxRangeBytes - 1);
  return new Response(bytes.slice(asked.start, end + 1), {
    status: 206,
    headers: { ...headers, 'Content-Length': String(end - asked.start + 1), 'Content-Range': `bytes ${asked.start}-${end}/${bytes.byteLength}` },
  });
}
