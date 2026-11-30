import { oauthClient } from './auth';
import { HttpError } from './security';
import { getGrant } from './storage';

export interface DriveFile {
  id: string; name: string; mimeType: string; modifiedTime: string; createdTime: string;
  md5Checksum?: string; size?: string; thumbnailLink?: string; webViewLink?: string; parents?: string[];
  imageMediaMetadata?: { time?: string };
}

export class DriveClient {
  private accessToken?: string;
  private tokenAt = 0;

  private async token(): Promise<string> {
    if (this.accessToken && Date.now() - this.tokenAt < 50 * 60_000) return this.accessToken;
    const grant = await getGrant();
    if (!grant) throw new HttpError(401, 'Conecta Google Drive para empezar.');
    const client = oauthClient();
    client.setCredentials({ refresh_token: grant.refreshToken });
    try {
      const response = await client.getAccessToken();
      if (!response.token) throw new Error('No token');
      this.accessToken = response.token;
      this.tokenAt = Date.now();
      return response.token;
    } catch { throw new HttpError(401, 'La autorización de Drive caducó o fue revocada. Vuelve a conectar desde Backstage.'); }
  }

  async request<T>(path: string, query: Record<string, string> = {}): Promise<T> {
    const url = new URL(`https://www.googleapis.com/drive/v3/${path}`);
    Object.entries(query).forEach(([key, value]) => url.searchParams.set(key, value));
    const response = await fetch(url, { headers: { Authorization: `Bearer ${await this.token()}` }, signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new HttpError(response.status, response.status === 403 ? 'Google no permite leer Drive. Habilita Google Drive API y concede acceso de lectura.' : response.status === 404 ? 'La carpeta o archivo no está disponible para esta cuenta.' : 'No se pudo consultar Google Drive. Vuelve a intentar.');
    return response.json() as Promise<T>;
  }

  async folder(id: string): Promise<{ id: string; name: string; url: string }> {
    const file = await this.request<{ id: string; name: string; mimeType: string; trashed?: boolean }>(`files/${encodeURIComponent(id)}`, { fields: 'id,name,mimeType,trashed', supportsAllDrives: 'true' });
    if (file.trashed || file.mimeType !== 'application/vnd.google-apps.folder') throw new HttpError(400, 'Selecciona una carpeta de Drive, no un archivo.');
    return { id: file.id, name: file.name, url: `https://drive.google.com/drive/folders/${file.id}` };
  }

  async list(folderId: string): Promise<{ files: DriveFile[]; limited: boolean }> {
    const files: DriveFile[] = [];
    let pageToken = '';
    do {
      const result = await this.request<{ files?: DriveFile[]; nextPageToken?: string }>('files', {
        q: `'${folderId}' in parents and trashed = false and (mimeType contains 'image/' or mimeType contains 'video/')`,
        fields: 'nextPageToken,files(id,name,mimeType,createdTime,modifiedTime,md5Checksum,size,thumbnailLink,webViewLink,imageMediaMetadata(time))',
        pageSize: '100', orderBy: 'createdTime desc', spaces: 'drive', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true', ...(pageToken ? { pageToken } : {}),
      });
      files.push(...result.files ?? []);
      pageToken = result.nextPageToken ?? '';
    } while (pageToken && files.length < 500);
    return { files, limited: Boolean(pageToken) };
  }

  async image(file: DriveFile): Promise<Buffer> {
    // Google's thumbnail is a JPEG preview for HEIC, RAW and video inputs as well.
    const thumbnail = file.thumbnailLink;
    let url: string;
    if (thumbnail) {
      const parsed = new URL(thumbnail);
      if (parsed.protocol !== 'https:' || !(parsed.hostname.endsWith('.googleusercontent.com') || parsed.hostname === 'lh3.google.com')) throw new HttpError(502, 'Google devolvió una vista previa no válida.');
      url = thumbnail.replace(/=s\d+$/, '=s1600');
    } else {
      if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.mimeType)) throw new HttpError(422, 'Drive todavía no ha preparado una vista previa de este archivo.');
      if (Number(file.size) > 20_000_000) throw new HttpError(422, 'Este archivo supera 20 MB y Drive no devolvió una vista previa.');
      url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media&supportsAllDrives=true`;
    }
    const response = await fetch(url, { headers: { Authorization: `Bearer ${await this.token()}` }, signal: AbortSignal.timeout(40_000) });
    if (!response.ok) throw new HttpError(502, 'No se pudo descargar la vista previa de Drive.');
    if (Number(response.headers.get('content-length')) > 20_000_000) throw new HttpError(422, 'La vista previa es demasiado grande.');
    const reader = response.body?.getReader();
    if (!reader) throw new HttpError(502, 'El archivo no contiene datos.');
    const parts: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 20_000_000) { await reader.cancel(); throw new HttpError(422, 'La vista previa supera el límite de tamaño.'); }
      parts.push(value);
    }
    return Buffer.concat(parts);
  }
}
