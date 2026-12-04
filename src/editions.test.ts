import { afterEach, describe, expect, it, vi } from 'vitest';
import { demoMemories } from './data/memories';
import { archiveMemories, fetchGallery, fetchManualPhotos, type Section } from './manualGallery';
import { buildEditions, resolveTemplate, templateWeights } from './editions';
import { batches } from './backstage';

const id = 'a'.repeat(64);
const photo = { id, title: 'En el ensayo', date: '2026-01-17', url: `/api/uploads/media/${id}` };
const section: Section = {
  id: 's-abcdefghijkl', title: 'Noche en vivo', date: '2026-03-14', kicker: 'En vivo', text: 'Sudor y luces.',
  location: 'CDMX', template: 'auto', seed: 42, createdAt: '2026-03-15T00:00:00Z',
};
const sectionPhoto = (n: number) => ({ id: String(n).repeat(64).slice(0, 64), title: `Foto ${n}`, date: '2026-03-14', url: '', sectionId: section.id });

afterEach(() => vi.unstubAllGlobals());

describe('archive', () => {
  it('merges real sources without demos, newest first', () => {
    const repositoryPhoto = { ...demoMemories[0], id: 'picture-local', date: '2026-02-01', demo: false };
    const archive = archiveMemories([...demoMemories, repositoryPhoto], [photo]);
    expect(archive.map(item => item.id)).toEqual(['picture-local', `upload-${id}`]);
    expect(archiveMemories(demoMemories, [])).toHaveLength(demoMemories.length);
  });

  it('gives section photos the caption and place of their date', () => {
    const [memory] = archiveMemories([], [{ ...photo, sectionId: section.id }], [section]);
    expect(memory).toMatchObject({ sectionId: section.id, caption: 'Sudor y luces.', location: 'CDMX' });
  });
});

describe('template director', () => {
  it('respects an explicit choice', () => {
    expect(resolveTemplate('gira', [], 1)).toBe('gira');
  });

  it('never picks layouts that break with too few photos', () => {
    expect(templateWeights(1).mosaico).toBe(0);
    expect(templateWeights(2).gira).toBe(0);
    for (let seed = 0; seed < 200; seed++) {
      expect(['portada', 'desintegracion']).toContain(resolveTemplate('auto', [{}], seed));
    }
  });

  it('is stable for a seed and varies across seeds', () => {
    const items = Array.from({ length: 6 }, () => ({ width: 800, height: 1200 }));
    expect(resolveTemplate('auto', items, 7)).toBe(resolveTemplate('auto', items, 7));
    const seen = new Set(Array.from({ length: 200 }, (_, seed) => resolveTemplate('auto', items, seed)));
    expect(seen.size).toBeGreaterThan(2);
  });
});

describe('editions', () => {
  it('turns each Backstage date into an edition and groups the rest by month', () => {
    const photos = [sectionPhoto(1), sectionPhoto(2), { ...photo }];
    const editions = buildEditions(archiveMemories([], photos, [section]), [section]);
    expect(editions.map(edition => [edition.source, edition.title, edition.items.length, edition.number])).toEqual([
      ['section', 'Noche en vivo', 2, 2],
      ['month', expect.any(String), 1, 1],
    ]);
    expect(editions[0].id).toBe(`ed-${section.id}`);
    expect(editions[1].id).toBe('ed-2026-01');
  });

  it('keeps a month look when photos are added and skips empty dates', () => {
    const before = buildEditions(archiveMemories([], [photo]));
    const after = buildEditions(archiveMemories([], [photo, { ...photo, id: 'b'.repeat(64), url: `/api/uploads/media/${'b'.repeat(64)}` }]), [section]);
    expect(after).toHaveLength(1);
    expect(after[0].palette).toBe(before[0].palette);
    expect(after[0].title).toBe(before[0].title);
  });
});

describe('public gallery', () => {
  it('reads photos and sections, and treats standalone Vite HTML as empty', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(Response.json({ photos: [photo], sections: [section, { id: 'bad' }] }))
      .mockResolvedValueOnce(new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html' } })));
    await expect(fetchGallery()).resolves.toEqual({ photos: [photo], sections: [section] });
    await expect(fetchManualPhotos()).resolves.toEqual([]);
  });

  it.each([{ url: 'https://other.example/photo' }, { date: '2026-02-31' }, { sectionId: '../x' }])(
    'rejects malformed server data: %o',
    async invalid => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ photos: [{ ...photo, ...invalid }] })));
      await expect(fetchManualPhotos()).rejects.toThrow('álbum no válido');
    },
  );
});

describe('upload batching', () => {
  it('splits by size and by file count', () => {
    const file = (bytes: number) => new File([new Uint8Array(bytes)], 'x.jpg');
    expect(batches([file(3_000_000), file(1_000_000), file(1_000_000)]).map(group => group.length)).toEqual([2, 1]);
    expect(batches(Array.from({ length: 31 }, () => file(10))).map(group => group.length)).toEqual([30, 1]);
  });
});
