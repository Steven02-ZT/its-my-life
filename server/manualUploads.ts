import { createHash, randomBytes } from 'node:crypto';
import exifr from 'exifr';
import sharp from 'sharp';
import { unzipSync } from 'fflate';
import { uploadConfiguration, requireUploadConfiguration } from './config';
import { byteRange, cookie, cookieHeader, HttpError, randomToken, safeEqual, verifyMutation, digest } from './security';
import { getJSON, setJSON, setBytes, store } from './storage';
import { serveVideo, videoKeys } from './videoStream';
import { defaultFilter, defaultFilterAmount, isPhotoFilter, type PhotoFilter } from '../src/filters';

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
  sourceDate: 'exif' | 'filename' | 'month' | 'upload' | 'section';
  sectionId?: string;
  /** Set for videos, stored as `parts` blobs of `partSize` bytes under `key` (a prefix). */
  kind?: 'video';
  parts?: number;
  partSize?: number;
  duration?: number;
  poster?: boolean;
  /** A light copy for layouts exists (previews.ts); and when one was last asked for. */
  preview?: boolean;
  previewQueuedAt?: string;
}

/** Every blob that belongs to a photo or video. */
export const mediaKeys = (photo: ManualPhoto): string[] => photo.kind === 'video' ? videoKeys(photo) : [photo.key];

export const sectionTemplates = ['portada', 'mosaico', 'gira', 'desintegracion', 'muro', 'carretera', 'esfera', 'polaroids', 'zine', 'posters', 'cine', 'reels'] as const;
export type SectionTemplate = typeof sectionTemplates[number] | 'auto';

/** A dated chapter ("nueva fecha") created from Backstage with its own layout. */
export interface ManualSection {
  id: string;
  title: string;
  date: string;
  kicker: string;
  text: string;
  location: string;
  template: SectionTemplate;
  seed: number;
  /** Photo filter for the whole section, and its intensity (0–100). */
  filter?: PhotoFilter;
  filterAmount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ManualAlbum { photos: ManualPhoto[]; sections?: ManualSection[]; updatedAt?: string }
interface UploadSession { username: string; csrf: string; expiresAt: number }

export const albumKey = 'public/manual-album-v1';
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
    sections: [...album.sections ?? []].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    photos: [...album.photos]
      .sort((a, b) => b.date.localeCompare(a.date) || b.uploadedAt.localeCompare(a.uploadedAt))
      .map(({ key: _key, parts: _parts, partSize: _partSize, poster, preview, previewQueuedAt: _queued, ...photo }) => ({
        ...photo,
        url: `/api/uploads/media/${encodeURIComponent(photo.id)}`,
        // Only a real poster becomes a URL; a video without one simply has none.
        ...(photo.kind === 'video' && poster ? { poster: `/api/uploads/poster/${encodeURIComponent(photo.id)}` } : {}),
        ...(photo.kind === 'video' && preview ? { clip: `/api/uploads/preview/${encodeURIComponent(photo.id)}` } : {}),
      })),
  };
}

export async function manualMedia(request: Request, id: string): Promise<Response> {
  const album = await getJSON<ManualAlbum>(albumKey) ?? { photos: [] };
  const photo = album.photos.find(item => item.id === id);
  if (!photo) throw new HttpError(404, 'Esta foto ya no está disponible.');
  if (photo.kind === 'video') return serveVideo(request, photo);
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
  const sectionField = form.get('section');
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
  const section = typeof sectionField === 'string' && sectionField
    ? album.sections?.find(item => item.id === sectionField)
    : undefined;
  if (typeof sectionField === 'string' && sectionField && !section) throw new HttpError(404, 'Esa fecha ya no existe. Recarga Backstage.');
  const existingHashes = new Set(album.photos.map(photo => photo.id));
  const added: ManualPhoto[] = [];
  let attached = 0;
  for (const candidate of candidates) {
    const hash = createHash('sha256').update(candidate.bytes).digest('hex');
    if (existingHashes.has(hash)) {
      // A loose photo uploaded again into a dated section joins that section.
      const existing = album.photos.find(photo => photo.id === hash);
      if (section && existing && !existing.sectionId) { existing.sectionId = section.id; attached++; }
      continue;
    }
    const originalDate = await exifr.parse(Buffer.from(candidate.bytes), {
      pick: ['DateTimeOriginal', 'CreateDate', 'ModifyDate'],
    }).catch(() => undefined) as { DateTimeOriginal?: Date; CreateDate?: Date; ModifyDate?: Date } | undefined;
    const dated = originalDate?.DateTimeOriginal ?? originalDate?.CreateDate ?? originalDate?.ModifyDate;
    const exifDate = validExifDate(dated);
    const fromPath = dateFromPath(candidate.path);
    const { date, sourceDate } = exifDate
      ? { date: exifDate, sourceDate: 'exif' as const }
      : section && fromPath.sourceDate === 'upload'
        ? { date: section.date, sourceDate: 'section' as const }
        : fromPath;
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
      ...(section ? { sectionId: section.id } : {}),
    };
    await setBytes(photo.key, output, photo.mimeType);
    added.push(photo);
    existingHashes.add(hash);
  }
  album.photos.push(...added);
  album.updatedAt = new Date().toISOString();
  if (section) section.updatedAt = album.updatedAt;
  await setJSON(albumKey, album);
  return {
    added: added.length,
    attached,
    duplicates: candidates.length - added.length - attached,
    photos: added.map(({ key: _key, ...photo }) => photo),
  };
}

export async function deleteManualPhoto(request: Request, id: string) {
  await requireUploadSession(request, true);
  const album = await getJSON<ManualAlbum>(albumKey) ?? { photos: [] };
  const photo = album.photos.find(item => item.id === id);
  if (!photo) throw new HttpError(404, 'La foto no existe.');
  album.photos = album.photos.filter(item => item.id !== id);
  album.updatedAt = new Date().toISOString();
  await setJSON(albumKey, album);
  await Promise.all(mediaKeys(photo).map(key => store().delete(key)));
  return { ok: true };
}

export const textField = (value: unknown, label: string, max: number, required = false): string => {
  if (value === undefined || value === null) {
    if (required) throw new HttpError(400, `Falta ${label}.`);
    return '';
  }
  if (typeof value !== 'string') throw new HttpError(400, `${label} no es válido.`);
  const clean = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
  if (required && !clean) throw new HttpError(400, `Falta ${label}.`);
  if (clean.length > max) throw new HttpError(400, `${label} admite hasta ${max} caracteres.`);
  return clean;
};

/** Validates the editable fields of a section. With `partial`, absent fields stay undefined. */
export function parseSectionInput(body: unknown, partial = false): Partial<Pick<ManualSection, 'title' | 'date' | 'kicker' | 'text' | 'location' | 'template' | 'seed' | 'filter' | 'filterAmount'>> {
  if (!body || typeof body !== 'object') throw new HttpError(400, 'Datos de la fecha no válidos.');
  const input = body as Record<string, unknown>;
  const result: ReturnType<typeof parseSectionInput> = {};
  const has = (key: string) => !partial || key in input;
  if (has('title')) result.title = textField(input.title, 'El título', 80, true);
  if (has('date')) {
    const date = input.date;
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)
      || !validCalendarDate(Number(date.slice(0, 4)), Number(date.slice(5, 7)), Number(date.slice(8, 10)))) {
      throw new HttpError(400, 'Elige una fecha válida.');
    }
    result.date = date;
  }
  if (has('kicker')) result.kicker = textField(input.kicker, 'El antetítulo', 40);
  if (has('text')) result.text = textField(input.text, 'El texto', 600);
  if (has('location')) result.location = textField(input.location, 'El lugar', 60);
  if (has('template')) {
    const template = input.template ?? 'auto';
    if (template !== 'auto' && !sectionTemplates.includes(template as typeof sectionTemplates[number])) {
      throw new HttpError(400, 'Esa plantilla no existe.');
    }
    result.template = template as SectionTemplate;
  }
  if ('filter' in input) {
    if (!isPhotoFilter(input.filter)) throw new HttpError(400, 'Ese filtro no existe.');
    result.filter = input.filter;
  }
  if ('filterAmount' in input) {
    const amount = input.filterAmount;
    if (!Number.isInteger(amount) || (amount as number) < 0 || (amount as number) > 100) throw new HttpError(400, 'La intensidad va de 0 a 100.');
    result.filterAmount = amount as number;
  }
  if ('seed' in input) {
    if (!Number.isSafeInteger(input.seed) || (input.seed as number) < 0) throw new HttpError(400, 'Semilla no válida.');
    result.seed = input.seed as number;
  }
  return result;
}

export async function createSection(request: Request) {
  await requireUploadSession(request, true);
  const fields = parseSectionInput(await request.json().catch(() => null));
  const album = await getJSON<ManualAlbum>(albumKey) ?? { photos: [] };
  const sections = album.sections ??= [];
  if (sections.length >= 400) throw new HttpError(400, 'El archivo alcanzó el máximo de fechas.');
  const now = new Date().toISOString();
  const section: ManualSection = {
    id: `s-${randomBytes(9).toString('base64url').replace(/[-_]/g, 'x')}`,
    title: fields.title!,
    date: fields.date!,
    kicker: fields.kicker ?? '',
    text: fields.text ?? '',
    location: fields.location ?? '',
    template: fields.template ?? 'auto',
    seed: fields.seed ?? randomBytes(4).readUInt32BE(),
    filter: fields.filter ?? defaultFilter,
    filterAmount: fields.filterAmount ?? defaultFilterAmount,
    createdAt: now,
    updatedAt: now,
  };
  sections.push(section);
  album.updatedAt = now;
  await setJSON(albumKey, album);
  return { section };
}

export async function updateSection(request: Request, id: string) {
  await requireUploadSession(request, true);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const fields = parseSectionInput(body, true);
  const album = await getJSON<ManualAlbum>(albumKey) ?? { photos: [] };
  const section = album.sections?.find(item => item.id === id);
  if (!section) throw new HttpError(404, 'Esa fecha ya no existe.');
  // Captions ("pie de nota") of the photos and videos of this date: { [id]: text }.
  const captions = body?.captions;
  if (captions !== undefined) {
    if (!captions || typeof captions !== 'object' || Array.isArray(captions)) throw new HttpError(400, 'Pies de nota no válidos.');
    for (const [photoId, value] of Object.entries(captions)) {
      const photo = album.photos.find(item => item.id === photoId && item.sectionId === id);
      if (!photo) throw new HttpError(404, 'Una de las fotos ya no está en esta fecha.');
      photo.title = textField(value, 'El pie de nota', 140) || readableTitle(photo.name);
    }
  }
  Object.assign(section, fields);
  if (body?.remix === true) section.seed = randomBytes(4).readUInt32BE();
  section.updatedAt = album.updatedAt = new Date().toISOString();
  await setJSON(albumKey, album);
  return { section };
}

export async function deleteSection(request: Request, id: string) {
  await requireUploadSession(request, true);
  const album = await getJSON<ManualAlbum>(albumKey) ?? { photos: [] };
  const section = album.sections?.find(item => item.id === id);
  if (!section) throw new HttpError(404, 'Esa fecha ya no existe.');
  const removed = album.photos.filter(photo => photo.sectionId === id);
  album.sections = album.sections!.filter(item => item.id !== id);
  album.photos = album.photos.filter(photo => photo.sectionId !== id);
  album.updatedAt = new Date().toISOString();
  await setJSON(albumKey, album);
  await Promise.all(removed.flatMap(mediaKeys).map(key => store().delete(key)));
  return { ok: true, removed: removed.length };
}

async function uploadSession(request: Request): Promise<UploadSession | null> {
  const token = cookie(request, SID);
  if (!/^[\w-]{43}$/.test(token)) return null;
  const session = await getJSON<UploadSession>(sessionKey(token));
  return session && session.expiresAt > Date.now() ? session : null;
}

export async function requireUploadSession(request: Request, mutation = false): Promise<UploadSession> {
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

export function readableTitle(filename: string): string {
  const base = filename.replace(/\.[^.]+$/, '').replace(/^\d{4}[-_]\d{2}[-_]\d{2}[-_\s]*/, '').replace(/[-_]+/g, ' ').trim();
  return base ? base.replace(/\b\p{L}/gu, letter => letter.toLocaleUpperCase('es')) : 'Nuevo recuerdo';
}
