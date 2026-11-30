import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { mosaic, movie, normalizeImage } from './render';
import { sourceFingerprint } from './worker';

const picture = (color: string) => sharp({ create: { width: 1200, height: 800, channels: 3, background: color } }).jpeg().toBuffer();

describe('real media generation', () => {
  it('renders a downloadable mosaic and vertical poster as real JPEG files', async () => {
    const photos = await Promise.all(['#7d2525', '#e9c54b', '#384b52'].map(picture));
    const cover = await mosaic(photos), poster = await mosaic(photos, true);
    expect(await sharp(cover).metadata()).toMatchObject({ width: 1080, height: 1350, format: 'jpeg' });
    expect(await sharp(poster).metadata()).toMatchObject({ width: 1080, height: 1920, format: 'jpeg' });
  }, 30000);
  it('normalizes previews without exceeding the image bounds', async () => {
    const result = await normalizeImage(await picture('#123456'));
    expect(await sharp(result).metadata()).toMatchObject({ width: 1200, height: 800, format: 'jpeg' });
  });
  it('generates an actual playable MP4 container with ffmpeg', async () => {
    const photos = await Promise.all(['#884533', '#443388'].map(picture));
    const video = await movie(photos);
    expect(video.duration).toBe(5);
    expect(video.bytes.subarray(4, 8).toString()).toBe('ftyp');
    expect(video.bytes.includes(Buffer.from('moov'))).toBe(true);
    expect(video.bytes.byteLength).toBeGreaterThan(1000);
  }, 30000);
  it('deduplicates a source set regardless of listing order and notices changed photos', () => {
    const first = [{ id: 'one', version: 'v1' }, { id: 'two', version: 'v1' }];
    expect(sourceFingerprint(first)).toBe(sourceFingerprint([...first].reverse()));
    expect(sourceFingerprint(first)).not.toBe(sourceFingerprint([{ id: 'one', version: 'v2' }, first[1]]));
  });
});
