import { api } from '../api';
import type { Album, Artist, Paging, Track } from '../types';
import { esc, imgOf, spinner, toastErr, trackRow } from '../ui';

type SearchRes = { tracks?: Paging<Track>; artists?: Paging<Artist>; albums?: Paging<Album> };

let lastQuery = '';

export function mountSearch(el: HTMLElement) {
  el.innerHTML = `<section>
    <h1>Buscar</h1>
    <input type="search" class="q" placeholder="Músicas, artistas, álbuns" autocomplete="off" enterkeyhint="search">
    <div class="results"></div>
  </section>`;
  const input = el.querySelector<HTMLInputElement>('.q')!;
  const out = el.querySelector<HTMLElement>('.results')!;
  let timer = 0;
  let seq = 0;

  async function run(q: string) {
    lastQuery = q;
    if (!q.trim()) return void (out.innerHTML = '');
    const my = ++seq;
    out.innerHTML = spinner();
    try {
      const r = await api<SearchRes>('/search', { query: { q, type: 'track,artist,album', limit: 10 } });
      if (my !== seq) return;
      const tracks = r.tracks?.items.filter(Boolean) ?? [];
      const artists = r.artists?.items.filter(Boolean) ?? [];
      const albums = r.albums?.items.filter(Boolean) ?? [];
      out.innerHTML =
        (artists.length
          ? `<h3>Artistas</h3><div class="hscroll">${artists
              .map(
                (a) => `<button class="card round" data-artist="${esc(a.name)}">
                  <img src="${esc(imgOf(a.images))}" alt="" loading="lazy"><span>${esc(a.name)}</span></button>`,
              )
              .join('')}</div>`
          : '') +
        (tracks.length ? `<h3>Músicas</h3><ul class="list">${tracks.map((t) => trackRow(t)).join('')}</ul>` : '') +
        (albums.length
          ? `<h3>Álbuns</h3><div class="hscroll">${albums
              .map(
                (a) => `<button class="card" data-act="play" data-uri="${esc(a.uri)}" data-ctx="${esc(a.uri)}">
                  <img src="${esc(imgOf(a.images))}" alt="" loading="lazy"><span>${esc(a.name)}</span></button>`,
              )
              .join('')}</div>`
          : '') || '<p class="muted">Nada encontrado.</p>';
    } catch (e) {
      out.innerHTML = '';
      toastErr(e);
    }
  }

  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => run(input.value), 350);
  });
  out.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-artist]');
    if (a) {
      input.value = `artist:"${a.dataset.artist}"`;
      run(input.value);
    }
  });

  input.value = lastQuery;
  if (lastQuery) run(lastQuery);
  else input.focus();
}
