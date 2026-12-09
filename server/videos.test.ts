import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { digest, randomToken } from './security';
import { videoPartSize } from './videos';
import { maxRangeBytes } from './videoStream';
import handler from '../netlify/functions/uploads';

const fixtures = vi.hoisted(() => ({ entries: new Map<string, unknown>() }));

vi.mock('@netlify/blobs', () => ({
  getStore: () => ({
    get: vi.fn(async (key: string, options?: { type?: string }) => {
      const value = fixtures.entries.get(key);
      if (value === undefined) return null;
      return options?.type === 'json' ? structuredClone(value) : value;
    }),
    getMetadata: vi.fn(async (key: string) => fixtures.entries.has(key) ? { etag: 'x', metadata: {} } : null),
    set: vi.fn(async (key: string, value: unknown) => { fixtures.entries.set(key, value); return { modified: true }; }),
    setJSON: vi.fn(async (key: string, value: unknown) => { fixtures.entries.set(key, structuredClone(value)); return { modified: true }; }),
    delete: vi.fn(async (key: string) => { fixtures.entries.delete(key); }),
  }),
}));

const origin = 'https://example.test';
let sid: string;
const call = (path: string, init: RequestInit = {}) => handler(new Request(`${origin}/api/uploads${path}`, init));
const post = (path: string, body: BodyInit, json = true) => call(path, {
  method: 'POST',
  body,
  headers: {
    cookie: `life_upload_session=${sid}`, origin, 'x-csrf-token': 'test-csrf',
    'Content-Type': json ? 'application/json' : 'application/octet-stream',
  },
});

beforeEach(() => {
  fixtures.entries.clear();
  vi.stubEnv('ALBUM_UPLOAD_USERNAME', 'banda');
  vi.stubEnv('ALBUM_UPLOAD_PASSWORD', 'contraseña-larga-de-prueba');
  vi.stubEnv('ALBUM_SECRET', 'test-encryption-key-that-is-long-enough');
  vi.stubEnv('ALBUM_URL', origin);
  vi.stubEnv('CONTEXT', 'production');
  // Finishing an upload asks the background function for the light copy.
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 202 })));
  sid = randomToken();
  fixtures.entries.set(`private/upload-sessions/${digest(sid)}`, { username: 'banda', csrf: 'test-csrf', expiresAt: Date.now() + 60_000 });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('video uploads', () => {
  it('uploads a video in parts, serves it by ranges and deletes it', async () => {
    const { section } = await (await post('/sections', JSON.stringify({ title: 'Concierto', date: '2026-11-27', template: 'cine' }))).json();
    expect(section.template).toBe('cine');

    // A fake clip a bit bigger than one part, with a recognizable byte pattern.
    const size = videoPartSize + 1000;
    const clip = new Uint8Array(size).map((_, index) => index % 251);
    const started = await post('/videos', JSON.stringify({ section: section.id, name: 'noche.mp4', type: 'video/mp4', size, title: 'El primer acorde' }));
    expect(started.status).toBe(201);
    const { id, parts, partSize } = await started.json();
    expect(parts).toBe(2);

    const early = await post(`/videos/${id}/finish`, '{}');
    expect(early.status).toBe(409);

    expect((await post(`/videos/${id}/part/0`, clip.slice(0, 10), false)).status).toBe(400);
    for (let index = parts - 1; index >= 0; index--) {
      const response = await post(`/videos/${id}/part/${index}`, clip.slice(index * partSize, (index + 1) * partSize), false);
      expect(response.status).toBe(200);
    }
    const poster = await sharp({ create: { width: 64, height: 36, channels: 3, background: '#c33' } }).jpeg().toBuffer();
    expect((await post(`/videos/${id}/poster`, poster, false)).status).toBe(200);

    const finished = await post(`/videos/${id}/finish`, JSON.stringify({ duration: 12.34, width: 1080, height: 1920 }));
    expect(finished.status).toBe(201);
    expect((await finished.json()).video).toMatchObject({ kind: 'video', title: 'El primer acorde', date: '2026-11-27', duration: 12.3, width: 1080 });

    const gallery = await (await call('/gallery')).json();
    expect(gallery.photos).toHaveLength(1);
    expect(gallery.photos[0]).toMatchObject({ kind: 'video', url: `/api/uploads/media/${id}`, poster: `/api/uploads/poster/${id}` });
    expect(gallery.photos[0].parts).toBeUndefined();

    // A range across the part boundary comes back stitched together.
    const across = await call(`/media/${id}`, { headers: { range: `bytes=${partSize - 5}-${partSize + 4}` } });
    expect(across.status).toBe(206);
    expect(across.headers.get('content-range')).toBe(`bytes ${partSize - 5}-${partSize + 4}/${size}`);
    expect([...new Uint8Array(await across.arrayBuffer())]).toEqual([...clip.slice(partSize - 5, partSize + 5)]);

    // Open-ended requests are capped so the response fits a function.
    const open = await call(`/media/${id}`, { headers: { range: 'bytes=0-' } });
    expect(Number(open.headers.get('content-length'))).toBe(maxRangeBytes);
    expect((await call(`/poster/${id}`)).headers.get('content-type')).toBe('image/jpeg');

    expect((await post(`/delete/${id}`, '{}')).status).toBe(200);
    expect([...fixtures.entries.keys()].some(key => key.startsWith('public/videos/'))).toBe(false);
  });

  it('rejects unsupported or oversized videos and needs a session', async () => {
    const { section } = await (await post('/sections', JSON.stringify({ title: 'Concierto', date: '2026-11-27' }))).json();
    const start = (body: object) => post('/videos', JSON.stringify({ section: section.id, name: 'x', ...body }));
    expect((await start({ type: 'video/x-msvideo', size: 10 })).status).toBe(400);
    expect((await start({ type: 'video/mp4', size: 301 * 1024 * 1024 })).status).toBe(413);
    expect((await post('/videos', JSON.stringify({ section: 's-000000000000', type: 'video/mp4', size: 10 }))).status).toBe(404);
    const anonymous = await call('/videos', { method: 'POST', body: '{}', headers: { origin } });
    expect(anonymous.status).toBe(401);
  });

  it('adds a poster later and removes a section with its videos', async () => {
    const { section } = await (await post('/sections', JSON.stringify({ title: 'Concierto', date: '2026-11-27' }))).json();
    const { id } = await (await post('/videos', JSON.stringify({ section: section.id, name: 'a.webm', type: 'video/webm', size: 10 }))).json();
    await post(`/videos/${id}/part/0`, new Uint8Array(10), false);
    await post(`/videos/${id}/finish`, '{}');
    // Captions and texts can be edited after the upload, only for media of that date.
    const edited = await post(`/sections/${section.id}`, JSON.stringify({ title: 'Concierto editado', captions: { [id]: 'El primer acorde' } }));
    expect(edited.status).toBe(200);
    const after = await (await call('/gallery')).json();
    expect(after.photos[0].title).toBe('El primer acorde');
    expect(after.sections[0].title).toBe('Concierto editado');
    expect((await post(`/sections/${section.id}`, JSON.stringify({ captions: { ['e'.repeat(64)]: 'x' } }))).status).toBe(404);
    expect((await post(`/sections/${section.id}`, JSON.stringify({ captions: { [id]: 'x'.repeat(141) } }))).status).toBe(400);
    expect((await post(`/sections/${section.id}`, JSON.stringify({ captions: { [id]: '' } }))).status).toBe(200);
    expect((await (await call('/gallery')).json()).photos[0].title).toBe('A');

    // Uploaded without a poster: the gallery must not send `poster: false`, and one can be added later.
    const listed = (await (await call('/gallery')).json()).photos[0];
    expect('poster' in listed).toBe(false);
    const poster = await sharp({ create: { width: 32, height: 18, channels: 3, background: '#123' } }).jpeg().toBuffer();
    expect((await post(`/videos/${id}/poster`, poster, false)).status).toBe(200);
    expect((await (await call('/gallery')).json()).photos[0].poster).toBe(`/api/uploads/poster/${id}`);
    expect((await call(`/poster/${id}`)).status).toBe(200);
    expect((await post(`/videos/${'f'.repeat(64)}/poster`, poster, false)).status).toBe(404);

    const removed = await (await post(`/sections/${section.id}/delete`, '{}')).json();
    expect(removed.removed).toBe(1);
    expect([...fixtures.entries.keys()].some(key => key.startsWith('public/videos/'))).toBe(false);
  });
});
