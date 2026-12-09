import type { Config } from '@netlify/functions';
import { HttpError } from '../../server/security';
import {
  createSection,
  deleteSection,
  updateSection,
  deleteManualPhoto,
  importManualFiles,
  manualMedia,
  publicManualGallery,
  uploadLogin,
  uploadLogout,
  uploadStatus,
} from '../../server/manualUploads';
import { requestPreview, servePreview } from '../../server/previews';
import { abortVideo, finishVideo, startVideo, uploadVideoPart, uploadVideoPoster, videoPoster } from '../../server/videos';

const json = (value: unknown, status = 200) => Response.json(value, {
  status,
  headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
});

export default async function handler(request: Request): Promise<Response> {
  const path = new URL(request.url).pathname.replace(/^\/api\/uploads/, '') || '/';
  try {
    if (request.method === 'GET' && path === '/status') return json(await uploadStatus(request));
    if (request.method === 'GET' && path === '/gallery') return json(await publicManualGallery());
    if (request.method === 'POST' && path === '/auth/login') return await uploadLogin(request);
    if (request.method === 'POST' && path === '/auth/logout') return await uploadLogout(request);
    if (request.method === 'POST' && path === '/import') return json(await importManualFiles(request), 201);
    if (request.method === 'POST' && path === '/sections') return json(await createSection(request), 201);
    if (request.method === 'POST' && path === '/videos') return json(await startVideo(request), 201);
    const video = /^\/videos\/([a-f0-9]{64})\/(part\/(\d{1,3})|poster|preview|finish|abort)$/.exec(path);
    if (request.method === 'POST' && video) {
      if (video[3] !== undefined) return json(await uploadVideoPart(request, video[1], Number(video[3])));
      if (video[2] === 'poster') return json(await uploadVideoPoster(request, video[1]));
      if (video[2] === 'preview') return json(await requestPreview(request, video[1]), 202);
      if (video[2] === 'finish') return json(await finishVideo(request, video[1]), 201);
      return json(await abortVideo(request, video[1]));
    }
    if (['GET', 'HEAD'].includes(request.method) && path.startsWith('/preview/')) return await servePreview(request, path.slice('/preview/'.length));
    if (['GET', 'HEAD'].includes(request.method) && path.startsWith('/poster/')) return await videoPoster(path.slice('/poster/'.length));
    const section = /^\/sections\/(s-[\w]{12})(\/delete)?$/.exec(path);
    if (request.method === 'POST' && section) {
      return json(section[2] ? await deleteSection(request, section[1]) : await updateSection(request, section[1]));
    }
    if (request.method === 'POST' && path.startsWith('/delete/')) {
      return json(await deleteManualPhoto(request, decodeURIComponent(path.slice('/delete/'.length))));
    }
    if (['GET', 'HEAD'].includes(request.method) && path.startsWith('/media/')) {
      return await manualMedia(request, decodeURIComponent(path.slice('/media/'.length)));
    }
    throw new HttpError(404, 'La operación no existe.');
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.message }, error.status);
    return json({ error: 'No se pudieron procesar las fotos. Revisa el formato y vuelve a intentar.' }, 500);
  }
}

export const config: Config = { path: ['/api/uploads', '/api/uploads/*'] };
