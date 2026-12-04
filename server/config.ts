import { HttpError } from './security';

export function configuration() {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? '';
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? '';
  const owner = process.env.ALBUM_OWNER_EMAIL?.trim().toLowerCase() ?? '';
  const secret = process.env.ALBUM_SECRET ?? '';
  const origin = (process.env.ALBUM_URL || process.env.URL || 'http://localhost:8888').replace(/\/$/, '');
  const allowed = new Set([owner, ...(process.env.ALBUM_VIEWER_EMAILS ?? '').split(',').map(email => email.trim().toLowerCase())].filter(Boolean));
  const missing = [!/^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(clientId) && 'GOOGLE_CLIENT_ID', !clientSecret && 'GOOGLE_CLIENT_SECRET', !owner.includes('@') && 'ALBUM_OWNER_EMAIL', secret.length < 32 && 'ALBUM_SECRET'].filter(Boolean) as string[];
  return { clientId, clientSecret, owner, secret, origin, allowed, missing, callback: `${origin}/api/album/oauth/callback` };
}

export function requireConfiguration() {
  const config = configuration();
  if (config.missing.length) throw new HttpError(503, 'Falta configurar la conexión del servidor con Google. Abre Backstage para ver los pasos.');
  if (process.env.CONTEXT && process.env.CONTEXT !== 'production' && !process.env.NETLIFY_DEV) {
    throw new HttpError(403, 'Las fotos privadas solo se conectan desde el dominio principal.');
  }
  return config;
}

export function uploadConfiguration() {
  const username = process.env.ALBUM_UPLOAD_USERNAME?.trim() ?? '';
  const password = process.env.ALBUM_UPLOAD_PASSWORD ?? '';
  const secret = process.env.ALBUM_SECRET ?? '';
  const origin = (process.env.ALBUM_URL || process.env.URL || 'http://localhost:8888').replace(/\/$/, '');
  const placeholder = /^(change)[_-]me$/i;
  const missing = [
    !username || placeholder.test(username) ? 'ALBUM_UPLOAD_USERNAME' : '',
    !password || placeholder.test(password) ? 'ALBUM_UPLOAD_PASSWORD' : '',
    secret.length < 32 ? 'ALBUM_SECRET' : '',
  ].filter(Boolean);
  return { username, password, secret, origin, missing };
}

export function requireUploadConfiguration() {
  const config = uploadConfiguration();
  if (config.missing.length) throw new HttpError(503, 'Faltan configurar las credenciales de carga en Netlify.');
  if (process.env.CONTEXT && process.env.CONTEXT !== 'production' && !process.env.NETLIFY_DEV) {
    throw new HttpError(403, 'Las cargas privadas solo están disponibles en producción.');
  }
  return config;
}
