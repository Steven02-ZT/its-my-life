import { downloadBlob, metadataPackage } from './utils';

const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const PICKER_ENDPOINT = 'https://photospicker.googleapis.com/v1';
const SCOPE = 'https://www.googleapis.com/auth/photospicker.mediaitems.readonly';

interface Token {
  accessToken: string;
  expiresAt: number;
}

export interface PickerMediaItem {
  id: string;
  baseUrl: string;
  filename: string;
  mimeType: string;
  createTime?: string;
  type?: string;
  metadata?: Record<string, unknown>;
}

interface RawMediaItem {
  id: string;
  createTime?: string;
  type?: string;
  baseUrl?: string;
  filename?: string;
  mimeType?: string;
  mediaFile?: {
    baseUrl: string;
    filename: string;
    mimeType: string;
    mediaFileMetadata?: Record<string, unknown>;
  };
  metadata?: Record<string, unknown>;
}

interface PickerSession {
  id: string;
  pickerUri?: string;
  mediaItemsSet?: boolean;
}

function randomString(length = 64): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return base64Url(bytes);
}

function base64Url(value: ArrayBuffer | Uint8Array): string {
  const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function verifierChallenge(verifier: string): Promise<string> {
  return base64Url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
}

export class GooglePhotosPicker {
  private token?: Token;
  private session?: PickerSession;
  items: PickerMediaItem[] = [];

  constructor(private readonly clientId: string) {}

  get connected(): boolean {
    return Boolean(this.token && this.token.expiresAt > Date.now());
  }

  async connect(): Promise<void> {
    const verifier = randomString();
    const state = randomString(32);
    const redirectUri = new URL(import.meta.env.BASE_URL, location.origin).href;
    const popup = window.open('about:blank', 'google-photos-oauth', 'width=520,height=720,popup');
    if (!popup) throw new Error('El navegador bloqueó la ventana de autorización. Permite ventanas emergentes y vuelve a intentar.');
    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: SCOPE,
      state,
      code_challenge: await verifierChallenge(verifier),
      code_challenge_method: 'S256',
      access_type: 'online',
      prompt: 'consent select_account',
    });
    popup.location.href = `${AUTH_ENDPOINT}?${params}`;
    const code = await waitForCode(popup, state, redirectUri);
    const response = await fetch(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.clientId,
        code,
        code_verifier: verifier,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
      }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(`No se pudo completar OAuth (${data.error_description ?? data.error ?? response.status}).`);
    this.token = {
      accessToken: data.access_token,
      expiresAt: Date.now() + (Number(data.expires_in) || 300) * 1000,
    };
  }

  async openPicker(maxItemCount = 50): Promise<void> {
    this.session = await this.request<PickerSession>('/sessions', {
      method: 'POST',
      body: JSON.stringify({ pickingConfig: { maxItemCount } }),
    });
    if (!this.session.pickerUri) throw new Error('Google no devolvió una sesión del selector.');
    window.open(this.session.pickerUri, '_blank', 'noopener,noreferrer');
  }

  async pollPicker(onPoll: (attempt: number) => void, attempts = 90): Promise<void> {
    if (!this.session?.id) throw new Error('Crea primero una sesión del selector.');
    for (let attempt = 1; attempt <= attempts; attempt++) {
      onPoll(attempt);
      const current = await this.request<PickerSession>(`/sessions/${encodeURIComponent(this.session.id)}`);
      if (current.mediaItemsSet) {
        this.items = await this.retrieveItems(this.session.id);
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
    throw new Error('No se confirmó la selección. Vuelve a abrir el selector.');
  }

  async download(item: PickerMediaItem): Promise<void> {
    const response = await fetch(`${item.baseUrl}=d`);
    if (!response.ok) throw new Error(`La foto ya no está disponible (${response.status}).`);
    downloadBlob(await response.blob(), safeFilename(item.filename));
  }

  downloadMetadata(): void {
    downloadBlob(metadataPackage(this.items.map(({ baseUrl: _baseUrl, ...item }) => item)), 'its-my-life-google-photos-metadata.json');
  }

  async disconnect(): Promise<void> {
    const token = this.token?.accessToken;
    this.token = undefined;
    this.items = [];
    this.session = undefined;
    if (token) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
      method: 'POST', mode: 'no-cors',
    }).catch(() => undefined);
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    if (!this.connected || !this.token) throw new Error('La autorización caducó. Vuelve a conectar Google Photos.');
    const response = await fetch(`${PICKER_ENDPOINT}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${this.token.accessToken}`, 'Content-Type': 'application/json', ...init.headers },
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error?.message ?? `Error de Google Photos (${response.status}).`);
    return data as T;
  }

  private async retrieveItems(sessionId: string): Promise<PickerMediaItem[]> {
    const items: PickerMediaItem[] = [];
    let nextPageToken = '';
    do {
      const query = new URLSearchParams({ sessionId, pageSize: '100' });
      if (nextPageToken) query.set('pageToken', nextPageToken);
      const page = await this.request<{ mediaItems?: RawMediaItem[]; nextPageToken?: string }>(
        `/mediaItems?${query}`,
      );
      items.push(...(page.mediaItems ?? []).map(normalizeMediaItem));
      nextPageToken = page.nextPageToken ?? '';
    } while (nextPageToken);
    return items;
  }
}

function normalizeMediaItem(item: RawMediaItem): PickerMediaItem {
  const metadata = item.mediaFile?.mediaFileMetadata ?? item.metadata ?? {};
  const media = item.mediaFile;
  return {
    id: item.id,
    type: item.type,
    createTime: item.createTime,
    baseUrl: media?.baseUrl ?? item.baseUrl ?? '',
    filename: media?.filename ?? item.filename ?? `photo-${item.id}`,
    mimeType: media?.mimeType ?? item.mimeType ?? 'application/octet-stream',
    metadata,
  };
}

function waitForCode(popup: Window, state: string, redirectUri: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const origin = new URL(redirectUri).origin;
    const closeCheck = window.setInterval(() => {
      if (popup.closed) {
        cleanup();
        reject(new Error('Se cerró la autorización antes de completar.'));
      }
    }, 500);
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error('La autorización tardó demasiado. Inténtalo de nuevo.'));
    }, 180_000);
    const listener = (event: MessageEvent) => {
      if (event.origin !== origin || event.source !== popup || event.data?.type !== 'photos-oauth-callback') return;
      if (event.data.state !== state) return rejectOnce(new Error('La respuesta OAuth no coincide con la solicitud.'));
      if (event.data.error) return rejectOnce(new Error(`Google rechazó la autorización: ${event.data.error}.`));
      if (!event.data.code) return rejectOnce(new Error('Google no devolvió un código de autorización.'));
      cleanup();
      resolve(event.data.code);
    };
    const rejectOnce = (error: Error) => { cleanup(); reject(error); };
    const cleanup = () => {
      clearInterval(closeCheck);
      clearTimeout(timeout);
      window.removeEventListener('message', listener);
      try { popup.close(); } catch { /* closing is best-effort */ }
    };
    window.addEventListener('message', listener);
  });
}

export function handleOAuthCallback(): boolean {
  const params = new URLSearchParams(location.search);
  const code = params.get('code');
  const error = params.get('error');
  const state = params.get('state');
  if (!code && !error) return false;
  if (window.opener && (code || error)) {
    window.opener.postMessage({
      type: 'photos-oauth-callback', code, error, state,
    }, location.origin);
    history.replaceState(null, '', `${import.meta.env.BASE_URL}`);
    window.close();
    return true;
  }
  return false;
}

function safeFilename(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, '_');
}
