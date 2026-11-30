import type { Config } from '@netlify/functions';
import { requireConfiguration } from '../../server/config';
import { verifyInternal } from '../../server/security';
import { syncAndRender } from '../../server/worker';

export default async function handler(request: Request): Promise<void> {
  const configuration = requireConfiguration();
  if (request.method !== 'POST' || !verifyInternal(request, configuration.secret)) return;
  const body = await request.json() as { force?: boolean };
  await syncAndRender(body.force === true);
}

export const config: Config = { path: '/api/internal/album-render', background: true };
