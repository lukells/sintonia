// O Spotify removeu /recommendations e /artists/{id}/top-tracks para apps novos,
// então montamos descobertas com a busca, partindo dos seus artistas e gêneros.
import { addToPlaylist, api, createPlaylist, play } from '../api';
import { loadPlays } from '../history';
import type { Artist, Paging, Track } from '../types';
import { I, spinner, toast, toastErr, trackRow } from '../ui';

const rand = (n: number) => Math.floor(Math.random() * n);
const shuffle = <T>(a: T[]) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};

let cache: { familiar: Track[]; fresh: Track[] } | null = null;

async function searchTracks(q: string, offset: number) {
  const r = await api<{ tracks: Paging<Track> }>('/search', { query: { q, type: 'track', limit: 10, offset } });
  return r.tracks.items.filter(Boolean);
}

async function generate() {
  const [topA, topS, topM] = await Promise.all([
    api<Paging<Artist>>('/me/top/artists', { query: { time_range: 'short_term', limit: 30 } }),
    api<Paging<Track>>('/me/top/tracks', { query: { time_range: 'short_term', limit: 50 } }),
    api<Paging<Track>>('/me/top/tracks', { query: { time_range: 'medium_term', limit: 50 } }),
  ]);
  const knownTracks = new Set([...topS.items, ...topM.items].map((t) => t.id));
  loadPlays().forEach((p) => knownTracks.add(p.id));
  const knownArtists = new Set(topA.items.map((a) => a.id));

  const genreCount = new Map<string, number>();
  topA.items.forEach((a) => a.genres?.forEach((g) => genreCount.set(g, (genreCount.get(g) ?? 0) + 1)));
  const genres = shuffle([...genreCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([g]) => g)).slice(0, 4);
  const seeds = shuffle(topA.items).slice(0, 5);

  const [byArtist, byGenre] = await Promise.all([
    Promise.all(seeds.map((a) => searchTracks(`artist:"${a.name}"`, rand(3) * 10).catch(() => []))),
    Promise.all(genres.map((g) => searchTracks(`genre:"${g}"`, rand(5) * 10).catch(() => []))),
  ]);

  const seen = new Set<string>();
  const uniq = (t: Track) => !knownTracks.has(t.id) && !seen.has(t.id) && seen.add(t.id);
  const familiar = shuffle(byArtist.flat().filter(uniq)).slice(0, 20);
  const fresh = shuffle(byGenre.flat().filter((t) => !t.artists.some((a) => knownArtists.has(a.id))).filter(uniq)).slice(0, 20);
  return { familiar, fresh };
}

export function mountDiscover(el: HTMLElement) {
  el.innerHTML = `<section><div class="title-row"><h1>Descobrir</h1>
    <button class="pill regen">${I.compass} Gerar de novo</button></div><div class="disc"></div></section>`;
  const out = el.querySelector<HTMLElement>('.disc')!;

  const block = (key: 'familiar' | 'fresh', title: string, hint: string, list: Track[]) =>
    list.length
      ? `<div class="title-row"><h3>${title}</h3><span>
          <button class="icon" data-all="${key}" aria-label="Tocar tudo">${I.play}</button>
          <button class="icon" data-save="${key}" aria-label="Salvar como playlist">${I.plus}</button></span></div>
        <p class="muted small">${hint}</p>
        <ul class="list">${list.map((t) => trackRow(t)).join('')}</ul>`
      : '';

  async function render(force = false) {
    out.innerHTML = spinner();
    try {
      if (force || !cache) cache = await generate();
      out.innerHTML =
        block('familiar', 'Dos seus artistas', 'Músicas que você ainda não ouviu dos artistas que mais escuta.', cache.familiar) +
          block('fresh', 'Fora da bolha', 'Artistas novos nos gêneros que você curte.', cache.fresh) ||
        '<p class="muted">Ouça mais algumas músicas pra gerar sugestões.</p>';
    } catch (e) {
      out.innerHTML = '';
      toastErr(e);
    }
  }

  el.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('.regen')) return render(true);
    const all = t.closest<HTMLElement>('[data-all]')?.dataset.all as 'familiar' | 'fresh' | undefined;
    const sv = t.closest<HTMLElement>('[data-save]')?.dataset.save as 'familiar' | 'fresh' | undefined;
    if (!cache || (!all && !sv)) return;
    try {
      if (all) {
        await play({ uris: cache[all].map((x) => x.uri) });
        toast('Tocando descobertas');
      } else if (sv) {
        const name = `${sv === 'fresh' ? 'Fora da bolha' : 'Descobertas'} · ${new Date().toLocaleDateString('pt-BR')}`;
        const p = await createPlaylist(name, 'Gerada pelo Sintonia');
        await addToPlaylist(p.id, cache[sv].map((x) => x.uri));
        toast(`Playlist “${name}” criada`);
      }
    } catch (err) {
      toastErr(err);
    }
  });

  render();
}
