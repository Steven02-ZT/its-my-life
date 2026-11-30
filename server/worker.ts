import { randomToken, digest } from './security';
import { DriveClient } from './drive';
import { acquireLock, releaseLock, getAlbum, setAlbum, store, getGrant, setBytes } from './storage';
import { normalizeImage, mosaic, movie } from './render';
import type { AlbumPhoto, Creation, AlbumState } from './types';

export function sourceFingerprint(photos: Pick<AlbumPhoto, 'id' | 'version'>[]): string {
  return digest(photos.map(photo => `${photo.id}:${photo.version}`).sort().join('|')).slice(0, 24);
}

export async function syncAndRender(force = false): Promise<void> {
  const lockId = randomToken();
  if (!await acquireLock(lockId)) return;
  const album = await getAlbum();
  const revision = album.revision;
  const startedAt = new Date().toISOString();
  const garbage: string[] = [];
  const createdKeys: string[] = [];
  const progress = async (phase: NonNullable<AlbumState['job']>['phase'], message: string, publish = false) => {
    const latest = await getAlbum();
    if (latest.revision !== revision || !await getGrant()) throw new Error('La conexión cambió. Se canceló este trabajo.');
    album.automatic = latest.automatic;
    album.job = { phase, message, startedAt, updatedAt: new Date().toISOString() };
    await setAlbum(publish ? album : { ...latest, job: album.job });
  };
  try {
    if (!album.folder || !await getGrant()) return;
    const drive = new DriveClient();
    await progress('syncing', 'Buscando fotos nuevas en la carpeta de Drive…');
    // Validate access to the selected folder on every run. Never scan all of Drive.
    album.folder = await drive.folder(album.folder.id);
    const result = await drive.list(album.folder.id);
    album.warnings = result.limited ? ['La carpeta supera 500 archivos. Solo se muestran los 500 más recientes.'] : [];
    const previous = new Map(album.photos.map(photo => [photo.id, photo]));
    const sourceIds = new Set(result.files.map(file => file.id));
    const removed = album.photos.filter(photo => !sourceIds.has(photo.id));
    album.photos = [];
    let attempted = 0, remaining = 0;
    for (const file of result.files) {
      const version = digest(`${file.id}:${file.md5Checksum || file.modifiedTime}`).slice(0, 20);
      const existing = previous.get(file.id);
      if (existing?.version === version) { album.photos.push({ ...existing, name: file.name }); continue; }
      if (attempted >= 40) { remaining++; if (existing) album.photos.push(existing); continue; }
      attempted++;
      try {
        const bytes = await normalizeImage(await drive.image(file));
        const thumbnailKey = `assets/photos/${file.id}-${version}.jpg`;
        await setBytes(thumbnailKey, bytes, 'image/jpeg');
        createdKeys.push(thumbnailKey);
        album.photos.push({ id: file.id, name: file.name, mimeType: file.mimeType, date: file.imageMediaMetadata?.time || file.createdTime, version, thumbnailKey, webViewLink: file.webViewLink });
        if (existing) garbage.push(existing.thumbnailKey);
      } catch {
        album.warnings.push(`No se pudo preparar «${file.name}». Drive puede estar procesándolo; se reintentará en la próxima revisión.`);
      }
      if (attempted % 5 === 0) await progress('syncing', `${album.photos.length} archivos disponibles. Preparando vistas previas…`);
    }
    album.photos.sort((a, b) => b.date.localeCompare(a.date));
    if (remaining) album.warnings.push(`Quedan ${remaining} archivos por importar. Se procesarán en lotes de 40 en las siguientes revisiones.`);
    const present = new Set(album.photos.map(photo => photo.id));
    const obsolete = album.creations.filter(creation => creation.sourceIds.some(id => !present.has(id)));
    album.creations = album.creations.filter(creation => creation.sourceIds.every(id => present.has(id)));
    for (const photo of removed) garbage.push(photo.thumbnailKey);
    for (const creation of obsolete) garbage.push(creation.key);
    // Videos use actual photos. Drive videos remain visible as previews with links to their originals.
    const selected = album.photos.filter(photo => photo.mimeType.startsWith('image/')).slice(0, 10);
    const fingerprint = sourceFingerprint(selected);
    if (selected.length && (force || fingerprint !== album.generatedVersion)) {
      await progress('rendering', 'Creando el mosaico y el póster con sus fotos…');
      const buffers: Buffer[] = [];
      for (const photo of selected) {
        const bytes = await store().get(photo.thumbnailKey, { type: 'arrayBuffer' });
        if (bytes) buffers.push(Buffer.from(bytes));
      }
      if (buffers.length !== selected.length) throw new Error('Faltan vistas previas. Vuelve a sincronizar.');
      const createdAt = new Date().toISOString();
      const group = `${fingerprint}-${Date.now()}`;
      const creations: Creation[] = [];
      for (const poster of [false, true]) {
        const kind = poster ? 'poster' : 'mosaic';
        const key = `assets/creations/${group}-${kind}.jpg`;
        await setBytes(key, await mosaic(buffers, poster), 'image/jpeg');
        createdKeys.push(key);
        creations.push({ id: `${group}-${kind}`, kind, title: poster ? 'Nuestro lado B' : 'Nuestra portada', key, mimeType: 'image/jpeg', createdAt, sourceIds: selected.slice(0, poster ? 8 : 6).map(photo => photo.id), width: 1080, height: poster ? 1920 : 1350 });
      }
      if (buffers.length >= 2) {
        await progress('rendering', 'Montando la película MP4. El trabajo sigue aunque cierres la pestaña…');
        try {
          const video = await movie(buffers);
          const key = `assets/creations/${group}-video.mp4`;
          await setBytes(key, video.bytes, 'video/mp4');
          createdKeys.push(key);
          creations.push({ id: `${group}-video`, kind: 'video', title: 'Nuestra película', key, mimeType: 'video/mp4', createdAt, sourceIds: selected.map(photo => photo.id), width: 720, height: 1280, duration: video.duration });
        } catch { album.warnings.push('Los mosaicos están listos, pero no se pudo crear el MP4. Pulsa «Crear de nuevo» para reintentarlo.'); }
      }
      const history = [...creations, ...album.creations];
      album.creations = history.slice(0, 12);
      for (const expired of history.slice(12)) garbage.push(expired.key);
      album.generatedVersion = fingerprint;
      album.lastChange = createdAt;
    }
    album.lastSync = new Date().toISOString();
    album.warnings = album.warnings.slice(0, 12);
    await progress('ready', album.photos.length ? `${album.photos.length} recuerdos sincronizados. ${remaining ? 'La siguiente revisión continuará la importación.' : 'Todo está al día.'}` : 'La carpeta todavía no tiene fotos compatibles. Añadan sus primeros recuerdos en Drive.', true);
    const referenced = new Set([...album.photos.map(photo => photo.thumbnailKey), ...album.creations.map(creation => creation.key)]);
    for (const key of garbage) if (!referenced.has(key)) await store().delete(key);
  } catch (error) {
    const latest = await getAlbum();
    if (latest.revision === revision) {
      latest.job = { phase: 'error', message: error instanceof Error && error.message.length < 250 ? error.message : 'No se pudo completar la sincronización. Vuelve a conectar Drive o inténtalo de nuevo.', startedAt, updatedAt: new Date().toISOString() };
      await setAlbum(latest);
    }
  } finally {
    // A disconnect or failed run must not leave unpublished private media behind.
    const latest = await getAlbum();
    const referenced = new Set([...latest.photos.map(photo => photo.thumbnailKey), ...latest.creations.map(creation => creation.key)]);
    for (const key of createdKeys) if (!referenced.has(key)) await store().delete(key).catch(() => undefined);
    await releaseLock(lockId);
  }
}
