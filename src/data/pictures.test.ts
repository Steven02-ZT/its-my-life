import { describe, expect, it } from 'vitest';
import { buildPictureMemories, monthFromPicturePath, strictDate, titleFromFilename } from './pictures';

describe('GitHub picture import', () => {
  it('recognizes nested and flat monthly folders', () => {
    expect(monthFromPicturePath('/pictures/2026/12/photo.jpg')).toBe('2026-12');
    expect(monthFromPicturePath('/pictures/2026-12/photo.jpg')).toBe('2026-12');
    expect(monthFromPicturePath('/pictures/2026/13/photo.jpg')).toBeNull();
    expect(monthFromPicturePath('/pictures/random/photo.jpg')).toBeNull();
  });

  it('rejects invalid calendar dates', () => {
    expect(strictDate('2026-02-28')).toBe('2026-02-28');
    expect(strictDate('2026-02-30')).toBeNull();
  });

  it('creates readable titles from filenames', () => {
    expect(titleFromFilename('/pictures/2026/12/2026-12-03_noche-en-casa.jpg')).toBe('Noche En Casa');
  });

  it('uses month as fallback and applies optional metadata', () => {
    const memories = buildPictureMemories(
      [['/pictures/2026/12/cover.jpg', '/assets/cover.hash.jpg']],
      [['/pictures/2026/12/cover.json', {
        title: 'Nuestro diciembre',
        date: '2026-12-03',
        chapter: 'hogar',
        caption: 'La casa también hizo ruido.',
      }]],
    );
    expect(memories).toMatchObject([{
      id: 'picture-2026-12-cover',
      title: 'Nuestro diciembre',
      date: '2026-12-03',
      chapter: 'hogar',
      demo: false,
    }]);
  });

  it('ignores files outside a supported monthly path without metadata', () => {
    expect(buildPictureMemories([['/pictures/photo.jpg', '/photo.jpg']])).toEqual([]);
  });
});
