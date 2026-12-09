import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { HttpError } from './security';
import { getJSON, setJSON, setBytes, store } from './storage';
import { albumKey, readableTitle, requireUploadSession, textField, type ManualAlbum, type ManualPhoto } from './manualUploads';
import { partKey, posterKey, videoKeys, videoPrefix } from './videoStream';
import { queuePreview } from './previews';

/**
 * Videos are too big for one function request (about 6 MB), so Backstage sends
 * them in parts: start → part 0..n → poster (optional) → finish.
 */
export const videoPartSize = 4 * 1024 * 1024;
export const maxVideoBytes = 300 * 1024 * 1024;
export const videoTypes = ['video/mp4', 'video/webm', 'video/quicktime'] as const;
const maxPosterBytes = 3 * 1024 * 1024;
const pendingKey = (id: string) => `private/video-uploads/${id}`;

interface PendingVideo {
  id: string;
  sectionId: string;
  title: string;
  name: string;
  mimeType: typeof videoTypes[number];
  size: number;
  parts: number;
  poster: boolean;
  createdAt: string;
}

const validId = (id: string) => {
  if (!/^[a-f0-9]{64}$/.test(id)) throw new HttpError(404, 'Ese video no existe.');
};

async function pending(id: string): Promise<PendingVideo> {
  validId(id);
  const upload = await getJSON<PendingVideo>(pendingKey(id));
  if (!upload) throw new HttpError(404, 'La subida del video expiró. Vuelve a intentarlo.');
  return upload;
}

export async function startVideo(request: Request) {
  await requireUploadSession(request, true);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) throw new HttpError(400, 'Datos del video no válidos.');
  const sectionId = typeof body.section === 'string' ? body.section : '';
  const album = await getJSON<ManualAlbum>(albumKey) ?? { photos: [] };
  if (!album.sections?.some(section => section.id === sectionId)) throw new HttpError(404, 'Esa fecha ya no existe.');
  if (!videoTypes.includes(body.type as typeof videoTypes[number])) throw new HttpError(400, 'Sube el video en MP4, WebM o MOV.');
  const size = body.size;
  if (!Number.isSafeInteger(size) || (size as number) <= 0) throw new HttpError(400, 'Tamaño de video no válido.');
  if ((size as number) > maxVideoBytes) throw new HttpError(413, 'El video pesa más de 300 MB. Recórtalo o expórtalo en 1080p.');
  const name = textField(body.name, 'El nombre', 200) || 'video.mp4';
  const upload: PendingVideo = {
    id: randomBytes(32).toString('hex'),
    sectionId,
    title: textField(body.title, 'El pie de nota', 140) || readableTitle(name),
    name,
    mimeType: body.type as PendingVideo['mimeType'],
    size: size as number,
    parts: Math.ceil((size as number) / videoPartSize),
    poster: false,
    createdAt: new Date().toISOString(),
  };
  await setJSON(pendingKey(upload.id), upload);
  return { id: upload.id, partSize: videoPartSize, parts: upload.parts };
}

export async function uploadVideoPart(request: Request, id: string, index: number) {
  await requireUploadSession(request, true);
  const upload = await pending(id);
  if (!Number.isInteger(index) || index < 0 || index >= upload.parts) throw new HttpError(400, 'Parte de video no válida.');
  const bytes = new Uint8Array(await request.arrayBuffer());
  const expected = index === upload.parts - 1 ? upload.size - index * videoPartSize : videoPartSize;
  if (bytes.byteLength !== expected) throw new HttpError(400, 'La parte del video llegó incompleta. Vuelve a intentarlo.');
  await setBytes(partKey(id, index), bytes, upload.mimeType);
  return { ok: true, part: index, parts: upload.parts };
}

/** Sets the poster of a video being uploaded, or of one already in the album that has none. */
export async function uploadVideoPoster(request: Request, id: string) {
  await requireUploadSession(request, true);
  validId(id);
  const upload = await getJSON<PendingVideo>(pendingKey(id));
  const album = upload ? undefined : await getJSON<ManualAlbum>(albumKey);
  const video = album?.photos.find(item => item.id === id && item.kind === 'video');
  if (!upload && !video) throw new HttpError(404, 'Ese video no existe.');
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.byteLength || bytes.byteLength > maxPosterBytes) throw new HttpError(400, 'Portada de video no válida.');
  const jpeg = await sharp(bytes, { failOn: 'error' }).rotate()
    .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 84, mozjpeg: true }).toBuffer()
    .catch(() => { throw new HttpError(400, 'Portada de video no válida.'); });
  await setBytes(posterKey(id), jpeg, 'image/jpeg');
  if (upload) {
    upload.poster = true;
    await setJSON(pendingKey(id), upload);
  } else if (album && video) {
    video.poster = true;
    album.updatedAt = new Date().toISOString();
    await setJSON(albumKey, album);
  }
  return { ok: true };
}

export async function finishVideo(request: Request, id: string) {
  await requireUploadSession(request, true);
  const upload = await pending(id);
  // Check the store itself, so parts sent in any order or retried are all counted.
  const present = await Promise.all(Array.from({ length: upload.parts }, (_, index) => store().getMetadata(partKey(id, index))));
  if (present.some(part => !part)) throw new HttpError(409, 'Faltan partes del video. Vuelve a subirlo.');
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const dimension = (value: unknown) => Number.isInteger(value) && (value as number) > 0 && (value as number) < 20_000 ? value as number : undefined;
  const duration = typeof body.duration === 'number' && Number.isFinite(body.duration) && body.duration > 0 ? Math.round(body.duration * 10) / 10 : undefined;
  const album = await getJSON<ManualAlbum>(albumKey) ?? { photos: [] };
  const section = album.sections?.find(item => item.id === upload.sectionId);
  if (!section) throw new HttpError(404, 'Esa fecha ya no existe.');
  const now = new Date().toISOString();
  const video: ManualPhoto = {
    id: upload.id,
    title: upload.title,
    name: upload.name,
    mimeType: upload.mimeType,
    date: section.date,
    key: videoPrefix(upload.id),
    size: upload.size,
    width: dimension(body.width),
    height: dimension(body.height),
    uploadedAt: now,
    sourceDate: 'section',
    sectionId: section.id,
    kind: 'video',
    parts: upload.parts,
    partSize: videoPartSize,
    duration,
    poster: upload.poster,
    previewQueuedAt: now,
  };
  album.photos.push(video);
  album.updatedAt = now;
  await setJSON(albumKey, album);
  await store().delete(pendingKey(id));
  // The light copy for layouts is built in the background; the video works without it meanwhile.
  await queuePreview(id);
  const { key: _key, parts: _parts, partSize: _partSize, previewQueuedAt: _queued, ...shown } = video;
  return { video: shown };
}

/** Cancels an unfinished upload and frees its parts. */
export async function abortVideo(request: Request, id: string) {
  await requireUploadSession(request, true);
  const upload = await pending(id);
  await Promise.all(videoKeys({ id, parts: upload.parts, poster: upload.poster }).map(key => store().delete(key)));
  await store().delete(pendingKey(id));
  return { ok: true };
}

export async function videoPoster(id: string): Promise<Response> {
  validId(id);
  const album = await getJSON<ManualAlbum>(albumKey) ?? { photos: [] };
  const video = album.photos.find(item => item.id === id && item.kind === 'video' && item.poster);
  const bytes = video && await store().get(posterKey(id), { type: 'arrayBuffer' }) as ArrayBuffer | null;
  if (!bytes) throw new HttpError(404, 'Este video no tiene portada.');
  return new Response(bytes, {
    headers: {
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      'Content-Length': String(bytes.byteLength),
    },
  });
}
