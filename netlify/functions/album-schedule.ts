import type { Config } from '@netlify/functions';
import { scheduledSync } from '../../server/jobs';

export default async function handler(): Promise<void> { await scheduledSync(); }
export const config: Config = { schedule: '*/15 * * * *' };
