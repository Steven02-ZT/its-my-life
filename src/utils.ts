import type { Memory } from './data/memories';

const DAY = 86_400_000;

export function parseLocalDate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function formatDate(value: string, style: 'short' | 'long' = 'long'): string {
  return new Intl.DateTimeFormat('es', {
    day: 'numeric',
    month: style === 'long' ? 'long' : 'short',
    year: 'numeric',
  }).format(parseLocalDate(value));
}

/** Whole days from a YYYY-MM-DD date until today (never negative). */
export function daysSince(date: string, now = new Date()): number {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((today.getTime() - parseLocalDate(date).getTime()) / DAY));
}

export function daysTogether(memories: Memory[], now = new Date()): number {
  if (!memories.length) return 0;
  const earliest = parseLocalDate(memories.reduce((a, b) => a.date < b.date ? a : b).date);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.floor((today.getTime() - earliest.getTime()) / DAY));
}

export function memoryUrl(memory: Memory): string {
  const url = new URL(import.meta.env.BASE_URL, location.origin);
  url.hash = `memory/${memory.id}`;
  return url.href;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

export function metadataPackage(items: unknown[], generatedAt = new Date()): Blob {
  return new Blob([JSON.stringify({
    app: 'It’s My Life',
    generatedAt: generatedAt.toISOString(),
    privacy: 'Metadata only; downloaded photo files remain with the user.',
    items,
  }, null, 2)], { type: 'application/json' });
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;',
  }[char]!));
}
