import type { Memory } from './data/memories';

export const templateIds = ['portada', 'mosaico', 'gira', 'desintegracion'] as const;
export type TemplateId = typeof templateIds[number];
export type RequestedTemplate = TemplateId | 'auto';

export interface UploadedPhoto {
  id: string;
  title: string;
  date: string;
  url: string;
  width?: number;
  height?: number;
  sectionId?: string;
}

export interface Section {
  id: string;
  title: string;
  date: string;
  kicker: string;
  text: string;
  location: string;
  template: RequestedTemplate;
  seed: number;
  createdAt: string;
}

export interface Gallery { photos: UploadedPhoto[]; sections: Section[] }

const strictDate = (date: unknown): date is string => {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const timestamp = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(timestamp.getTime()) && timestamp.toISOString().slice(0, 10) === date;
};
const sectionId = (value: unknown): value is string => typeof value === 'string' && /^s-\w{12}$/.test(value);

function isPhoto(value: unknown): value is UploadedPhoto {
  if (!value || typeof value !== 'object') return false;
  if (!('id' in value && 'title' in value && 'date' in value && 'url' in value)) return false;
  const { id, title, date, url } = value;
  if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id) || typeof title !== 'string'
    || url !== `/api/uploads/media/${id}` || !strictDate(date)) return false;
  return (!('width' in value) || (typeof value.width === 'number' && value.width > 0))
    && (!('height' in value) || (typeof value.height === 'number' && value.height > 0))
    && (!('sectionId' in value) || value.sectionId === undefined || sectionId(value.sectionId));
}

function isSection(value: unknown): value is Section {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return sectionId(item.id) && strictDate(item.date)
    && ['title', 'kicker', 'text', 'location', 'createdAt'].every(key => typeof item[key] === 'string')
    && (item.template === 'auto' || templateIds.includes(item.template as TemplateId))
    && Number.isSafeInteger(item.seed);
}

export async function fetchGallery(signal?: AbortSignal): Promise<Gallery> {
  const response = await fetch('/api/uploads/gallery', { cache: 'no-store', signal, credentials: 'omit' });
  const contentType = response.headers.get('content-type') ?? '';
  const json = contentType.includes('application/json');
  // Static hosting and Vite's standalone server do not provide this function.
  if ((import.meta.env.DEV || import.meta.env.BASE_URL !== '/') && !json
    && (response.status === 404 || (response.ok && contentType.includes('text/html')))) return { photos: [], sections: [] };
  if (!response.ok || !json) throw new Error('No pudimos cargar las fotos de Backstage.');
  const gallery: unknown = await response.json();
  if (!gallery || typeof gallery !== 'object' || !('photos' in gallery)
    || !Array.isArray(gallery.photos) || !gallery.photos.every(isPhoto)) {
    throw new Error('Backstage devolvió un álbum no válido.');
  }
  const sections = 'sections' in gallery && Array.isArray(gallery.sections) ? gallery.sections.filter(isSection) : [];
  return { photos: gallery.photos, sections };
}

/** Kept for callers that only need the photo list. */
export async function fetchManualPhotos(signal?: AbortSignal): Promise<UploadedPhoto[]> {
  return (await fetchGallery(signal)).photos;
}

export function archiveMemories(base: Memory[], photos: UploadedPhoto[], sections: Section[] = []): Memory[] {
  const byId = new Map(sections.map(section => [section.id, section]));
  const uploads = photos.map((photo): Memory => {
    const section = photo.sectionId ? byId.get(photo.sectionId) : undefined;
    return {
      id: `upload-${photo.id}`,
      title: photo.title,
      date: photo.date,
      caption: section?.text || 'Una foto de nuestro álbum, publicada desde Backstage.',
      chapter: 'después',
      image: photo.url,
      alt: section ? `${section.title}: ${photo.title}` : photo.title,
      location: section?.location || 'Nuestro álbum',
      demo: false,
      ...(photo.width && photo.height ? { width: photo.width, height: photo.height } : {}),
      ...(section ? { sectionId: section.id } : {}),
    };
  });
  const archive = photos.length ? [...base.filter(memory => !memory.demo), ...uploads] : [...base];
  return archive.sort((a, b) => b.date.localeCompare(a.date));
}
