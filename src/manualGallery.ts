import type { Memory } from './data/memories';

export interface UploadedPhoto {
  id: string;
  title: string;
  date: string;
  url: string;
  width?: number;
  height?: number;
}

function isPhoto(value: unknown): value is UploadedPhoto {
  if (!value || typeof value !== 'object') return false;
  if (!('id' in value && 'title' in value && 'date' in value && 'url' in value)) return false;
  const { id, title, date, url } = value;
  if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id) || typeof title !== 'string'
    || url !== `/api/uploads/media/${id}` || typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const timestamp = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(timestamp.getTime()) && timestamp.toISOString().slice(0, 10) === date
    && (!('width' in value) || (typeof value.width === 'number' && value.width > 0))
    && (!('height' in value) || (typeof value.height === 'number' && value.height > 0));
}

export async function fetchManualPhotos(signal?: AbortSignal): Promise<UploadedPhoto[]> {
  const response = await fetch('/api/uploads/gallery', { cache: 'no-store', signal, credentials: 'omit' });
  const contentType = response.headers.get('content-type') ?? '';
  const json = contentType.includes('application/json');
  // Static hosting and Vite's standalone server do not provide this function.
  if ((import.meta.env.DEV || import.meta.env.BASE_URL !== '/') && !json
    && (response.status === 404 || (response.ok && contentType.includes('text/html')))) return [];
  if (!response.ok || !json) throw new Error('No pudimos cargar las fotos de Backstage.');
  const gallery: unknown = await response.json();
  if (!gallery || typeof gallery !== 'object' || !('photos' in gallery)
    || !Array.isArray(gallery.photos) || !gallery.photos.every(isPhoto)) {
    throw new Error('Backstage devolvió un álbum no válido.');
  }
  return gallery.photos;
}

export function archiveMemories(base: Memory[], photos: UploadedPhoto[]): Memory[] {
  const uploads = photos.map((photo): Memory => ({
    id: `upload-${photo.id}`,
    title: photo.title,
    date: photo.date,
    caption: 'Una foto de nuestro álbum, publicada desde Backstage.',
    chapter: 'después',
    image: photo.url,
    alt: photo.title,
    location: 'Nuestro álbum',
    demo: false,
  }));
  const archive = photos.length ? [...base.filter(memory => !memory.demo), ...uploads] : [...base];
  return archive.sort((a, b) => b.date.localeCompare(a.date));
}
