import { getStore } from '@netlify/blobs';
import { configuration } from './config';
import { decrypt, digest, encrypt } from './security';
import { emptyAlbum, type AlbumState, type DriveGrant } from './types';

export const store = () => getStore({ name: process.env.CONTEXT && process.env.CONTEXT !== 'production' ? 'memory-studio-preview-v1' : 'memory-studio-v1', consistency: 'strong' });
export const getJSON = <T>(key: string) => store().get(key, { type: 'json' }) as Promise<T | null>;
export const setJSON = (key: string, value: unknown) => store().setJSON(key, value);
export const getAlbum = async (): Promise<AlbumState> => await getJSON<AlbumState>('album') ?? emptyAlbum();
export const setAlbum = (album: AlbumState) => setJSON('album', album);
const grantKey = () => `private/grant-${digest(configuration().clientId + configuration().owner)}`;

export async function getGrant(): Promise<DriveGrant | null> {
  const value = await store().get(grantKey(), { type: 'text' });
  return value ? decrypt<DriveGrant>(value, configuration().secret) : null;
}
export const setGrant = (grant: DriveGrant) => store().set(grantKey(), encrypt(grant, configuration().secret));
export const deleteGrant = () => store().delete(grantKey());
export const setBytes = (key: string, value: Uint8Array, contentType: string) => store().set(key, Uint8Array.from(value).buffer, { metadata: { contentType } });

export async function acquireLock(id: string): Promise<boolean> {
  const value = { id, expiresAt: Date.now() + 18 * 60_000 };
  const existing = await store().getWithMetadata('private/job-lock', { type: 'json' });
  if (existing && (existing.data as { expiresAt: number }).expiresAt > Date.now()) return false;
  const result = await store().setJSON('private/job-lock', value, existing ? { onlyIfMatch: existing.etag } : { onlyIfNew: true });
  return result.modified;
}

export async function releaseLock(id: string): Promise<void> {
  const current = await getJSON<{ id: string }>('private/job-lock');
  if (current?.id === id) await store().delete('private/job-lock');
}

export async function locked(): Promise<boolean> {
  const value = await getJSON<{ expiresAt: number }>('private/job-lock');
  return Boolean(value && value.expiresAt > Date.now());
}
