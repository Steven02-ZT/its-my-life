import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ffmpegPath from 'ffmpeg-static';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { digest, randomToken } from './security';
import { buildPreview, markPreview } from './previews';
import { albumKey, type ManualAlbum } from './manualUploads';
import handler from '../netlify/functions/uploads';

const fixtures = vi.hoisted(() => ({ entries: new Map<string, unknown>(), etags: new Map<string, number>() }));

vi.mock('@netlify/blobs', () => ({
  getStore: () => {
    const bump = (key: string) => fixtures.etags.set(key, (fixtures.etags.get(key) ?? 0) + 1);
    return {
      get: vi.fn(async (key: string, options?: { type?: string }) => {
        const value = fixtures.entries.get(key);
        if (value === undefined) return null;
        return options?.type === 'json' ? structuredClone(value) : value;
      }),
      getWithMetadata: vi.fn(async (key: string) => fixtures.entries.has(key)
        ? { data: structuredClone(fixtures.entries.get(key)), etag: String(fixtures.etags.get(key) ?? 0), metadata: {} } : null),
      getMetadata: vi.fn(async (key: string) => fixtures.entries.has(key) ? { etag: 'x', metadata: {} } : null),
      set: vi.fn(async (key: string, value: unknown) => { fixtures.entries.set(key, value); bump(key); return { modified: true }; }),
      setJSON: vi.fn(async (key: string, value: unknown, options?: { onlyIfMatch?: string; onlyIfNew?: boolean }) => {
        if (options?.onlyIfMatch !== undefined && options.onlyIfMatch !== String(fixtures.etags.get(key) ?? 0)) return { modified: false };
        if (options?.onlyIfNew && fixtures.entries.has(key)) return { modified: false };
        fixtures.entries.set(key, structuredClone(value)); bump(key); return { modified: true };
      }),
      delete: vi.fn(async (key: string) => { fixtures.entries.delete(key); }),
    };
  },
}));

const origin = 'https://example.test';
let sid: string;
const queued: string[] = [];
const call = (path: string, init: RequestInit = {}) => handler(new Request(`${origin}/api/uploads${path}`, init));
const post = (path: string, body: BodyInit, json = true) => call(path, {
  method: 'POST', body,
  headers: { cookie: `life_upload_session=${sid}`, origin, 'x-csrf-token': 'test-csrf', 'Content-Type': json ? 'application/json' : 'application/octet-stream' },
});

beforeEach(() => {
  fixtures.entries.clear();
  fixtures.etags.clear();
  queued.length = 0;
  vi.stubEnv('ALBUM_UPLOAD_USERNAME', 'banda');
  vi.stubEnv('ALBUM_UPLOAD_PASSWORD', 'contraseña-larga-de-prueba');
  vi.stubEnv('ALBUM_SECRET', 'test-encryption-key-that-is-long-enough');
  vi.stubEnv('ALBUM_URL', origin);
  vi.stubEnv('CONTEXT', 'production');
  // The background function is only "called": record it, as Netlify would answer 202.
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    expect(url).toBe(`${origin}/api/internal/video-preview`);
    expect(new Headers(init.headers).get('x-album-signature')).toMatch(/^[\w-]+$/);
    queued.push(JSON.parse(String(init.body)).id);
    return new Response(null, { status: 202 });
  }));
  sid = randomToken();
  fixtures.entries.set(`private/upload-sessions/${digest(sid)}`, { username: 'banda', csrf: 'test-csrf', expiresAt: Date.now() + 60_000 });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

/** Uploads `bytes` as a video of a new date and returns its id. */
async function upload(bytes: Uint8Array): Promise<string> {
  const { section } = await (await post('/sections', JSON.stringify({ title: 'Concierto', date: '2026-11-27', template: 'polaroids' }))).json();
  const { id, partSize, parts } = await (await post('/videos', JSON.stringify({ section: section.id, name: 'noche.mov', type: 'video/quicktime', size: bytes.byteLength }))).json();
  for (let index = 0; index < parts; index++) await post(`/videos/${id}/part/${index}`, bytes.slice(index * partSize, (index + 1) * partSize), false);
  expect((await post(`/videos/${id}/finish`, '{}')).status).toBe(201);
  return id;
}

describe('light video copies', () => {
  it('builds a small silent copy of a tall video and the layouts get it', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'preview-test-'));
    try {
      // A portrait clip with sound, like a phone video.
      const source = join(directory, 'source.mp4');
      execFileSync(ffmpegPath!, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=720x1280:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=440',
        '-t', '2', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest', source]);
      const id = await upload(new Uint8Array(readFileSync(source)));
      // Finishing the upload asks for the copy, and the gallery has none yet.
      expect(queued).toEqual([id]);
      let gallery = await (await call('/gallery')).json();
      expect('clip' in gallery.photos[0]).toBe(false);
      expect('previewQueuedAt' in gallery.photos[0]).toBe(false);
      expect((await call(`/preview/${id}`)).status).toBe(404);

      await buildPreview(id);
      gallery = await (await call('/gallery')).json();
      expect(gallery.photos[0].clip).toBe(`/api/uploads/preview/${id}`);

      const response = await call(`/preview/${id}`, { headers: { range: 'bytes=0-' } });
      expect(response.status).toBe(206);
      expect(response.headers.get('content-type')).toBe('video/mp4');
      const copy = join(directory, 'copy.mp4');
      writeFileSync(copy, new Uint8Array(await response.arrayBuffer()));
      let probe = '';
      try { execFileSync(ffmpegPath!, ['-hide_banner', '-i', copy], { stdio: 'pipe' }); } catch (error) { probe = String((error as { stderr: Buffer }).stderr); }
      expect(probe).toMatch(/Video: h264.*480x852/);
      expect(probe).not.toMatch(/Audio:/);

      // Deleting the video also deletes its copy.
      expect((await post(`/delete/${id}`, '{}')).status).toBe(200);
      expect([...fixtures.entries.keys()].some(key => key.startsWith('public/videos/'))).toBe(false);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 60_000);

  it('lets Backstage ask for missing copies once, not on every visit', async () => {
    const id = await upload(new Uint8Array(10));
    // Just queued by the upload itself: asking again does nothing for a while.
    expect(await (await post(`/videos/${id}/preview`, '{}')).json()).toEqual({ queued: false, ready: false });
    // A video from before copies existed (never queued) is queued.
    const album = fixtures.entries.get(albumKey) as ManualAlbum;
    delete album.photos[0].previewQueuedAt;
    const asked = await post(`/videos/${id}/preview`, '{}');
    expect(asked.status).toBe(202);
    expect(await asked.json()).toEqual({ queued: true, ready: false });
    expect(queued).toEqual([id, id]);
    expect((await post(`/videos/${'e'.repeat(64)}/preview`, '{}')).status).toBe(404);
    expect((await call(`/videos/${id}/preview`, { method: 'POST', body: '{}', headers: { origin } })).status).toBe(401);
  });

  it('records copies that finish at the same time without losing any', async () => {
    const first = await upload(new Uint8Array(10)), second = await upload(new Uint8Array(12));
    await Promise.all([markPreview(first), markPreview(second)]);
    const gallery = await (await call('/gallery')).json();
    expect(gallery.photos.map((photo: { clip?: string }) => Boolean(photo.clip))).toEqual([true, true]);
  });
});
