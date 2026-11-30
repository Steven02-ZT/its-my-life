import { downloadBlob, metadataPackage } from './utils';

export const PHOTOS_SCOPE = 'https://www.googleapis.com/auth/photospicker.mediaitems.readonly';
const PICKER_ENDPOINT = 'https://photospicker.googleapis.com/v1';
const GIS_SCRIPT = 'https://accounts.google.com/gsi/client';

interface TokenResponse {
  access_token?: string;
  expires_in?: number | string;
  scope?: string;
  error?: string;
}

export interface GoogleOAuth {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    include_granted_scopes: boolean;
    callback: (response: TokenResponse) => void;
    error_callback: (error: { type: string }) => void;
  }): { requestAccessToken(options: { prompt: string }): void };
  hasGrantedAllScopes(response: TokenResponse, ...scopes: string[]): boolean;
  revoke(token: string, done: () => void): void;
}

declare global {
  interface Window { google?: { accounts?: { oauth2?: GoogleOAuth } } }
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
  mediaFile?: {
    baseUrl: string;
    filename: string;
    mimeType: string;
    mediaFileMetadata?: Record<string, unknown>;
  };
}

interface PickerSession {
  id: string;
  pickerUri?: string;
  mediaItemsSet?: boolean;
  pollingConfig?: { pollInterval?: string; timeoutIn?: string };
}

let loadingGoogle: Promise<GoogleOAuth> | undefined;

export function isGoogleClientId(value: string): boolean {
  return /^\d+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(value);
}

export function loadGoogleIdentity(): Promise<GoogleOAuth> {
  const oauth = window.google?.accounts?.oauth2;
  if (oauth) return Promise.resolve(oauth);
  if (loadingGoogle) return loadingGoogle;
  loadingGoogle = new Promise<GoogleOAuth>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_SCRIPT;
    script.async = true;
    const fail = () => {
      clearTimeout(timeout);
      script.remove();
      loadingGoogle = undefined;
      reject(new Error('No se pudo cargar Google. Revisa tu conexión o bloqueador y vuelve a intentar.'));
    };
    const timeout = window.setTimeout(fail, 15_000);
    script.onerror = fail;
    script.onload = () => {
      const loaded = window.google?.accounts?.oauth2;
      if (!loaded) { fail(); return; }
      clearTimeout(timeout);
      resolve(loaded);
    };
    document.head.append(script);
  });
  return loadingGoogle;
}

export function durationMs(value: string | undefined, fallback: number): number {
  const seconds = Number(value?.match(/^(\d+(?:\.\d+)?)s$/)?.[1]);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : fallback;
}

export class GooglePhotosPicker {
  private token?: { accessToken: string; expiresAt: number };
  private session?: PickerSession;
  private oauth?: GoogleOAuth;
  private cancelConnect?: () => void;
  private expiryTimer?: number;
  private requests = new AbortController();
  private previewUrls = new Set<string>();
  private generation = 0;
  private polling = false;
  readonly onChange = new EventTarget();
  items: PickerMediaItem[] = [];

  constructor(private readonly clientId: string) {}

  get ready(): boolean { return Boolean(this.oauth); }
  get connected(): boolean { return Boolean(this.token && this.token.expiresAt > Date.now()); }
  get pickerUrl(): string | undefined { return this.session?.pickerUri; }
  get hasSession(): boolean { return Boolean(this.session); }
  get isPolling(): boolean { return this.polling; }

  async prepare(): Promise<void> {
    if (!isGoogleClientId(this.clientId)) throw new Error('Introduce un Client ID web válido de Google.');
    this.oauth = await loadGoogleIdentity();
  }

  // Must be called directly from the click, after prepare(), to preserve user activation.
  connect(): Promise<void> {
    if (!this.oauth) return Promise.reject(new Error('Google todavía está cargando. Vuelve a intentar.'));
    if (this.cancelConnect) return Promise.reject(new Error('Ya hay una autorización en curso.'));
    const oauth = this.oauth;
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        this.cancelConnect = undefined;
        error ? reject(error) : resolve();
      };
      const timeout = window.setTimeout(() => finish(new Error('La autorización tardó demasiado. Vuelve a conectar.')), 180_000);
      this.cancelConnect = () => finish(new Error('Conexión cancelada.'));
      try {
        const client = oauth.initTokenClient({
          client_id: this.clientId,
          scope: PHOTOS_SCOPE,
          include_granted_scopes: false,
          callback: response => {
            if (settled) return;
            if (response.error || !response.access_token) {
              finish(new Error(response.error === 'access_denied'
                ? 'No se concedió acceso. Puedes volver a conectar cuando quieras.'
                : 'Google no pudo autorizar la conexión. Revisa el cliente web, el origen autorizado y los usuarios de prueba.'));
              return;
            }
            if (!oauth.hasGrantedAllScopes(response, PHOTOS_SCOPE)) {
              oauth.revoke(response.access_token, () => undefined);
              finish(new Error('Permite seleccionar fotos de Google Photos para continuar.'));
              return;
            }
            const lifetime = Number(response.expires_in);
            if (!Number.isFinite(lifetime) || lifetime <= 0) {
              finish(new Error('Google devolvió una autorización sin duración válida. Vuelve a conectar.'));
              return;
            }
            this.clearSession();
            this.token = { accessToken: response.access_token, expiresAt: Date.now() + lifetime * 1000 };
            this.expiryTimer = window.setTimeout(() => this.clearSession(), Math.min(lifetime * 1000, 2_147_483_647));
            finish();
            this.changed();
          },
          error_callback: error => finish(new Error(error.type === 'popup_closed'
            ? 'Cerraste la ventana de Google. Puedes volver a conectar.'
            : error.type === 'popup_failed_to_open'
              ? 'Permite ventanas emergentes para conectar tu cuenta de Google.'
              : 'No se pudo abrir Google. Revisa las ventanas emergentes y vuelve a intentar.')),
        });
        client.requestAccessToken({ prompt: 'consent' });
      } catch { finish(new Error('No se pudo iniciar Google. Revisa la configuración del cliente web.')); }
    });
  }

  async openPicker(maxItemCount = 50): Promise<string> {
    // A normal link opens the returned URI in a second user gesture: no blocked async popup.
    if (this.session) await this.request(`/sessions/${encodeURIComponent(this.session.id)}`, { method: 'DELETE' });
    this.session = undefined;
    this.session = await this.request<PickerSession>('/sessions', {
      method: 'POST', body: JSON.stringify({ pickingConfig: { maxItemCount: String(maxItemCount) } }),
    });
    const uri = this.session.pickerUri;
    if (!uri || !uri.startsWith('https://photos.google.com/')) {
      this.session = undefined;
      throw new Error('Google no devolvió un enlace válido del selector. Vuelve a crear la selección.');
    }
    this.changed();
    return uri;
  }

  async pollPicker(onPoll: (attempt: number) => void): Promise<void> {
    if (!this.session) throw new Error('Crea primero una selección.');
    if (this.polling) throw new Error('Ya estamos consultando esta selección.');
    const session = this.session;
    const generation = this.generation;
    const signal = this.requests.signal;
    let deadline = Date.now() + durationMs(session.pollingConfig?.timeoutIn, 180_000);
    let interval = Math.max(1000, durationMs(session.pollingConfig?.pollInterval, 5000));
    this.polling = true;
    this.changed();
    try {
      for (let attempt = 1; Date.now() < deadline; attempt++) {
        onPoll(attempt);
        const current = await this.request<PickerSession>(`/sessions/${encodeURIComponent(session.id)}`);
        if (current.mediaItemsSet) {
          const items = await this.retrieveItems(session.id);
          if (generation !== this.generation) throw new Error('La conexión cambió. Vuelve a conectar.');
          this.releasePreviews();
          this.items = items;
          return;
        }
        interval = Math.max(1000, durationMs(current.pollingConfig?.pollInterval, interval));
        deadline = Math.min(deadline, Date.now() + durationMs(current.pollingConfig?.timeoutIn, deadline - Date.now()));
        if (Date.now() >= deadline) break;
        await abortableDelay(Math.min(interval, deadline - Date.now()), signal);
      }
      throw new Error('La selección no se confirmó a tiempo. Crea una selección nueva.');
    } finally { this.polling = false; this.changed(); }
  }

  async thumbnail(item: PickerMediaItem): Promise<string> {
    const response = await this.mediaRequest(`${item.baseUrl}=w420-h420-c`);
    const url = URL.createObjectURL(await response.blob());
    this.previewUrls.add(url);
    return url;
  }

  async download(item: PickerMediaItem): Promise<void> {
    const video = item.type === 'VIDEO' || item.mimeType.startsWith('video/');
    const response = await this.mediaRequest(`${item.baseUrl}=${video ? 'dv' : 'd'}`);
    downloadBlob(await response.blob(), item.filename.replace(/[^a-zA-Z0-9._-]/g, '_'));
  }

  downloadMetadata(): void {
    downloadBlob(metadataPackage(this.items.map(({ baseUrl: _baseUrl, ...item }) => item)), 'its-my-life-google-photos-metadata.json');
  }

  releasePreviews(): void {
    this.previewUrls.forEach(url => URL.revokeObjectURL(url));
    this.previewUrls.clear();
  }

  disconnect(): void {
    const token = this.token?.accessToken;
    const sessionId = this.session?.id;
    // Best effort cleanup before revocation. Clear local data immediately.
    if (token && sessionId) void fetch(`${PICKER_ENDPOINT}/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE', headers: { Authorization: `Bearer ${token}` }, keepalive: true,
    }).catch(() => undefined);
    this.cancelConnect?.();
    this.clearSession();
    if (token) this.oauth?.revoke(token, () => undefined);
  }

  private changed(): void { this.onChange.dispatchEvent(new Event('change')); }

  private clearSession(): void {
    clearTimeout(this.expiryTimer);
    this.generation++;
    this.requests.abort();
    this.requests = new AbortController();
    this.token = undefined;
    this.session = undefined;
    this.items = [];
    this.releasePreviews();
    this.changed();
  }

  private authorization(): string {
    if (!this.connected || !this.token) {
      this.clearSession();
      throw new Error('La autorización caducó. Vuelve a conectar Google Photos.');
    }
    return `Bearer ${this.token.accessToken}`;
  }

  private async mediaRequest(url: string): Promise<Response> {
    const response = await fetch(url, {
      headers: { Authorization: this.authorization() }, signal: this.requests.signal,
    });
    if (response.status === 401) {
      this.clearSession();
      throw new Error('La autorización caducó. Vuelve a conectar Google Photos.');
    }
    if (!response.ok) throw new Error(`El archivo ya no está disponible (${response.status}). Crea otra selección.`);
    return response;
  }

  private async request<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await fetch(`${PICKER_ENDPOINT}${path}`, {
      ...init, signal: this.requests.signal,
      headers: { Authorization: this.authorization(), 'Content-Type': 'application/json', ...init.headers },
    });
    if (response.status === 401) {
      this.clearSession();
      throw new Error('La autorización caducó. Vuelve a conectar Google Photos.');
    }
    if (response.status === 204) return {} as T;
    const data = await response.json();
    if (!response.ok) throw new Error(response.status === 403
      ? 'Google denegó el acceso. Habilita Google Photos Picker API y comprueba los permisos y usuarios de prueba.'
      : data.error?.message ?? `Error de Google Photos (${response.status}).`);
    return data as T;
  }

  private async retrieveItems(sessionId: string): Promise<PickerMediaItem[]> {
    const items: PickerMediaItem[] = [];
    let nextPageToken = '';
    do {
      const query = new URLSearchParams({ sessionId, pageSize: '100' });
      if (nextPageToken) query.set('pageToken', nextPageToken);
      const page = await this.request<{ mediaItems?: RawMediaItem[]; nextPageToken?: string }>(`/mediaItems?${query}`);
      items.push(...(page.mediaItems ?? []).map(item => ({
        id: item.id, type: item.type, createTime: item.createTime,
        baseUrl: item.mediaFile?.baseUrl ?? '',
        filename: item.mediaFile?.filename ?? `photo-${item.id}`,
        mimeType: item.mediaFile?.mimeType ?? 'application/octet-stream',
        metadata: item.mediaFile?.mediaFileMetadata ?? {},
      })));
      nextPageToken = page.nextPageToken ?? '';
    } while (nextPageToken);
    return items;
  }
}

function abortableDelay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const cancel = () => { clearTimeout(timer); reject(new Error('Selección cancelada.')); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', cancel); resolve(); }, Math.max(0, ms));
    if (signal.aborted) cancel();
    else signal.addEventListener('abort', cancel, { once: true });
  });
}
