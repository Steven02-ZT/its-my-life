import type { Config } from '@netlify/functions';
import { uploadConfiguration } from '../../server/config';
import { verifyInternal } from '../../server/security';
import { buildPreview } from '../../server/previews';

/** Builds the light copy of an uploaded video (see server/previews.ts). */
export default async function handler(request: Request): Promise<void> {
  const config = uploadConfiguration();
  if (request.method !== 'POST' || config.missing.length || !verifyInternal(request, config.secret)) return;
  const body = await request.json().catch(() => ({})) as { id?: unknown };
  if (typeof body.id === 'string') await buildPreview(body.id);
}

export const config: Config = { path: '/api/internal/video-preview', background: true };
