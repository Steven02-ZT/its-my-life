import { createHash, createHmac, randomBytes, timingSafeEqual, createCipheriv, createDecipheriv } from 'node:crypto';

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export const randomToken = () => randomBytes(32).toString('base64url');
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export const pkceChallenge = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');

export function safeEqual(a: string, b: string): boolean {
  const first = Buffer.from(a), second = Buffer.from(b);
  return first.length === second.length && timingSafeEqual(first, second);
}

export function encrypt(value: unknown, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', createHash('sha256').update(secret).digest(), iv);
  const bytes = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString('base64url');
}

export function decrypt<T>(value: string, secret: string): T {
  const bytes = Buffer.from(value, 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', createHash('sha256').update(secret).digest(), bytes.subarray(0, 12));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8')) as T;
}

export function cookie(request: Request, name: string): string {
  const pair = request.headers.get('cookie')?.split(';').map(value => value.trim()).find(value => value.startsWith(`${name}=`));
  return pair?.slice(name.length + 1) ?? '';
}

export function cookieHeader(name: string, value: string, age: number, origin: string): string {
  return `${name}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}${origin.startsWith('https:') ? '; Secure' : ''}`;
}

export function verifyMutation(request: Request, origin: string, csrf: string): void {
  if (request.method !== 'POST' || request.headers.get('origin') !== origin || !safeEqual(request.headers.get('x-csrf-token') ?? '', csrf)) {
    throw new HttpError(403, 'La solicitud no es válida. Recarga la página y vuelve a intentar.');
  }
}

export function internalSignature(timestamp: string, secret: string): string {
  return createHmac('sha256', secret).update(`memory-studio:${timestamp}`).digest('hex');
}

export function verifyInternal(request: Request, secret: string): boolean {
  const timestamp = request.headers.get('x-album-time') ?? '';
  const value = Number(timestamp);
  return Number.isFinite(value) && Math.abs(Date.now() - value) < 60_000 && safeEqual(request.headers.get('x-album-signature') ?? '', internalSignature(timestamp, secret));
}

export function folderIdFrom(value: string): string {
  let id = value.trim();
  if (id.startsWith('https://')) {
    const url = new URL(id);
    if (url.hostname !== 'drive.google.com') throw new HttpError(400, 'Usa un enlace de carpeta de Google Drive.');
    id = url.pathname.match(/\/folders\/([\w-]+)/)?.[1] ?? '';
  }
  if (!/^[\w-]{10,200}$/.test(id)) throw new HttpError(400, 'El enlace o ID de la carpeta no es válido.');
  return id;
}

export function byteRange(value: string | null, length: number): { start: number; end: number } | null {
  if (!value) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!match || (!match[1] && !match[2])) throw new HttpError(416, 'Rango no válido.');
  const start = match[1] ? Number(match[1]) : Math.max(0, length - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), length - 1) : length - 1;
  if (start >= length || start < 0 || end < start) throw new HttpError(416, 'Rango fuera del archivo.');
  return { start, end };
}
