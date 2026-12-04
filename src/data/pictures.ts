import type { Chapter, Memory } from './memories';

export interface PictureMetadata {
  title?: string;
  date?: string;
  caption?: string;
  chapter?: Chapter;
  location?: string;
  alt?: string;
}

type AssetEntry = [string, string];
type MetadataEntry = [string, PictureMetadata];

const pictureModules = import.meta.glob(
  '/pictures/**/*.{avif,gif,jpeg,jpg,png,webp}',
  { eager: true, import: 'default', query: '?url' },
) as Record<string, string>;

const metadataModules = import.meta.glob(
  '/pictures/**/*.json',
  { eager: true, import: 'default' },
) as Record<string, PictureMetadata>;

export function monthFromPicturePath(path: string): string | null {
  const normalized = path.replaceAll('\\', '/');
  const nested = normalized.match(/\/pictures\/(\d{4})\/(\d{2})\//);
  if (nested) {
    return Number(nested[2]) >= 1 && Number(nested[2]) <= 12
      ? `${nested[1]}-${nested[2]}`
      : null;
  }
  const flat = normalized.match(/\/pictures\/(\d{4})-(\d{2})\//);
  return flat && Number(flat[2]) >= 1 && Number(flat[2]) <= 12
    ? `${flat[1]}-${flat[2]}`
    : null;
}

export function strictDate(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(year, month - 1, day);
  return parsed.getFullYear() === year &&
    parsed.getMonth() === month - 1 &&
    parsed.getDate() === day
    ? value
    : null;
}

export function titleFromFilename(path: string): string {
  const filename = path.split('/').pop()?.replace(/\.[^.]+$/, '') ?? 'Recuerdo';
  return filename
    .replace(/^\d{4}-\d{2}-\d{2}[-_\s]*/, '')
    .replace(/[-_]+/g, ' ')
    .trim()
    .replace(/\b\p{L}/gu, letter => letter.toLocaleUpperCase('es')) || 'Recuerdo';
}

function pictureId(path: string): string {
  return path
    .replace(/^\/pictures\//, '')
    .replace(/\.[^.]+$/, '')
    .toLocaleLowerCase('es')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function sidecarPath(path: string): string {
  return path.replace(/\.[^.]+$/, '.json');
}

export function buildPictureMemories(
  pictures: AssetEntry[],
  metadata: MetadataEntry[] = [],
): Memory[] {
  const metadataByPath = new Map(metadata);
  return pictures
    .flatMap(([path, image]): Memory[] => {
      const month = monthFromPicturePath(path);
      const filenameDate = path.split('/').pop()?.match(/^(\d{4}-\d{2}-\d{2})/)?.[1];
      const details = metadataByPath.get(sidecarPath(path)) ?? {};
      const date = strictDate(details.date) ??
        strictDate(filenameDate) ??
        (month ? `${month}-01` : null);
      if (!date) return [];
      const title = details.title?.trim() || titleFromFilename(path);
      const caption = details.caption?.trim() || 'Otro recuerdo que decidió quedarse con nosotros.';
      const location = details.location?.trim() || 'Nuestro archivo';
      return [{
        id: `picture-${pictureId(path)}`,
        title,
        date,
        caption,
        chapter: details.chapter && ['inicio', 'carreteras', 'hogar', 'después'].includes(details.chapter)
          ? details.chapter
          : 'después',
        image,
        alt: details.alt?.trim() || title,
        location,
        demo: false,
      }];
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'es'));
}

export const pictureMemories = buildPictureMemories(
  Object.entries(pictureModules),
  Object.entries(metadataModules),
);
