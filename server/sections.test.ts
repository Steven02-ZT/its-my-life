import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { digest, randomToken } from './security';
import { parseSectionInput } from './manualUploads';
import handler from '../netlify/functions/uploads';

const fixtures = vi.hoisted(() => ({ entries: new Map<string, unknown>() }));

vi.mock('@netlify/blobs', () => ({
  getStore: () => ({
    get: vi.fn(async (key: string, options?: { type?: string }) => {
      const value = fixtures.entries.get(key);
      if (value === undefined) return null;
      return options?.type === 'json' ? structuredClone(value) : value;
    }),
    set: vi.fn(async (key: string, value: unknown) => { fixtures.entries.set(key, value); return { modified: true }; }),
    setJSON: vi.fn(async (key: string, value: unknown) => { fixtures.entries.set(key, structuredClone(value)); return { modified: true }; }),
    delete: vi.fn(async (key: string) => { fixtures.entries.delete(key); }),
  }),
}));

const origin = 'https://example.test';
let sid: string;
const call = (path: string, init: RequestInit = {}) => handler(new Request(`${origin}/api/uploads${path}`, init));
const authorized = (path: string, body: BodyInit, json = true) => call(path, {
  method: 'POST',
  body,
  headers: {
    cookie: `life_upload_session=${sid}`, origin, 'x-csrf-token': 'test-csrf',
    ...(json ? { 'Content-Type': 'application/json' } : {}),
  },
});
const jpeg = (color: string) => sharp({ create: { width: 40, height: 60, channels: 3, background: color } }).jpeg().toBuffer();

beforeEach(() => {
  fixtures.entries.clear();
  vi.stubEnv('ALBUM_UPLOAD_USERNAME', 'banda');
  vi.stubEnv('ALBUM_UPLOAD_PASSWORD', 'contraseña-larga-de-prueba');
  vi.stubEnv('ALBUM_SECRET', 'test-encryption-key-that-is-long-enough');
  vi.stubEnv('ALBUM_URL', origin);
  vi.stubEnv('CONTEXT', 'production');
  sid = randomToken();
  fixtures.entries.set(`private/upload-sessions/${digest(sid)}`, { username: 'banda', csrf: 'test-csrf', expiresAt: Date.now() + 60_000 });
});
afterEach(() => vi.unstubAllEnvs());

describe('dated sections API', () => {
  it('validates section fields', () => {
    expect(parseSectionInput({ title: '  Concierto  ', date: '2026-03-14', template: 'gira' }))
      .toMatchObject({ title: 'Concierto', date: '2026-03-14', template: 'gira', text: '' });
    expect(() => parseSectionInput({ title: 'x', date: '2026-02-30' })).toThrow('fecha válida');
    expect(() => parseSectionInput({ title: '', date: '2026-02-01' })).toThrow('título');
    expect(() => parseSectionInput({ title: 'x', date: '2026-02-01', template: 'plantilla-rara' })).toThrow('plantilla');
    expect(parseSectionInput({ template: 'auto' }, true)).toEqual({ template: 'auto' });
    expect(parseSectionInput({ template: 'muro' }, true)).toEqual({ template: 'muro' });
    expect(parseSectionInput({ filter: 'sepia', filterAmount: 40 }, true)).toEqual({ filter: 'sepia', filterAmount: 40 });
    expect(() => parseSectionInput({ filter: 'url(evil)' }, true)).toThrow('filtro');
    expect(() => parseSectionInput({ filterAmount: 101 }, true)).toThrow('0 a 100');
    expect(() => parseSectionInput({ filterAmount: 2.5 }, true)).toThrow('0 a 100');
  });

  it('requires a Backstage session to create a date', async () => {
    const response = await call('/sections', { method: 'POST', body: '{}', headers: { origin } });
    expect(response.status).toBe(401);
  });

  it('creates a date, attaches photos, remixes and deletes it with its photos', async () => {
    const created = await authorized('/sections', JSON.stringify({ title: 'Noche en vivo', date: '2026-03-14', template: 'auto', location: 'CDMX' }));
    expect(created.status).toBe(201);
    const { section } = await created.json();
    expect(section).toMatchObject({ title: 'Noche en vivo', template: 'auto', location: 'CDMX', filter: 'revista', filterAmount: 70 });
    expect(section.id).toMatch(/^s-\w{12}$/);

    const form = new FormData();
    form.append('section', section.id);
    form.append('files', new File([await jpeg('#c33')], 'escenario.jpg', { type: 'image/jpeg' }));
    form.append('files', new File([await jpeg('#333')], 'publico.jpg', { type: 'image/jpeg' }));
    const imported = await authorized('/import', form, false);
    expect(imported.status).toBe(201);
    expect(await imported.json()).toMatchObject({ added: 2, duplicates: 0 });

    const gallery = await (await call('/gallery')).json();
    expect(gallery.sections).toHaveLength(1);
    expect(gallery.photos).toHaveLength(2);
    expect(gallery.photos.every((photo: { sectionId: string; date: string; key?: string }) =>
      photo.sectionId === section.id && photo.date === '2026-03-14' && photo.key === undefined)).toBe(true);

    const remixed = await (await authorized(`/sections/${section.id}`, JSON.stringify({ template: 'mosaico', remix: true }))).json();
    expect(remixed.section.template).toBe('mosaico');
    const filtered = await (await authorized(`/sections/${section.id}`, JSON.stringify({ filter: 'noir', filterAmount: 25 }))).json();
    expect(filtered.section).toMatchObject({ filter: 'noir', filterAmount: 25, template: 'mosaico' });
    expect(remixed.section.title).toBe('Noche en vivo');

    const removed = await (await authorized(`/sections/${section.id}/delete`, '{}')).json();
    expect(removed).toEqual({ ok: true, removed: 2 });
    const after = await (await call('/gallery')).json();
    expect(after.sections).toEqual([]);
    expect(after.photos).toEqual([]);
  });

  it('rejects uploads into a missing date', async () => {
    const form = new FormData();
    form.append('section', 's-aaaaaaaaaaaa');
    form.append('files', new File([await jpeg('#c33')], 'x.jpg', { type: 'image/jpeg' }));
    const response = await authorized('/import', form, false);
    expect(response.status).toBe(404);
  });
});
