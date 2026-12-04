import { createHash } from 'node:crypto';
import exifr from 'exifr';
import sharp from 'sharp';
import { unzipSync } from 'fflate';
import { uploadConfiguration, requireUploadConfiguration } from './config';
import { byteRange, cookie, cookieHeader, HttpError, randomToken, safeEqual, verifyMutation, digest } from './security';
import { getJSON, setJSON, setBytes, store } from './storage';

const SID = 'life_upload_session';
const imagePattern = /\.(avif|gif|heic|heif|jpe?g|png|webp)$/i;
const zipPattern = /\.zip$/i;
const maxZipBytes = 5 * 1024 * 1024;
const maxImageBytes = 20 * 1024 * 1024;

export interface ManualPhoto {
  id: string;
  title: string;
  name: string;
  mimeType: string;
  date: string;
  key: string;
  size: number;
  width?: number;
  height?: number;
  uploadedAt: string;
  sourceDate: 'exif' | 'filename' | 'month' | 'upload';
}

interface ManualAlbum { photos: ManualPhoto[]; updatedAt?: string }
interface UploadSession { username: string; csrf: string; expiresAt: number }

const albumKey = 'public/manual-album-v1';
const sessionKey = (token: string) => `private/upload-sessions/${digest(token)}`;

export async function uploadStatus(request: Request) {
  const config = uploadConfiguration();
  const session = config.missing.length ? null : await uploadSession(request);
  const album = await getJSON<ManualAlbum>(albumKey) ?? { photos: [] };
  return {
    configured: !config.missing.length,
    missing: config.missing,
    authenticated: Boolean(session),
    csrf: session?.csrf,
    username: session?.username,
    photoCount: album.photos.length,
    updatedAt: album.updatedAt,
  };
}

export async function uploadLogin(request: Request): Promise<Response> {
  const config = requireUploadConfiguration();
  if (request.method !== 'POST') throw new HttpError(405, 'Método no permitido.');
  if (request.headers.get('origin') !== config.origin) throw new HttpError(403, 'Solicitud de acceso no válida.');
  const body = await request.json() as { username?: unknown; password?: unknown };
  if (
    typeof body.username !== 'string' ||
    typeof body.password !== 'string' ||
    !safeEqual(body.username.trim(), config.username) ||
    !safeEqual(body.password, config.password)
  ) throw new HttpError(401, 'Usuario o contraseña incorrectos.');
  const token = randomToken();
  const session: UploadSession = {
    username: config.username,
    csrf: randomToken(),
    expiresAt: Date.now() + 12 * 60 * 60_000,
  };
  await setJSON(sessionKey(token), session);
  return Response.json(
    { authenticated: true, csrf: session.csrf, username: config.username },
    {
      headers: {
        'Cache-Control': 'no-store',
        'Set-Cookie': cookieHeader(SID, token, 43_200, config.origin),
      },
    },
  );
}

export async function uploadLogout(request: Request): Promise<Response> {
  const config = requireUploadConfiguration();
  const session = await requireUploadSession(request, true);
  const token = cookie(request, SID);
  if (session) await store().delete(sessionKey(token));
  return Response.json({ ok: true }, {
    headers: { 'Set-Cookie': cookieHeader(SID, '', 0, config.origin), 'Cache-Control': 'no-store' },
  });
}

export async function publicManualGallery() {
  const album = await getJSON<ManualAlbum>(albumKey) ?? { photos: [] };
  return {
    ...album,
    photos: [...album.photos]
      .sort((a, b) => b.date.localeCompare(a.date) || b.uploadedAt.localeCompare(a.uploadedAt))
      .map(({ key: _key, ...photo }) => ({
        ...photo,
        url: `/api/uploads/media/${encodeURIComponent(photo.id)}`,
      })),
  };
}

export async function manualMedia(request: Request, id: string): Promise<Response> {
  const album = await getJSON<ManualAlbum>(albumKey) ?? { photos: [] };
  const photo = album.photos.find(item => item.id === id);
  if (!photo) throw new HttpError(404, 'Esta foto ya no está disponible.');
  const bytes = await store().get(photo.key, { type: 'arrayBuffer' });
  if (!bytes) throw new HttpError(404, 'La foto no está disponible. Vuelve a subirla.');
  const range = byteRange(request.headers.get('range'), bytes.byteLength);
  const headers: Record<string, string> = {
    'Content-Type': 'image/jpeg',
    'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
    'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': 'bytes',
    'Content-Length': String(range ? range.end - range.start + 1 : bytes.byteLength),
  };
  if (range) headers['Content-Range'] = `bytes ${range.start}-${range.end}/${bytes.byteLength}`;
  return new Response(
    request.method === 'HEAD' ? null : range ? bytes.slice(range.start, range.end + 1) : bytes,
    { status: range ? 206 : 200, headers },
  );
}

export async function importManualFiles(request: Request) {
  await requireUploadSession(request, true);
  const form = await request.formData();
  const files = form.getAll('files').filter((entry): entry is File => entry instanceof File && entry.size > 0);
  if (!files.length) throw new HttpError(400, 'Elige al menos una foto o un ZIP.');
  if (files.length > 30) throw new HttpError(400, 'Puedes subir hasta 30 archivos por vez.');
  const candidates: { name: string; path: string; bytes: Uint8Array }[] = [];
  let sourceBytes = 0;
  for (const file of files) {
    sourceBytes += file.size;
    if (sourceBytes > maxZipBytes) throw new HttpError(413, 'La carga supera 5 MB. Divide el ZIP en partes más pequeñas.');
    if (zipPattern.test(file.name)) {
      if (file.size > maxZipBytes) throw new HttpError(413, 'El ZIP supera 5 MB.');
      let entries: Record<string, Uint8Array>;
      try { entries = unzipSync(new Uint8Array(await file.arrayBuffer())); }
      catch { throw new HttpError(422, `No se pudo abrir ${file.name}.`); }
      for (const [name, bytes] of Object.entries(entries)) {
        if (!imagePattern.test(name) || name.includes('__MACOSX/') || name.startsWith('.')) continue;
        if (bytes.byteLength > maxImageBytes) throw new HttpError(413, `${name} supera 20 MB.`);
        candidates.push({ name: name.split('/').pop() || name, path: `${file.name}/${name}`, bytes });
      }
    } else if (imagePattern.test(file.name)) {
      if (file.size > maxImageBytes) throw new HttpError(413, `${file.name} supera 20 MB.`);
      candidates.push({ name: file.name, path: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
    }
  }
  if (!candidates.length) throw new HttpError(422, 'No encontré JPG, PNG, WebP, AVIF, HEIC o HEIF.');
  if (candidates.length > 100) throw new HttpError(400, 'Un lote puede contener como máximo 100 fotos.');
  const album = await getJSON<ManualAlbum>(albumKey) ?? { photos: [] };
  const existingHashes = new Set(album.photos.map(photo => photo.id));
  const added: ManualPhoto[] = [];
  for (const candidate of candidates) {
    const hash = createHash('sha256').update(candidate.bytes).digest('hex');
    if (existingHashes.has(hash)) continue;
    const originalDate = await exifr.parse(Buffer.from(candidate.bytes), {
      pick: ['DateTimeOriginal', 'CreateDate', 'ModifyDate'],
    }).catch(() => undefined) as { DateTimeOriginal?: Date; CreateDate?: Date; ModifyDate?: Date } | undefined;
    const dated = originalDate?.DateTimeOriginal ?? originalDate?.CreateDate ?? originalDate?.ModifyDate;
    const exifDate = validExifDate(dated);
    const { date, sourceDate } = exifDate
      ? { date: exifDate, sourceDate: 'exif' as const }
      : dateFromPath(candidate.path);
    const image = sharp(candidate.bytes, { limitInputPixels: 80_000_000 });
    const metadata = await image.metadata().catch(() => { throw new HttpError(422, `${candidate.name} no parece una imagen válida.`); });
    const output = await image.rotate().resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
    const resized = await sharp(output).metadata();
    const title = readableTitle(candidate.name);
    const photo: ManualPhoto = {
      id: hash,
      title,
      name: candidate.name,
      mimeType: 'image/jpeg',
      date,
      key: `public/uploads/${date.slice(0, 4)}/${date.slice(5, 7)}/${hash}.jpg`,
      size: output.byteLength,
      width: resized.width ?? metadata.width,
      height: resized.height ?? metadata.height,
      uploadedAt: new Date().toISOString(),
      sourceDate,
    };
    await setBytes(photo.key, output, photo.mimeType);
    added.push(photo);
    existingHashes.add(hash);
  }
  album.photos.push(...added);
  album.updatedAt = new Date().toISOString();
  await setJSON(albumKey, album);
  return { added: added.length, duplicates: candidates.length - added.length, photos: added.length ? added : [] };
}

export async function deleteManualPhoto(request: Request, id: string) {
  await requireUploadSession(request, true);
  const album = await getJSON<ManualAlbum>(albumKey) ?? { photos: [] };
  const photo = album.photos.find(item => item.id === id);
  if (!photo) throw new HttpError(404, 'La foto no existe.');
  album.photos = album.photos.filter(item => item.id !== id);
  album.updatedAt = new Date().toISOString();
  await setJSON(albumKey, album);
  await store().delete(photo.key);
  return { ok: true };
}

async function uploadSession(request: Request): Promise<UploadSession | null> {
  const token = cookie(request, SID);
  if (!/^[\w-]{43}$/.test(token)) return null;
  const session = await getJSON<UploadSession>(sessionKey(token));
  return session && session.expiresAt > Date.now() ? session : null;
}

async function requireUploadSession(request: Request, mutation = false): Promise<UploadSession> {
  const config = requireUploadConfiguration();
  const session = await uploadSession(request);
  if (!session) throw new HttpError(401, 'Inicia sesión en Backstage para subir recuerdos.');
  if (mutation) verifyMutation(request, config.origin, session.csrf);
  return session;
}

function validExifDate(value: Date | undefined): string | null {
  return value instanceof Date && !Number.isNaN(value.getTime())
    ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
    : null;
}

export function dateFromPath(path: string, uploaded = new Date()): { date: string; sourceDate: ManualPhoto['sourceDate'] } {
  const date = path.match(/(?:^|[^\d])(20\d{2})[-_](\d{2})[-_](\d{2})(?:[^\d]|$)/);
  if (date && validCalendarDate(Number(date[1]), Number(date[2]), Number(date[3]))) {
    return { date: `${date[1]}-${date[2]}-${date[3]}`, sourceDate: 'filename' };
  }
  const month = path.match(/(?:^|\/)(20\d{2})[-\/](\d{2})(?:\/|$)/);
  if (month && Number(month[2]) >= 1 && Number(month[2]) <= 12) {
    return { date: `${month[1]}-${month[2]}-01`, sourceDate: 'month' };
  }
  return {
    date: `${uploaded.getFullYear()}-${String(uploaded.getMonth() + 1).padStart(2, '0')}-${String(uploaded.getDate()).padStart(2, '0')}`,
    sourceDate: 'upload',
  };
}

function validCalendarDate(year: number, month: number, day: number): boolean {
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function readableTitle(filename: string): string {
  const base = filename.replace(/\.[^.]+$/, '').replace(/^\d{4}[-_]\d{2}[-_]\d{2}[-_\s]*/, '').replace(/[-_]+/g, ' ').trim();
  return base ? base.replace(/\b\p{L}/gu, letter => letter.toLocaleUpperCase('es')) : 'Nuevo recuerdo';
}
