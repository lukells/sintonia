import { api } from '../api';
import { loadPlays, statsSince, syncPlays } from '../history';
import type { Artist, Paging, Track } from '../types';
import { esc, imgOf, spinner, toastErr, trackRow } from '../ui';

type Range = '7d' | 'short_term' | 'medium_term' | 'long_term';
const RANGES: [Range, string][] = [
  ['7d', '7 dias'],
  ['short_term', '4 semanas'],
  ['medium_term', '6 meses'],
  ['long_term', 'Sempre'],
];
let current: Range = '7d';

export function mountStats(el: HTMLElement) {
  el.innerHTML = `<section>
    <h1>Mais ouvidos</h1>
    <div class="seg" role="tablist">${RANGES.map(
      ([k, l]) => `<button role="tab" data-range="${k}">${l}</button>`,
    ).join('')}</div>
    <div class="stats"></div>
  </section>`;
  const out = el.querySelector<HTMLElement>('.stats')!;

  async function show(r: Range) {
    current = r;
    el.querySelectorAll<HTMLElement>('[data-range]').forEach((b) =>
      b.setAttribute('aria-selected', String(b.dataset.range === r)),
    );
    out.innerHTML = spinner();
    try {
      if (r === '7d') await showLocal();
      else await showSpotify(r);
    } catch (e) {
      out.innerHTML = '';
      toastErr(e);
    }
  }

  async function showLocal() {
    await syncPlays().catch(() => {});
    const s = statsSince(7);
    const since = s.firstPlay ? Math.floor((Date.now() - s.firstPlay) / 864e5) : 0;
    const gap = Number(localStorage.getItem('sint.gap') ?? 0) > Date.now() - 7 * 864e5;
    const maxMin = Math.max(1, ...s.perDay.map((d) => d.minutes));
    const note =
      since < 7
        ? `<p class="note">Coletando desde ${since === 0 ? 'hoje' : `há ${since} dia(s)`}. O Spotify só informa as últimas 50 músicas, então o app guarda seu histórico aqui no aparelho; em 7 dias o ranking fica completo.</p>`
        : gap
          ? '<p class="note">Algumas reproduções podem ter ficado de fora: abra o app pelo menos a cada ~3 horas de música.</p>'
          : '';
    out.innerHTML = `${note}
      <div class="kpis"><div><b>${s.plays}</b><small>reproduções</small></div>
        <div><b>${s.minutes.toLocaleString('pt-BR')}</b><small>minutos</small></div>
        <div><b>${s.artists.length}</b><small>artistas</small></div></div>
      <h3>Por dia</h3>
      <ul class="bars">${s.perDay
        .map(
          (d) => `<li><span>${esc(d.day)}</span><i style="width:${(d.minutes / maxMin) * 100}%"></i><em>${d.minutes} min</em></li>`,
        )
        .join('')}</ul>
      <h3>Artistas</h3>
      <ol class="list">${s.artists
        .slice(0, 10)
        .map((a, i) => `<li class="row"><span class="rank">${i + 1}</span><span class="meta"><b>${esc(a.name)}</b></span><em class="count">${a.count}×</em></li>`)
        .join('') || '<li class="muted">Sem dados ainda.</li>'}</ol>
      <h3>Músicas</h3>
      <ol class="list">${s.tracks
        .slice(0, 20)
        .map(({ play: p, count }, i) =>
          trackRow(
            { id: p.id, uri: p.uri, name: p.name, artists: p.artists, album: { images: [{ url: p.img }] }, duration_ms: p.ms } as unknown as Track,
            { rank: i + 1, extra: `${count}×` },
          ),
        )
        .join('') || '<li class="muted">Sem dados ainda.</li>'}</ol>
      <h3>Tocadas recentemente</h3>
      <ul class="list">${loadPlays()
        .slice(-15)
        .reverse()
        .map(
          (p) => `<li class="row"><img src="${esc(p.img)}" alt="" width="40" height="40" loading="lazy">
            <span class="meta"><b>${esc(p.name)}</b><small>${esc(p.artists.map((a) => a.name).join(', '))}</small></span>
            <em class="count">${new Date(p.at).toLocaleString('pt-BR', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</em></li>`,
        )
        .join('')}</ul>`;
  }

  async function showSpotify(r: Range) {
    const [tracks, artists] = await Promise.all([
      api<Paging<Track>>('/me/top/tracks', { query: { time_range: r, limit: 30 } }),
      api<Paging<Artist>>('/me/top/artists', { query: { time_range: r, limit: 20 } }),
    ]);
    const genres = new Map<string, number>();
    artists.items.forEach((a) => a.genres?.forEach((g) => genres.set(g, (genres.get(g) ?? 0) + 1)));
    const topGenres = [...genres.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    out.innerHTML = `
      <h3>Artistas</h3>
      <div class="hscroll">${artists.items
        .map(
          (a, i) => `<div class="card round"><img src="${esc(imgOf(a.images))}" alt="" loading="lazy"><span>${i + 1}. ${esc(a.name)}</span></div>`,
        )
        .join('')}</div>
      ${topGenres.length ? `<h3>Gêneros</h3><div class="chips">${topGenres.map(([g]) => `<span class="chip">${esc(g)}</span>`).join('')}</div>` : ''}
      <h3>Músicas</h3>
      <ol class="list">${tracks.items.map((t, i) => trackRow(t, { rank: i + 1 })).join('')}</ol>`;
  }

  el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-range]');
    if (b) show(b.dataset.range as Range);
  });
  show(current);
}
