import { byteRange } from './security';
import { store } from './storage';

/** The fields of an album entry that locate a video's blobs. */
export interface StoredVideo { id: string; key: string; mimeType: string; size: number; parts?: number; partSize?: number; poster?: boolean; preview?: boolean }

/** Netlify caps a function response near 6 MB, so each range answer stays well below. */
export const maxRangeBytes = 3 * 1024 * 1024;

export const videoPrefix = (id: string) => `public/videos/${id}/`;
export const partKey = (id: string, index: number) => `${videoPrefix(id)}part-${String(index).padStart(4, '0')}`;
export const posterKey = (id: string) => `${videoPrefix(id)}poster.jpg`;
/** Small, silent copy that layouts play several at a time (see previews.ts). */
export const previewKey = (id: string) => `${videoPrefix(id)}preview.mp4`;

export function videoKeys(video: Pick<StoredVideo, 'id' | 'parts' | 'poster'>): string[] {
  return [
    ...Array.from({ length: video.parts ?? 0 }, (_, index) => partKey(video.id, index)),
    ...(video.poster ? [posterKey(video.id)] : []),
    // Deleted even if the album never recorded it, e.g. a preview finished after a delete.
    previewKey(video.id),
  ];
}

/**
 * Serves a stored video in byte ranges, the way <video> asks for it. A request
 * without a range gets the first slice as 206, which every browser accepts.
 */
export async function serveVideo(request: Request, video: StoredVideo): Promise<Response> {
  const partSize = video.partSize ?? 0;
  const headers: Record<string, string> = {
    'Content-Type': video.mimeType,
    'Cache-Control': 'public, max-age=86400',
    'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': 'bytes',
  };
  if (request.method === 'HEAD') {
    return new Response(null, { status: 200, headers: { ...headers, 'Content-Length': String(video.size) } });
  }
  const asked = byteRange(request.headers.get('range') ?? 'bytes=0-', video.size)!;
  const start = asked.start;
  const end = Math.min(asked.end, start + maxRangeBytes - 1);
  const first = Math.floor(start / partSize), last = Math.floor(end / partSize);
  const pieces = await Promise.all(Array.from({ length: last - first + 1 }, async (_, offset) => {
    const index = first + offset;
    const bytes = await store().get(partKey(video.id, index), { type: 'arrayBuffer' }) as ArrayBuffer | null;
    if (!bytes) throw new Error('missing video part');
    const base = index * partSize;
    return new Uint8Array(bytes).subarray(Math.max(0, start - base), Math.min(bytes.byteLength, end - base + 1));
  }));
  const body = new Uint8Array(end - start + 1);
  let offset = 0;
  for (const piece of pieces) { body.set(piece, offset); offset += piece.byteLength; }
  return new Response(body, {
    status: 206,
    headers: { ...headers, 'Content-Length': String(body.byteLength), 'Content-Range': `bytes ${start}-${end}/${video.size}` },
  });
}
