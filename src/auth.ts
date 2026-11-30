// Login com Authorization Code + PKCE (sem servidor, sem client secret).
const SCOPES = [
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-read-currently-playing',
  'user-read-recently-played',
  'user-top-read',
  'playlist-read-private',
  'playlist-read-collaborative',
  'playlist-modify-private',
  'playlist-modify-public',
  'user-library-read',
  'user-library-modify',
].join(' ');

type Tok = { access_token: string; refresh_token: string; expires_at: number };
const TOK = 'sint.token';
const CID = 'sint.client_id';
const VER = 'sint.verifier';

/** Pasta da página atual, ex.: https://usuario.github.io/sintonia/ */
export const redirectUri = () => location.origin + location.pathname.replace(/[^/]*$/, '');

export const getClientId = () =>
  localStorage.getItem(CID) || (import.meta.env.VITE_SPOTIFY_CLIENT_ID as string | undefined) || '';
export const setClientId = (id: string) => localStorage.setItem(CID, id.trim());

const load = (): Tok | null => JSON.parse(localStorage.getItem(TOK) ?? 'null');
export const isLoggedIn = () => load() !== null;
export const logout = () => localStorage.removeItem(TOK);

function b64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function login() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(64)));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  localStorage.setItem(VER, verifier);
  const p = new URLSearchParams({
    client_id: getClientId(),
    response_type: 'code',
    redirect_uri: redirectUri(),
    code_challenge_method: 'S256',
    code_challenge: b64url(new Uint8Array(digest)),
    scope: SCOPES,
  });
  location.assign('https://accounts.spotify.com/authorize?' + p);
}

class TokenError extends Error {
  constructor(public status: number) {
    super('Falha ao obter token (' + status + ')');
  }
}

async function tokenRequest(body: Record<string, string>): Promise<Tok> {
  const r = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: getClientId(), ...body }),
  });
  if (!r.ok) throw new TokenError(r.status);
  const j = await r.json();
  const t: Tok = {
    access_token: j.access_token,
    refresh_token: j.refresh_token ?? load()?.refresh_token ?? '',
    expires_at: Date.now() + (j.expires_in - 60) * 1000,
  };
  localStorage.setItem(TOK, JSON.stringify(t));
  return t;
}

/** Troca o ?code= da volta do login por tokens. */
export async function handleCallback() {
  const q = new URLSearchParams(location.search);
  const code = q.get('code');
  const err = q.get('error');
  if (!code && !err) return;
  history.replaceState(null, '', location.pathname);
  if (err) throw new Error('Login cancelado: ' + err);
  const verifier = localStorage.getItem(VER);
  if (!verifier) throw new Error('Login expirou, tente de novo.');
  await tokenRequest({ grant_type: 'authorization_code', code: code!, redirect_uri: redirectUri(), code_verifier: verifier });
  localStorage.removeItem(VER);
}

let refreshing: Promise<Tok> | null = null;

export async function getToken(): Promise<string | null> {
  const t = load();
  if (!t) return null;
  if (Date.now() < t.expires_at) return t.access_token;
  refreshing ??= tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh_token }).finally(
    () => (refreshing = null),
  );
  try {
    return (await refreshing).access_token;
  } catch (e) {
    if (e instanceof TokenError && e.status === 400) logout(); // refresh token revogado
    return null;
  }
}
