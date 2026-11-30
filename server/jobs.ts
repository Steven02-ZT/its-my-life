import { configuration, requireConfiguration } from './config';
import { getAlbum, getGrant, setAlbum, locked } from './storage';
import { HttpError, internalSignature } from './security';

export async function queueSync(force = false): Promise<{ queued: boolean }> {
  const config = requireConfiguration();
  const album = await getAlbum();
  if (!album.folder || !await getGrant()) throw new HttpError(400, 'Conecta Drive y elige la carpeta primero.');
  if (await locked() || (album.job?.phase === 'queued' && Date.now() - Date.parse(album.job.updatedAt) < 2 * 60_000)) return { queued: false };
  const now = new Date().toISOString();
  album.job = { phase: 'queued', startedAt: now, updatedAt: now, message: 'Sincronización en cola. Puedes cerrar la pestaña.' };
  await setAlbum(album);
  const timestamp = String(Date.now());
  try {
    const response = await fetch(`${config.origin}/api/internal/album-render`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-album-time': timestamp, 'x-album-signature': internalSignature(timestamp, config.secret) },
      body: JSON.stringify({ force }), signal: AbortSignal.timeout(15_000),
    });
    if (response.status !== 202) throw new Error('Background function not available');
    return { queued: true };
  } catch {
    const current = await getAlbum();
    if (current.job?.phase === 'queued') {
      current.job = { phase: 'error', startedAt: now, updatedAt: new Date().toISOString(), message: 'No se pudo iniciar el trabajo en segundo plano. Revisa que las funciones de Netlify estén desplegadas.' };
      await setAlbum(current);
    }
    throw new HttpError(503, 'No se pudo iniciar la sincronización. Vuelve a intentar desde Backstage.');
  }
}

export async function scheduledSync(): Promise<void> {
  if (configuration().missing.length) return;
  const album = await getAlbum();
  if (album.automatic && album.folder && await getGrant()) await queueSync();
}
