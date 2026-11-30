import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyAlbum, type AlbumState } from './types';
import { syncAndRender } from './worker';

const fixture = vi.hoisted(() => ({ album: {} as AlbumState, files: [] as Record<string, string>[], blobs: new Map<string, ArrayBuffer>(), grant: true, locked: false, interrupted: false }));
const render = vi.hoisted(() => ({ mosaic: vi.fn(async () => Buffer.from('jpeg')), movie: vi.fn(async () => ({ bytes: Buffer.from('mp4'), duration: 7.5 })) }));

vi.mock('./render', () => ({ ...render, normalizeImage: async (value: Buffer) => value }));
vi.mock('./storage', () => ({
  getAlbum: async () => structuredClone(fixture.album), setAlbum: async (value: AlbumState) => { fixture.album = structuredClone(value); },
  getGrant: async () => fixture.grant ? { email: 'owner@example.test', refreshToken: 'test' } : null,
  acquireLock: async () => !fixture.locked, releaseLock: vi.fn(async () => undefined),
  setBytes: async (key: string, value: Buffer) => { fixture.blobs.set(key, Uint8Array.from(value).buffer); },
  store: () => ({ get: async (key: string) => fixture.blobs.get(key) ?? null, delete: async (key: string) => { fixture.blobs.delete(key); } }),
}));
vi.mock('./drive', () => ({ DriveClient: class {
  async folder(id: string) { return { id, name: 'Our folder', url: `https://drive.google.com/drive/folders/${id}` }; }
  async list() { return { files: fixture.files, limited: false }; }
  async image() {
    if (fixture.interrupted) { fixture.grant = false; fixture.album = { ...emptyAlbum(), revision: 1 }; }
    return Buffer.from('preview');
  }
} }));

beforeEach(() => {
  fixture.album = { ...emptyAlbum(), folder: { id: 'folder-123456', name: 'Our folder', url: '' } };
  fixture.files = ['one', 'two', 'three'].map(id => ({ id, name: `${id}.jpg`, mimeType: 'image/jpeg', modifiedTime: '2026-01-01T00:00:00Z', createdTime: '2026-01-01T00:00:00Z', md5Checksum: id }));
  fixture.blobs.clear(); fixture.grant = true; fixture.locked = false; fixture.interrupted = false;
  render.mosaic.mockClear(); render.movie.mockClear();
});

describe('unattended Drive synchronization', () => {
  it('imports photos and produces all three real creation types', async () => {
    await syncAndRender();
    expect(fixture.album.photos).toHaveLength(3);
    expect(fixture.album.creations.map(item => item.kind)).toEqual(['mosaic', 'poster', 'video']);
    expect(fixture.album.job?.phase).toBe('ready');
    expect(render.mosaic).toHaveBeenCalledTimes(2); expect(render.movie).toHaveBeenCalledTimes(1);
  });
  it('does not regenerate unchanged source photos on every scheduled check', async () => {
    await syncAndRender(); await syncAndRender();
    expect(fixture.album.creations).toHaveLength(3); expect(render.movie).toHaveBeenCalledTimes(1);
  });
  it('regenerates when a photo changes and discards its previous thumbnail', async () => {
    await syncAndRender();
    const previous = fixture.album.photos.find(photo => photo.id === 'one')!.thumbnailKey;
    fixture.files[0].md5Checksum = 'replacement';
    await syncAndRender();
    expect(render.movie).toHaveBeenCalledTimes(2); expect(fixture.album.creations).toHaveLength(6);
    expect(fixture.blobs.has(previous)).toBe(false);
  });
  it('removes cached photos and derivative creations when a source leaves the folder', async () => {
    await syncAndRender();
    const key = fixture.album.photos.find(photo => photo.id === 'one')!.thumbnailKey;
    fixture.files = fixture.files.filter(file => file.id !== 'one');
    await syncAndRender();
    expect(fixture.album.photos).toHaveLength(2);
    expect(fixture.album.creations.every(creation => !creation.sourceIds.includes('one'))).toBe(true);
    expect(fixture.blobs.has(key)).toBe(false);
  });
  it('does not publish or retain media produced after a disconnect', async () => {
    fixture.interrupted = true;
    await syncAndRender();
    expect(fixture.album.revision).toBe(1); expect(fixture.album.photos).toHaveLength(0);
    expect(fixture.album.creations).toHaveLength(0); expect(fixture.blobs.size).toBe(0);
  });
  it('prevents a second worker from generating the same album concurrently', async () => {
    fixture.locked = true;
    await syncAndRender();
    expect(render.mosaic).not.toHaveBeenCalled(); expect(fixture.album.photos).toHaveLength(0);
  });
});
