import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { digest, randomToken } from './security';
import { emptyAlbum } from './types';
import handler from '../netlify/functions/album';

const fixtures = vi.hoisted(() => ({ entries: new Map<string, unknown>(), counter: 0, claims: { email: 'owner@example.test', email_verified: true }, tokenCalls: 0 }));

vi.mock('@netlify/blobs', () => ({
  getStore: () => ({
    get: vi.fn(async (key: string, options?: { type?: string }) => {
      const value = fixtures.entries.get(key);
      if (value === undefined) return null;
      if (options?.type === 'arrayBuffer') return value instanceof ArrayBuffer ? value : new TextEncoder().encode(String(value)).buffer;
      return value;
    }),
    set: vi.fn(async (key: string, value: unknown) => { fixtures.entries.set(key, value); return { modified: true }; }),
    setJSON: vi.fn(async (key: string, value: unknown) => { fixtures.entries.set(key, structuredClone(value)); return { modified: true }; }),
    delete: vi.fn(async (key: string) => { fixtures.entries.delete(key); }),
    getWithMetadata: vi.fn(async (key: string) => fixtures.entries.has(key) ? { data: fixtures.entries.get(key), etag: String(fixtures.counter) } : null),
  }),
}));

vi.mock('google-auth-library', () => ({
  CodeChallengeMethod: { S256: 'S256' },
  OAuth2Client: class {
    generateAuthUrl(options: Record<string, string>) { return 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams(options).toString(); }
    async getToken() { fixtures.tokenCalls++; return { tokens: { id_token: 'test-only-id-token', refresh_token: 'test-only-refresh', scope: 'openid email https://www.googleapis.com/auth/drive.readonly' } }; }
    async verifyIdToken() { return { getPayload: () => fixtures.claims }; }
    async revokeToken() { return {}; }
  },
}));

const origin = 'https://example.test';
let sid: string;
const req = (path: string, options: RequestInit = {}) => new Request(`${origin}/api/album${path}`, options);
const authorized = (path: string, method = 'GET', body?: unknown) => req(path, { method, headers: { cookie: `life_session=${sid}`, origin, 'x-csrf-token': 'test-csrf', 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });

beforeEach(() => {
  fixtures.entries.clear(); fixtures.tokenCalls = 0; fixtures.claims = { email: 'owner@example.test', email_verified: true };
  vi.stubEnv('GOOGLE_CLIENT_ID', '123456789-test.apps.googleusercontent.com'); vi.stubEnv('GOOGLE_CLIENT_SECRET', 'test-client-secret');
  vi.stubEnv('ALBUM_OWNER_EMAIL', 'owner@example.test'); vi.stubEnv('ALBUM_SECRET', 'test-encryption-key-that-is-long-enough');
  vi.stubEnv('ALBUM_URL', origin); vi.stubEnv('ALBUM_VIEWER_EMAILS', 'partner@example.test'); vi.stubEnv('CONTEXT', 'production');
  sid = randomToken();
  fixtures.entries.set(`private/sessions/${digest(sid)}`, { email: 'owner@example.test', csrf: 'test-csrf', expiresAt: Date.now() + 60_000 });
});
afterEach(() => vi.unstubAllEnvs());

describe('private album API', () => {
  it('shows configuration readiness without exposing secrets or account details', async () => {
    const response = await handler(req('/status'));
    const body = await response.json();
    expect(body.configured).toBe(true); expect(body.authenticated).toBe(false);
    expect(JSON.stringify(body)).not.toContain('test-client-secret');
    expect(JSON.stringify(body)).not.toContain('owner@example.test');
  });
  it('reports missing server variables accurately', async () => {
    vi.stubEnv('GOOGLE_CLIENT_SECRET', '');
    const body = await (await handler(req('/status'))).json();
    expect(body.configured).toBe(false); expect(body.missing).toContain('GOOGLE_CLIENT_SECRET');
  });
  it.each(['/gallery', '/media/photo/private-id', '/media/creation/private-video'])('requires a session for %s', async path => {
    const response = await handler(req(path));
    expect(response.status).toBe(401);
    expect(await response.text()).not.toContain('private/grant');
  });
  it('never proxies arbitrary Drive or credential keys', async () => {
    expect((await handler(authorized('/media/photo/../../private/grant'))).status).toBe(404);
    expect((await handler(authorized('/media/photo/not-in-album'))).status).toBe(404);
  });
  it('returns an authenticated gallery without private blob keys', async () => {
    fixtures.entries.set('album', { ...emptyAlbum(), photos: [{ id: 'one', name: 'Our photo.jpg', date: '', mimeType: 'image/jpeg', version: 'v', thumbnailKey: 'assets/secret-key' }] });
    const response = await handler(authorized('/gallery'));
    const body = await response.json();
    expect(body.photos[0].url).toBe('/api/album/media/photo/one');
    expect(JSON.stringify(body)).not.toContain('assets/secret-key');
    expect(response.headers.get('cache-control')).toBe('no-store');
  });
  it('rejects mutations from a different origin', async () => {
    const request = req('/automatic', { method: 'POST', headers: { cookie: `life_session=${sid}`, origin: 'https://evil.test', 'x-csrf-token': 'test-csrf' }, body: JSON.stringify({ enabled: false }) });
    expect((await handler(request)).status).toBe(403);
  });
  it('allows the partner to read but not change the folder or connection', async () => {
    fixtures.entries.set(`private/sessions/${digest(sid)}`, { email: 'partner@example.test', csrf: 'test-csrf', expiresAt: Date.now() + 60_000 });
    expect((await handler(authorized('/gallery'))).status).toBe(200);
    expect((await handler(authorized('/folder', 'POST', { folder: 'abcdefghijk' }))).status).toBe(403);
  });
  it('serves video ranges privately with correct headers', async () => {
    fixtures.entries.set('album', { ...emptyAlbum(), creations: [{ id: 'video', key: 'assets/video', kind: 'video', mimeType: 'video/mp4' }] });
    fixtures.entries.set('assets/video', new TextEncoder().encode('0123456789').buffer);
    const request = authorized('/media/creation/video'); request.headers.set('range', 'bytes=2-5');
    const response = await handler(request);
    expect(response.status).toBe(206); expect(await response.text()).toBe('2345');
    expect(response.headers.get('content-range')).toBe('bytes 2-5/10');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
  });
  it('terminates a session on logout without stopping unattended Drive access', async () => {
    const response = await handler(authorized('/auth/logout', 'POST', {}));
    expect(response.status).toBe(200); expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
    expect((await handler(authorized('/gallery'))).status).toBe(401);
  });
});

describe('Google server authorization', () => {
  async function start() {
    const response = await handler(req('/auth/start'));
    const url = new URL(response.headers.get('location')!);
    const state = url.searchParams.get('state')!;
    return { response, url, state, cookie: `life_oauth=${state}` };
  }
  it('uses PKCE, exact callback and an HttpOnly state cookie', async () => {
    const { response, url } = await start();
    expect(response.status).toBe(302); expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('redirect_uri')).toBe(`${origin}/api/album/oauth/callback`);
    expect(url.searchParams.get('scope')).not.toContain('drive.readonly');
    expect(response.headers.get('set-cookie')).toContain('HttpOnly');
  });
  it('rejects a mismatched OAuth state before exchanging any code', async () => {
    const { state } = await start();
    const response = await handler(req(`/oauth/callback?code=one&state=${state}`, { headers: { cookie: 'life_oauth=wrong' } }));
    expect(response.status).toBe(400); expect(fixtures.tokenCalls).toBe(0);
  });
  it('consumes state exactly once and creates a private session for the owner', async () => {
    const { state, cookie } = await start();
    const request = () => req(`/oauth/callback?code=one&state=${state}`, { headers: { cookie } });
    const response = await handler(request());
    expect(response.status).toBe(302); expect(response.headers.get('location')).toBe(`${origin}/#album`);
    expect(response.headers.get('set-cookie')).toContain('life_session=');
    expect((await handler(request())).status).toBe(400);
  });
  it('refuses an unauthorized Google account after verifying its identity', async () => {
    fixtures.claims.email = 'stranger@example.test';
    const { state, cookie } = await start();
    const response = await handler(req(`/oauth/callback?code=one&state=${state}`, { headers: { cookie } }));
    expect(response.status).toBe(403);
  });
  it('refuses an unverified email even if it matches the owner', async () => {
    fixtures.claims.email_verified = false;
    const { state, cookie } = await start();
    expect((await handler(req(`/oauth/callback?code=one&state=${state}`, { headers: { cookie } }))).status).toBe(403);
  });
});
