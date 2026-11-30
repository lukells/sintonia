// O Spotify só entrega as últimas 50 reproduções e o "top" mais curto é de ~4 semanas.
// Para ter "últimos 7 dias" (estilo Last.fm), guardamos cada reprodução no aparelho.
import { api } from './api';
import type { Paging, Track } from './types';

export type Play = {
  at: number;
  id: string;
  uri: string;
  name: string;
  artists: { id: string; name: string }[];
  img: string;
  ms: number;
};

const KEY = 'sint.plays';
const KEEP_DAYS = 400;

export const loadPlays = (): Play[] => JSON.parse(localStorage.getItem(KEY) ?? '[]');
const save = (p: Play[]) => localStorage.setItem(KEY, JSON.stringify(p));

export type SyncResult = { added: number; gap: boolean };

export async function syncPlays(): Promise<SyncResult> {
  const plays = loadPlays();
  const last = plays.at(-1)?.at ?? 0;
  const res = await api<Paging<{ track: Track | null; played_at: string }>>('/me/player/recently-played', {
    query: { limit: 50 },
  });
  const fresh: Play[] = res.items
    .filter((i) => i.track?.id)
    .map((i) => {
      const t = i.track!;
      return {
        at: Date.parse(i.played_at),
        id: t.id,
        uri: t.uri,
        name: t.name,
        artists: t.artists.map((a) => ({ id: a.id, name: a.name })),
        img: t.album.images.at(-1)?.url ?? '',
        ms: t.duration_ms,
      };
    })
    .filter((p) => p.at > last)
    .sort((a, b) => a.at - b.at);

  // Se todas as 50 são novas, provavelmente perdemos algumas entre uma abertura e outra.
  const gap = last > 0 && fresh.length >= 50;
  const cutoff = Date.now() - KEEP_DAYS * 864e5;
  save([...plays, ...fresh].filter((p) => p.at >= cutoff));
  if (gap) localStorage.setItem('sint.gap', String(Date.now()));
  return { added: fresh.length, gap };
}

export function statsSince(days: number) {
  const since = Date.now() - days * 864e5;
  const ps = loadPlays().filter((p) => p.at >= since);
  const tracks = new Map<string, { play: Play; count: number }>();
  const artists = new Map<string, { name: string; count: number }>();
  const dayKey = (t: number) => new Date(t).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit' });
  const perDay = new Map<string, number>();
  for (let i = Math.min(days, 31) - 1; i >= 0; i--) perDay.set(dayKey(Date.now() - i * 864e5), 0);
  let ms = 0;
  for (const p of ps) {
    ms += p.ms;
    const t = tracks.get(p.id) ?? { play: p, count: 0 };
    t.count++;
    tracks.set(p.id, t);
    for (const a of p.artists) {
      const x = artists.get(a.id) ?? { name: a.name, count: 0 };
      x.count++;
      artists.set(a.id, x);
    }
    const day = dayKey(p.at);
    if (perDay.has(day)) perDay.set(day, perDay.get(day)! + p.ms);
  }
  const byCount = <T extends { count: number }>(m: Map<string, T>) => [...m.values()].sort((a, b) => b.count - a.count);
  return {
    plays: ps.length,
    minutes: Math.round(ms / 60000),
    tracks: byCount(tracks),
    artists: byCount(artists),
    perDay: [...perDay.entries()].map(([day, ms]) => ({ day, minutes: Math.round(ms / 60000) })),
    firstPlay: loadPlays()[0]?.at,
  };
}

export function exportPlays() {
  const blob = new Blob([localStorage.getItem(KEY) ?? '[]'], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `sintonia-historico-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export async function importPlays(file: File) {
  const incoming: Play[] = JSON.parse(await file.text());
  if (!Array.isArray(incoming)) throw new Error('Arquivo inválido');
  const byAt = new Map(loadPlays().map((p) => [p.at, p]));
  for (const p of incoming) if (p && typeof p.at === 'number' && p.id) byAt.set(p.at, p);
  save([...byAt.values()].sort((a, b) => a.at - b.at));
  return incoming.length;
}
