export interface AlbumPhoto {
  id: string;
  name: string;
  mimeType: string;
  date: string;
  version: string;
  thumbnailKey: string;
  webViewLink?: string;
}

export interface Creation {
  id: string;
  title: string;
  kind: 'mosaic' | 'poster' | 'video';
  key: string;
  mimeType: string;
  createdAt: string;
  sourceIds: string[];
  width: number;
  height: number;
  duration?: number;
}

export interface AlbumState {
  folder?: { id: string; name: string; url: string };
  photos: AlbumPhoto[];
  creations: Creation[];
  generatedVersion?: string;
  lastSync?: string;
  lastChange?: string;
  job?: { phase: 'queued' | 'syncing' | 'rendering' | 'ready' | 'error'; message: string; startedAt: string; updatedAt: string };
  warnings: string[];
  revision: number;
  automatic: boolean;
}

export interface Session { email: string; csrf: string; expiresAt: number }
export interface DriveGrant { refreshToken: string; email: string; connectedAt: string }
export interface OAuthState { verifier: string; mode: 'login' | 'drive'; expiresAt: number }

export const emptyAlbum = (): AlbumState => ({ photos: [], creations: [], warnings: [], revision: 0, automatic: true });
