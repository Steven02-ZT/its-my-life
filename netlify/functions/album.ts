import type { Config } from '@netlify/functions';
import { configuration } from '../../server/config';
import { beginOAuth, finishOAuth, logout, requireSession, sessionFor, oauthClient } from '../../server/auth';
import { byteRange, folderIdFrom, HttpError } from '../../server/security';
import { deleteGrant, getAlbum, getGrant, locked, setAlbum, store } from '../../server/storage';
import { DriveClient } from '../../server/drive';
import { emptyAlbum } from '../../server/types';
import { queueSync } from '../../server/jobs';

const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

export default async function handler(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/album/, '') || '/';
  try {
    if (request.method === 'GET' && path === '/status') {
      const config = configuration();
      const session = config.missing.length ? null : await sessionFor(request);
      return json({ configured: !config.missing.length, missing: config.missing, callback: config.callback, origin: config.origin,
        authenticated: Boolean(session), ...(session ? { email: session.email, owner: session.email === config.owner, csrf: session.csrf, driveConnected: Boolean(await getGrant()), running: await locked() } : {}),
      });
    }
    if (request.method === 'GET' && path === '/auth/start') return await beginOAuth(request, 'login');
    if (request.method === 'GET' && path === '/oauth/callback') return await finishOAuth(request);
    if (request.method === 'POST' && path === '/auth/logout') return await logout(request);
    if (request.method === 'POST' && path === '/drive/connect') return await beginOAuth(request, 'drive');
    if (request.method === 'GET' && path === '/gallery') {
      await requireSession(request);
      const album = await getAlbum();
      return json({ ...album,
        photos: album.photos.map(({ thumbnailKey: _key, ...photo }) => ({ ...photo, url: `/api/album/media/photo/${encodeURIComponent(photo.id)}` })),
        creations: album.creations.map(({ key: _key, ...creation }) => ({ ...creation, url: `/api/album/media/creation/${encodeURIComponent(creation.id)}` })),
      });
    }
    if (request.method === 'POST' && path === '/folder') {
      await requireSession(request, true, true);
      if (await locked()) throw new HttpError(409, 'Espera a que termine la sincronización antes de cambiar de carpeta.');
      const body = await request.json() as { folder?: unknown };
      if (typeof body.folder !== 'string' || body.folder.length > 1000) throw new HttpError(400, 'Introduce un enlace válido de carpeta.');
      const folder = await new DriveClient().folder(folderIdFrom(body.folder));
      const previous = await getAlbum();
      const next = { ...emptyAlbum(), folder, revision: previous.revision + 1, automatic: previous.automatic };
      await setAlbum(next);
      // Private derivatives from a previous folder are no longer addressable.
      for (const photo of previous.photos) await store().delete(photo.thumbnailKey);
      for (const creation of previous.creations) await store().delete(creation.key);
      return json(await queueSync());
    }
    if (request.method === 'POST' && ['/sync', '/render', '/automatic'].includes(path)) {
      await requireSession(request, true, true);
      if (path === '/automatic') {
        const body = await request.json() as { enabled?: unknown };
        if (typeof body.enabled !== 'boolean') throw new HttpError(400, 'Elige si deseas activar la sincronización.');
        const album = await getAlbum();
        album.automatic = body.enabled;
        await setAlbum(album);
        return json({ ok: true });
      }
      return json(await queueSync(path === '/render'), 202);
    }
    if (request.method === 'POST' && path === '/drive/disconnect') {
      await requireSession(request, true, true);
      const grant = await getGrant();
      const previous = await getAlbum();
      await deleteGrant();
      await setAlbum({ ...emptyAlbum(), automatic: false, revision: previous.revision + 1 });
      if (grant) await oauthClient().revokeToken(grant.refreshToken).catch(() => undefined);
      for (const photo of previous.photos) await store().delete(photo.thumbnailKey);
      for (const creation of previous.creations) await store().delete(creation.key);
      return json({ ok: true });
    }
    if (['GET', 'HEAD'].includes(request.method) && path.startsWith('/media/')) {
      await requireSession(request);
      const [, , kind, id] = path.split('/');
      const album = await getAlbum();
      const item = kind === 'photo' ? album.photos.find(photo => photo.id === decodeURIComponent(id ?? '')) : kind === 'creation' ? album.creations.find(creation => creation.id === decodeURIComponent(id ?? '')) : undefined;
      if (!item) throw new HttpError(404, 'Este recuerdo ya no está disponible.');
      const key = 'thumbnailKey' in item ? item.thumbnailKey : item.key;
      const bytes = await store().get(key, { type: 'arrayBuffer' });
      if (!bytes) throw new HttpError(404, 'El archivo todavía no está disponible. Vuelve a sincronizar.');
      const range = byteRange(request.headers.get('range'), bytes.byteLength);
      const headers: Record<string, string> = {
        'Content-Type': 'thumbnailKey' in item ? 'image/jpeg' : item.mimeType,
        'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'bytes',
        'Content-Length': String(range ? range.end - range.start + 1 : bytes.byteLength),
      };
      if (range) headers['Content-Range'] = `bytes ${range.start}-${range.end}/${bytes.byteLength}`;
      if (url.searchParams.has('download')) headers['Content-Disposition'] = `attachment; filename="its-my-life-${'kind' in item ? item.kind : 'foto'}.${'key' in item && item.mimeType === 'video/mp4' ? 'mp4' : 'jpg'}"`;
      return new Response(request.method === 'HEAD' ? null : range ? bytes.slice(range.start, range.end + 1) : bytes, { status: range ? 206 : 200, headers });
    }
    throw new HttpError(404, 'La operación no existe.');
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.message }, error.status);
    // No OAuth payloads, Drive content or secrets are included in logs/responses.
    return json({ error: 'No se pudo completar la operación. Revisa la configuración del servidor o vuelve a intentar.' }, 500);
  }
}

export const config: Config = { path: ['/api/album', '/api/album/*'] };
