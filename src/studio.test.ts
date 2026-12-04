import { afterEach, describe, expect, it, vi } from 'vitest';
import { demoMemories } from './data/memories';
import { archiveMemories, fetchManualPhotos } from './manualGallery';
import { directionForMonth, monthlyIssues } from './visualDirector';

const id = 'a'.repeat(64);
const photo = { id, title: 'En el ensayo', date: '2026-01-17', url: `/api/uploads/media/${id}` };

afterEach(() => vi.unstubAllGlobals());

describe('editorial archive', () => {
  it('merges real sources without demos and picks the newest captured photo', () => {
    const repositoryPhoto = { ...demoMemories[0], id: 'picture-local', date: '2026-02-01', demo: false };
    const archive = archiveMemories([...demoMemories, repositoryPhoto], [photo]);
    expect(archive.map(({ id }) => id)).toEqual(['picture-local', `upload-${id}`]);
    expect(archive[1]).toMatchObject({ date: photo.date, image: photo.url, demo: false });
    expect(archiveMemories(demoMemories, [])).toHaveLength(demoMemories.length);
  });

  it('groups photos by year and month without changing a chapter direction when a photo is added', () => {
    const older = { ...demoMemories[0], id: 'old', date: '2025-01-31' };
    const next = { ...photo, id: 'b'.repeat(64), date: '2026-01-31' };
    const before = monthlyIssues(archiveMemories([], [photo]));
    const after = monthlyIssues(archiveMemories([{ ...older, demo: false }], [photo, next]));
    expect(after.map(issue => issue.month)).toEqual(['2026-01', '2025-01']);
    expect(after[0].items.map(item => item.date)).toEqual([next.date, photo.date]);
    expect(after[0].direction).toBe(before[0].direction);
    expect(directionForMonth('2025-12').layout).not.toBe(directionForMonth('2026-01').layout);
  });
});

describe('public gallery', () => {
  it('accepts media from Backstage and treats standalone Vite HTML as no uploads', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(Response.json({ photos: [photo] }))
      .mockResolvedValueOnce(new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html' } })));
    await expect(fetchManualPhotos()).resolves.toEqual([photo]);
    await expect(fetchManualPhotos()).resolves.toEqual([]);
  });

  it.each([{ url: 'https://other.example/photo' }, { date: '2026-02-31' }])(
    'rejects malformed server data: %o',
    async invalid => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ photos: [{ ...photo, ...invalid }] })));
      await expect(fetchManualPhotos()).rejects.toThrow('álbum no válido');
    },
  );
});
