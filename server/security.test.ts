import { afterEach, describe, expect, it, vi } from 'vitest';
import { byteRange, cookieHeader, decrypt, encrypt, folderIdFrom, internalSignature, verifyInternal, verifyMutation } from './security';

afterEach(() => vi.useRealTimers());

describe('credential protection', () => {
  it('authenticates encrypted credentials and rejects a changed value or key', () => {
    const encrypted = encrypt({ refreshToken: 'test-only-token' }, 'a'.repeat(32));
    expect(encrypted).not.toContain('test-only-token');
    expect(decrypt(encrypted, 'a'.repeat(32))).toEqual({ refreshToken: 'test-only-token' });
    expect(() => decrypt(encrypted, 'b'.repeat(32))).toThrow();
    const bytes = Buffer.from(encrypted, 'base64url'); bytes[30] ^= 1;
    expect(() => decrypt(bytes.toString('base64url'), 'a'.repeat(32))).toThrow();
  });

  it('uses HttpOnly, Secure, SameSite cookies in production', () => {
    expect(cookieHeader('life_session', 'value', 10, 'https://example.test')).toContain('HttpOnly; SameSite=Lax; Path=/; Max-Age=10; Secure');
    expect(cookieHeader('life_session', 'value', 10, 'http://localhost:8888')).not.toContain('; Secure');
  });

  it('rejects cross-site mutations even with a correct CSRF token', () => {
    const req = new Request('https://example.test/api/album/sync', { method: 'POST', headers: { origin: 'https://attacker.test', 'x-csrf-token': 'valid' } });
    expect(() => verifyMutation(req, 'https://example.test', 'valid')).toThrow('solicitud');
  });

  it('rejects absent CSRF tokens and accepts a matching same-origin POST', () => {
    expect(() => verifyMutation(new Request('https://example.test', { method: 'POST', headers: { origin: 'https://example.test' } }), 'https://example.test', 'valid')).toThrow();
    expect(() => verifyMutation(new Request('https://example.test', { method: 'POST', headers: { origin: 'https://example.test', 'x-csrf-token': 'valid' } }), 'https://example.test', 'valid')).not.toThrow();
  });

  it('accepts signed background triggers only for a short time window', () => {
    vi.useFakeTimers(); vi.setSystemTime(1_800_000_000_000);
    const timestamp = String(Date.now()), secret = 'server-secret';
    const req = new Request('https://example.test', { method: 'POST', headers: { 'x-album-time': timestamp, 'x-album-signature': internalSignature(timestamp, secret) } });
    expect(verifyInternal(req, secret)).toBe(true);
    expect(verifyInternal(req, 'wrong')).toBe(false);
    vi.advanceTimersByTime(61_000);
    expect(verifyInternal(req, secret)).toBe(false);
  });
});

describe('folder and media boundaries', () => {
  it('accepts folder IDs and official Drive folder links', () => {
    expect(folderIdFrom('https://drive.google.com/drive/u/0/folders/abc123456789?usp=sharing')).toBe('abc123456789');
    expect(folderIdFrom('abc123456789')).toBe('abc123456789');
  });
  it.each(['https://evil.test/drive/folders/abc123456789', "abc123456789' or trashed=false", 'https://drive.google.com/file/d/abc123456789/view', '../private/token'])('rejects an invalid folder input: %s', value => {
    expect(() => folderIdFrom(value)).toThrow();
  });
  it('supports video byte ranges, open ranges and suffix ranges', () => {
    expect(byteRange('bytes=0-9', 100)).toEqual({ start: 0, end: 9 });
    expect(byteRange('bytes=90-', 100)).toEqual({ start: 90, end: 99 });
    expect(byteRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 });
    expect(byteRange(null, 100)).toBeNull();
  });
  it.each(['bytes=100-200', 'bytes=10-2', 'bytes=0-1,5-6', 'bytes=-0'])('rejects a malformed or out-of-bounds range: %s', value => {
    expect(() => byteRange(value, 100)).toThrow();
  });
});
