import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GooglePhotosPicker, PHOTOS_SCOPE, durationMs, isGoogleClientId, type GoogleOAuth } from './googlePhotos';
import { downloadBlob } from './utils';

vi.mock('./utils', async importOriginal => ({
  ...await importOriginal<typeof import('./utils')>(), downloadBlob: vi.fn(),
}));

const clientId = '123456789-example.apps.googleusercontent.com';
type Config = Parameters<GoogleOAuth['initTokenClient']>[0];
let config: Config;
let oauth: GoogleOAuth;
let picker: GooglePhotosPicker;
let fetchMock: ReturnType<typeof vi.fn>;
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });

async function connect() {
  await picker.prepare();
  const pending = picker.connect();
  config.callback({ access_token: 'temporary-test-token', expires_in: 3600, scope: PHOTOS_SCOPE });
  await pending;
}

beforeEach(() => {
  vi.useFakeTimers();
  oauth = {
    initTokenClient: vi.fn(value => { config = value; return { requestAccessToken: vi.fn() }; }),
    hasGrantedAllScopes: vi.fn(() => true), revoke: vi.fn((_token, done) => done()),
  };
  vi.stubGlobal('window', { google: { accounts: { oauth2: oauth } }, setTimeout, clearTimeout });
  fetchMock = vi.fn(async () => json({}));
  vi.stubGlobal('fetch', fetchMock);
  picker = new GooglePhotosPicker(clientId);
});

afterEach(() => { picker.disconnect(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('Google authorization', () => {
  it('obtains a scoped token through GIS without a browser-side code exchange', async () => {
    await connect();
    expect(picker.connected).toBe(true);
    expect(config.client_id).toBe(clientId);
    expect(config.scope).toBe(PHOTOS_SCOPE);
    expect(oauth.hasGrantedAllScopes).toHaveBeenCalledWith(expect.anything(), PHOTOS_SCOPE);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('requires a valid public web client and a prepared library', async () => {
    expect(isGoogleClientId(clientId)).toBe(true);
    expect(isGoogleClientId('your-public-web-client-id.apps.googleusercontent.com')).toBe(false);
    await expect(new GooglePhotosPicker('invalid').prepare()).rejects.toThrow('Client ID');
    await expect(picker.connect()).rejects.toThrow('cargando');
  });

  it.each(['popup_closed', 'popup_failed_to_open'])('handles %s and permits retry', async type => {
    await picker.prepare();
    const first = picker.connect();
    config.error_callback({ type });
    await expect(first).rejects.toThrow(type === 'popup_closed' ? 'Cerraste' : 'emergentes');
    expect(picker.connected).toBe(false);
    await connect();
    expect(picker.connected).toBe(true);
  });

  it('does not claim success when consent was denied', async () => {
    await picker.prepare();
    const pending = picker.connect();
    config.callback({ error: 'access_denied' });
    await expect(pending).rejects.toThrow('No se concedió');
    expect(picker.connected).toBe(false);
  });

  it('rejects partial consent and revokes the unusable token', async () => {
    vi.mocked(oauth.hasGrantedAllScopes).mockReturnValue(false);
    await expect(connect()).rejects.toThrow('Permite seleccionar');
    expect(picker.connected).toBe(false);
    expect(oauth.revoke).toHaveBeenCalledWith('temporary-test-token', expect.any(Function));
  });

  it('expires access and notifies the interface', async () => {
    await connect();
    const changed = vi.fn();
    picker.onChange.addEventListener('change', changed);
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(picker.connected).toBe(false);
    expect(changed).toHaveBeenCalled();
  });

  it('cancels a pending login and ignores a late callback', async () => {
    await picker.prepare();
    const pending = picker.connect();
    picker.disconnect();
    config.callback({ access_token: 'late-token', expires_in: 3600 });
    await expect(pending).rejects.toThrow('cancelada');
    expect(picker.connected).toBe(false);
  });
});

describe('Google Photos selection and downloads', () => {
  beforeEach(connect);

  it('creates a session and returns a link for an explicit user click', async () => {
    fetchMock.mockResolvedValueOnce(json({ id: 'session', pickerUri: 'https://photos.google.com/picker/example' }));
    expect(await picker.openPicker()).toBe('https://photos.google.com/picker/example');
    expect(picker.hasSession).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith('https://photospicker.googleapis.com/v1/sessions', expect.objectContaining({
      method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer temporary-test-token' }),
      body: JSON.stringify({ pickingConfig: { maxItemCount: '50' } }),
    }));
  });

  it('retrieves every page using the Picker mediaFile shape', async () => {
    fetchMock.mockResolvedValueOnce(json({ id: 'session', pickerUri: 'https://photos.google.com/picker/example' }));
    await picker.openPicker();
    fetchMock.mockResolvedValueOnce(json({ id: 'session', mediaItemsSet: true }))
      .mockResolvedValueOnce(json({ mediaItems: [{ id: 'one', type: 'PHOTO', mediaFile: {
        baseUrl: 'https://lh3.googleusercontent.com/test', filename: 'one.jpg', mimeType: 'image/jpeg',
        mediaFileMetadata: { width: 1200 },
      } }], nextPageToken: 'next' }))
      .mockResolvedValueOnce(json({ mediaItems: [{ id: 'two', type: 'VIDEO', mediaFile: {
        baseUrl: 'https://lh3.googleusercontent.com/video', filename: 'two.mp4', mimeType: 'video/mp4',
      } }] }));
    await picker.pollPicker(vi.fn());
    expect(picker.items).toHaveLength(2);
    expect(picker.items[0]).toMatchObject({ filename: 'one.jpg', metadata: { width: 1200 } });
    expect(fetchMock.mock.calls[3][0]).toContain('pageToken=next');
  });

  it('uses Google’s polling interval and cancels waiting on disconnect', async () => {
    fetchMock.mockResolvedValueOnce(json({ id: 'session', pickerUri: 'https://photos.google.com/picker/example',
      pollingConfig: { pollInterval: '7s', timeoutIn: '60s' } }));
    await picker.openPicker();
    fetchMock.mockResolvedValueOnce(json({ id: 'session', mediaItemsSet: false }));
    const pending = picker.pollPicker(vi.fn());
    const assertion = expect(pending).rejects.toThrow('cancelada');
    await vi.advanceTimersByTimeAsync(6999);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    picker.disconnect();
    await assertion;
    expect(picker.isPolling).toBe(false);
  });

  it('invalidates expired authorization on a 401', async () => {
    fetchMock.mockResolvedValueOnce(json({ error: {} }, 401));
    await expect(picker.openPicker()).rejects.toThrow('caducó');
    expect(picker.connected).toBe(false);
  });

  it('stops immediately when Google returns timeoutIn zero', async () => {
    fetchMock.mockResolvedValueOnce(json({ id: 'session', pickerUri: 'https://photos.google.com/picker/example',
      pollingConfig: { timeoutIn: '0s' } }));
    await picker.openPicker();
    await expect(picker.pollPicker(vi.fn())).rejects.toThrow('a tiempo');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(picker.isPolling).toBe(false);
  });

  it('explains API or consent configuration errors on a 403', async () => {
    fetchMock.mockResolvedValueOnce(json({ error: {} }, 403));
    await expect(picker.openPicker()).rejects.toThrow('Habilita Google Photos Picker API');
  });

  it('authenticates thumbnail requests and releases their blob URLs', async () => {
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:preview');
    const revoke = vi.spyOn(URL, 'revokeObjectURL');
    fetchMock.mockResolvedValueOnce(new Response('image bytes'));
    expect(await picker.thumbnail({ id: 'one', filename: 'one.jpg', mimeType: 'image/jpeg', baseUrl: 'https://lh3.googleusercontent.com/one' })).toBe('blob:preview');
    expect(fetchMock).toHaveBeenCalledWith('https://lh3.googleusercontent.com/one=w420-h420-c', expect.objectContaining({
      headers: { Authorization: 'Bearer temporary-test-token' },
    }));
    picker.disconnect();
    expect(create).toHaveBeenCalled();
    expect(revoke).toHaveBeenCalledWith('blob:preview');
  });

  it.each([['image/jpeg', 'PHOTO', 'd'], ['video/mp4', 'VIDEO', 'dv']])('downloads %s with authorization', async (mimeType, type, suffix) => {
    fetchMock.mockResolvedValueOnce(new Response('file bytes'));
    await picker.download({ id: 'one', filename: 'one.file', baseUrl: 'https://lh3.googleusercontent.com/one', mimeType, type });
    expect(fetchMock).toHaveBeenCalledWith(`https://lh3.googleusercontent.com/one=${suffix}`, expect.objectContaining({
      headers: { Authorization: 'Bearer temporary-test-token' },
    }));
    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'one.file');
  });
});

it('parses Google duration strings and falls back for invalid intervals', () => {
  expect(durationMs('3.5s', 1000)).toBe(3500);
  expect(durationMs(undefined, 5000)).toBe(5000);
  expect(durationMs('0s', 5000)).toBe(0);
});
