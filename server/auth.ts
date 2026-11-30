import { OAuth2Client, CodeChallengeMethod } from 'google-auth-library';
import { configuration, requireConfiguration } from './config';
import { cookie, cookieHeader, digest, HttpError, pkceChallenge, randomToken, safeEqual, verifyMutation } from './security';
import { getJSON, setJSON, store, getGrant, setGrant } from './storage';
import type { OAuthState, Session } from './types';

const SID = 'life_session', STATE = 'life_oauth';
const scopes = ['openid', 'email'];
export const oauthClient = () => {
  const config = requireConfiguration();
  return new OAuth2Client(config.clientId, config.clientSecret, config.callback);
};

export async function sessionFor(request: Request): Promise<Session | null> {
  const token = cookie(request, SID);
  if (!/^[\w-]{43}$/.test(token)) return null;
  const session = await getJSON<Session>(`private/sessions/${digest(token)}`);
  if (!session || session.expiresAt < Date.now() || !configuration().allowed.has(session.email)) return null;
  return session;
}

export async function requireSession(request: Request, owner = false, mutation = false): Promise<Session> {
  const config = requireConfiguration();
  const session = await sessionFor(request);
  if (!session) throw new HttpError(401, 'Inicia sesión para abrir sus recuerdos privados.');
  if (owner && session.email !== config.owner) throw new HttpError(403, 'Solo el propietario puede cambiar la conexión de Drive.');
  if (mutation) verifyMutation(request, config.origin, session.csrf);
  return session;
}

export async function beginOAuth(request: Request, mode: OAuthState['mode']): Promise<Response> {
  const config = requireConfiguration();
  if (mode === 'drive') await requireSession(request, true, true);
  const state = randomToken(), verifier = randomToken();
  await setJSON(`private/oauth/${digest(state)}`, { verifier, mode, expiresAt: Date.now() + 10 * 60_000 } satisfies OAuthState);
  const url = oauthClient().generateAuthUrl({
    redirect_uri: config.callback,
    access_type: mode === 'drive' ? 'offline' : 'online',
    scope: mode === 'drive' ? [...scopes, 'https://www.googleapis.com/auth/drive.readonly'] : scopes,
    prompt: mode === 'drive' ? 'consent select_account' : 'select_account',
    state,
    code_challenge: pkceChallenge(verifier),
    code_challenge_method: CodeChallengeMethod.S256,
    include_granted_scopes: false,
  });
  const headers = { 'Set-Cookie': cookieHeader(STATE, state, 600, config.origin), 'Cache-Control': 'no-store' };
  return mode === 'drive'
    ? Response.json({ url }, { headers })
    : new Response(null, { status: 302, headers: { ...headers, Location: url } });
}

export async function finishOAuth(request: Request): Promise<Response> {
  const config = requireConfiguration();
  const url = new URL(request.url);
  const state = url.searchParams.get('state') ?? '';
  if (!state || !safeEqual(state, cookie(request, STATE))) throw new HttpError(400, 'La autorización no coincide con esta pestaña. Vuelve a iniciar sesión.');
  const key = `private/oauth/${digest(state)}`;
  const pending = await getJSON<OAuthState>(key);
  await store().delete(key);
  if (!pending || pending.expiresAt < Date.now()) throw new HttpError(400, 'La autorización caducó. Vuelve a iniciar sesión.');
  const headers = new Headers({ 'Cache-Control': 'no-store', Location: `${config.origin}/#album` });
  headers.append('Set-Cookie', cookieHeader(STATE, '', 0, config.origin));
  if (url.searchParams.get('error') || !url.searchParams.get('code')) {
    headers.set('Location', `${config.origin}/?connection=cancelled#admin`);
    return new Response(null, { status: 302, headers });
  }
  const client = oauthClient();
  let tokens;
  try { ({ tokens } = await client.getToken({ code: url.searchParams.get('code')!, codeVerifier: pending.verifier, redirect_uri: config.callback })); }
  catch { throw new HttpError(400, 'Google no pudo completar la autorización. Comprueba el cliente web y su URI de redirección.'); }
  if (!tokens.id_token) throw new HttpError(401, 'Google no devolvió una identidad válida.');
  const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: config.clientId });
  const identity = ticket.getPayload();
  const email = identity?.email?.toLowerCase() ?? '';
  if (!identity?.email_verified || !config.allowed.has(email) || (pending.mode === 'drive' && email !== config.owner)) {
    if (tokens.access_token) void client.revokeToken(tokens.access_token).catch(() => undefined);
    throw new HttpError(403, 'Esta cuenta no tiene acceso al álbum. Usa una de las cuentas autorizadas.');
  }
  if (pending.mode === 'drive') {
    if (!tokens.scope?.split(' ').includes('https://www.googleapis.com/auth/drive.readonly')) throw new HttpError(403, 'Concede el permiso de lectura de Drive para sincronizar la carpeta.');
    const previous = await getGrant();
    const refreshToken = tokens.refresh_token || (previous?.email === email ? previous.refreshToken : '');
    if (!refreshToken) throw new HttpError(400, 'Google no concedió acceso sin conexión. Vuelve a conectar Drive y acepta los permisos.');
    await setGrant({ refreshToken, email, connectedAt: new Date().toISOString() });
  }
  const sessionId = randomToken();
  await setJSON(`private/sessions/${digest(sessionId)}`, { email, csrf: randomToken(), expiresAt: Date.now() + 30 * 86_400_000 } satisfies Session);
  headers.append('Set-Cookie', cookieHeader(SID, sessionId, 30 * 86400, config.origin));
  headers.set('Location', `${config.origin}/#${pending.mode === 'drive' ? 'admin' : 'album'}`);
  return new Response(null, { status: 302, headers });
}

export async function logout(request: Request): Promise<Response> {
  await requireSession(request, false, true);
  await store().delete(`private/sessions/${digest(cookie(request, SID))}`);
  return Response.json({ ok: true }, { headers: { 'Set-Cookie': cookieHeader(SID, '', 0, configuration().origin), 'Cache-Control': 'no-store' } });
}
