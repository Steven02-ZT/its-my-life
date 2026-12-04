import { afterEach, describe, expect, it, vi } from 'vitest';
import { demoMemories } from './data/memories';
import { archiveMemories, fetchGallery, fetchManualPhotos, type Section } from './manualGallery';
import { buildEditions, resolveTemplate, templateWeights } from './editions';
import { dealPolaroids, editionSection } from './templates';
import { batches } from './backstage';

const id = 'a'.repeat(64);
const photo = { id, title: 'En el ensayo', date: '2026-01-17', url: `/api/uploads/media/${id}` };
const section: Section = {
  id: 's-abcdefghijkl', title: 'Noche en vivo', date: '2026-03-14', kicker: 'En vivo', text: 'Sudor y luces.',
  location: 'CDMX', template: 'auto', seed: 42, filter: 'revista', filterAmount: 70, createdAt: '2026-03-15T00:00:00Z',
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

  it('renders the Muro wall full of tiles and the copy on top', () => {
    const photos = [1, 2, 3, 4, 5].map(sectionPhoto);
    const wall = { ...section, template: 'muro' as const, title: 'Cada foto <cuenta>' };
    const [edition] = buildEditions(archiveMemories([], photos, [wall]), [wall]);
    const html = editionSection(edition);
    expect(edition.template).toBe('muro');
    expect(html.match(/class="wall__tile"/g)).toHaveLength(36);
    expect(html).toContain('Cada foto &lt;cuenta&gt;');
    expect(html).toContain('Ver las 5 fotos');
  });

  it('never picks layouts that break with too few photos', () => {
    expect(templateWeights(1).mosaico).toBe(0);
    expect(templateWeights(2).gira).toBe(0);
    expect(templateWeights(3).muro).toBe(0);
    expect(templateWeights(20).muro).toBeGreaterThan(templateWeights(20).portada);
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

  it('deals the photos of a date in an order that only a remix changes', () => {
    const photos = Array.from({ length: 8 }, (_, n) => sectionPhoto(n + 1));
    const order = (seed: number) => {
      const date = { ...section, seed };
      return buildEditions(archiveMemories([], photos, [date]), [date])[0].items.map(item => item.title);
    };
    expect(order(1)).toEqual(order(1));
    expect(order(1).slice().sort()).toEqual(photos.map(item => item.title).sort());
    expect(new Set(Array.from({ length: 6 }, (_, seed) => order(seed).join())).size).toBeGreaterThan(1);
  });

  it('carries the section filter into its edition', () => {
    const photos = [sectionPhoto(1)];
    const plain = buildEditions(archiveMemories([], photos, [section]), [section]);
    expect(plain[0].filter).toBeUndefined();
    const sepia = { ...section, filter: 'sepia' as const, filterAmount: 30 };
    expect(buildEditions(archiveMemories([], photos, [sepia]), [sepia])[0].filter).toBe('sepia(0.3)');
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
    'drops malformed entries without hiding the rest: %o',
    async invalid => {
      const other = { ...photo, id: 'b'.repeat(64), url: `/api/uploads/media/${'b'.repeat(64)}` };
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ photos: [{ ...photo, ...invalid }, other] })));
      await expect(fetchManualPhotos()).resolves.toEqual([other]);
    },
  );

  it('rejects a response that is not an album', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ photos: 'nope' })));
    await expect(fetchManualPhotos()).rejects.toThrow('álbum no válido');
  });
});

describe('upload batching', () => {
  it('splits by size and by file count', () => {
    const file = (bytes: number) => new File([new Uint8Array(bytes)], 'x.jpg');
    expect(batches([file(3_000_000), file(1_000_000), file(1_000_000)]).map(group => group.length)).toEqual([2, 1]);
    expect(batches(Array.from({ length: 31 }, () => file(10))).map(group => group.length)).toEqual([30, 1]);
  });
});

describe('videos', () => {
  const clip = (n: number, portrait = false) => ({
    id: String(n).repeat(64).slice(0, 64), title: `Clip ${n}`, date: '2026-03-14', url: `/api/uploads/media/${String(n).repeat(64).slice(0, 64)}`,
    kind: 'video' as const, duration: 12, width: portrait ? 720 : 1280, height: portrait ? 1280 : 720, sectionId: section.id,
  });

  it('accepts video entries from the gallery and keeps their poster', async () => {
    const video = { ...clip(7), poster: `/api/uploads/poster/${'7'.repeat(64)}` };
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(Response.json({ photos: [video], sections: [section] }))
      .mockResolvedValueOnce(Response.json({ photos: [{ ...clip(8), poster: 'https://evil.test/x.jpg' }, { ...clip(9), poster: false }], sections: [section] })));
    const gallery = await fetchGallery();
    expect(gallery.photos).toEqual([video]);
    // A foreign poster is dropped; a video without a poster still shows, with the placeholder.
    const second = await fetchGallery();
    expect(second.photos.map(item => item.id)).toEqual([clip(9).id]);
    expect(archiveMemories([], second.photos, second.sections)[0].image).toMatch(/^data:image\/svg/);
    const [memory] = archiveMemories([], gallery.photos, gallery.sections);
    expect(memory).toMatchObject({ video: video.url, image: video.poster, duration: 12 });
  });

  it('gives dates with videos a video layout', () => {
    expect(templateWeights(3, 0, 1)).toMatchObject({ cine: 6, reels: 0, mosaico: 0 });
    expect(templateWeights(3, 1, 3, 1).reels).toBeGreaterThan(templateWeights(3, 1, 3, 1).cine);
    expect(templateWeights(8).cine).toBe(0);
    const memories = archiveMemories([], [clip(1, true), clip(2, true), clip(3, true)], [section]);
    for (let seed = 0; seed < 50; seed++) expect(['cine', 'reels']).toContain(resolveTemplate('auto', memories, seed));
  });

  it('renders players with captions, and a playlist for several videos', () => {
    const cine = { ...section, template: 'cine' as const };
    const [edition] = buildEditions(archiveMemories([], [clip(1), clip(2), sectionPhoto(3)], [cine]), [cine]);
    const html = editionSection(edition);
    expect(html.match(/data-player>/g)).toHaveLength(1);
    expect(html.match(/data-cine-go=/g)).toHaveLength(2);
    expect(html).toContain('muted playsinline loop');
    expect(html).toContain('2 videos · 1 foto');
    expect(html).toContain('contact-strip--after');
    const reels = { ...section, template: 'reels' as const };
    const [row] = buildEditions(archiveMemories([], [clip(1, true), clip(2, true)], [reels]), [reels]);
    expect(editionSection(row).match(/data-player>/g)).toHaveLength(2);
  });
  describe('rock layouts', () => {
    const render = (template: Section['template'], count: number, extra: Partial<Section> = {}) => {
      const chosen = { ...section, ...extra, template };
      const [edition] = buildEditions(archiveMemories([], Array.from({ length: count }, (_, n) => sectionPhoto(n + 1)), [chosen]), [chosen]);
      return { edition, html: editionSection(edition) };
    };

    it('only offers them when there are enough photos, and never for videos', () => {
      for (const template of ['carretera', 'esfera', 'polaroids', 'zine', 'posters'] as const) {
        expect(templateWeights(1)[template]).toBe(0);
        expect(templateWeights(20)[template]).toBeGreaterThan(0);
        expect(templateWeights(6, 0, 2)[template]).toBe(0);
      }
      expect(templateWeights(6).esfera).toBe(0);
    });

    it('drives down the road past every photo to the title', () => {
      const { html } = render('carretera', 5, { title: 'Ruta <66>' });
      expect(html.match(/data-road-sign/g)).toHaveLength(5);
      expect(html).toContain('style="--signs:5"');
      expect(html).toContain('--z:-5400px');
      expect(html).toContain('Ruta &lt;66&gt;');
      expect(render('carretera', 20).html).toContain('<strong>+4</strong>');
    });

    it('covers the ball even with few photos, with the crowd and the ring', () => {
      const { html, edition } = render('esfera', 3);
      expect(html.match(/class="sphere__item"/g)).toHaveLength(60);
      expect(html).toContain('class="sphere__crowd"');
      expect(html).toContain(`ring-${edition.id}`);
      expect(html).toContain('Ver las 3 fotos');
    });

    it('scatters the polaroids on the table, stable for a seed', () => {
      const { html } = render('polaroids', 7);
      expect(html.match(/data-polaroid/g)).toHaveLength(7);
      expect(html).toContain('data-table-shuffle');
      expect(dealPolaroids(7, 3, 3)).toEqual(dealPolaroids(7, 3, 3));
      expect(dealPolaroids(7, 3, 3)).not.toEqual(dealPolaroids(7, 4, 3));
      for (const spot of dealPolaroids(16, 9, 4)) {
        expect(spot.x).toBeGreaterThan(0); expect(spot.x).toBeLessThan(100);
        expect(spot.y).toBeGreaterThan(0); expect(spot.y).toBeLessThan(100);
      }
    });

    it('cuts the zine title into letters and keeps it readable', () => {
      const { html } = render('zine', 4, { title: 'Now or <never>', text: '' });
      expect(html).toContain('aria-label="Now or &lt;never&gt;"');
      expect(html.match(/class="zine__word"/g)).toHaveLength(3);
      expect(html.match(/class="zine__cut /g)).toHaveLength(4);
      expect(html).toContain('solo quiero vivir mientras estoy vivo');
    });

    it('pastes a poster per photo and fills the last row of the wall', () => {
      const { html } = render('posters', 4);
      expect(html.match(/class="poster poster--\d"/g)).toHaveLength(4);
      expect(html.match(/poster--old-d/g)).toHaveLength(2);
      expect(html.match(/poster--old-m/g)).toBeNull();
    });
  });
});
