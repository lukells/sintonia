import { getToken, isLoggedIn, logout } from './auth';
import type { Device, Me, Playlist, Paging } from './types';

export class ApiError extends Error {
  constructor(
    public status: number,
    msg: string,
  ) {
    super(msg);
  }
}

type Opts = { method?: string; body?: unknown; query?: Record<string, string | number | boolean | undefined> };

export async function api<T = unknown>(path: string, opts: Opts = {}): Promise<T> {
  const token = await getToken();
  if (!token) {
    if (!isLoggedIn()) location.reload();
    throw new ApiError(401, 'Sem conexão com o Spotify');
  }
  const url = new URL('https://api.spotify.com/v1' + path);
  for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined) url.searchParams.set(k, String(v));
  const hasBody = opts.body !== undefined;
  const r = await fetch(url, {
    method: opts.method ?? 'GET',
    headers: { Authorization: 'Bearer ' + token, ...(hasBody ? { 'Content-Type': 'application/json' } : {}) },
    body: hasBody ? JSON.stringify(opts.body) : undefined,
  });
  if (r.status === 401) {
    logout();
    location.reload();
  }
  const text = await r.text();
  if (!r.ok) {
    let msg = text;
    try {
      msg = JSON.parse(text).error?.message ?? text;
    } catch {}
    if (r.status === 429) msg = 'Muitas requisições, espere um pouco.';
    throw new ApiError(r.status, msg || 'Erro ' + r.status);
  }
  if (!text) return null as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null as T;
  }
}

let meCache: Promise<Me> | null = null;
export const getMe = () => (meCache ??= api<Me>('/me'));

/** Toca algo; se não houver dispositivo ativo, tenta o primeiro disponível. */
export async function play(body: object) {
  try {
    await api('/me/player/play', { method: 'PUT', body });
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 404) throw e;
    const { devices } = await api<{ devices: Device[] }>('/me/player/devices');
    const d = devices.find((d) => d.id);
    if (!d) throw new Error('Nenhum dispositivo encontrado. Abra o Spotify no celular e toque qualquer música uma vez.');
    await api('/me/player/play', { method: 'PUT', query: { device_id: d.id! }, body });
  }
  window.dispatchEvent(new Event('player-changed'));
}

export const addToQueue = (uri: string) => api('/me/player/queue', { method: 'POST', query: { uri } });

/** Playlists onde dá pra adicionar músicas (suas ou colaborativas). */
export async function myEditablePlaylists(): Promise<Playlist[]> {
  const [me, res] = await Promise.all([getMe(), api<Paging<Playlist>>('/me/playlists', { query: { limit: 50 } })]);
  return res.items.filter((p) => p && (p.owner.id === me.id || p.collaborative));
}

export async function addToPlaylist(playlistId: string, uris: string[]) {
  for (let i = 0; i < uris.length; i += 100)
    await api(`/playlists/${playlistId}/items`, { method: 'POST', body: { uris: uris.slice(i, i + 100) } });
}

export async function createPlaylist(name: string, description = ''): Promise<Playlist> {
  return api<Playlist>('/me/playlists', { method: 'POST', body: { name, description, public: false } });
}
