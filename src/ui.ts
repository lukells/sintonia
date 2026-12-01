import { addToPlaylist, addToQueue, myEditablePlaylists, play } from './api';
import type { Image, Track } from './types';

export const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const imgOf = (imgs?: Image[] | null, big = false) =>
  imgs?.length ? (big ? imgs[0] : imgs[imgs.length - 1]).url : '';

export const artistsOf = (t: { artists?: { name: string }[] }) => (t.artists ?? []).map((a) => a.name).join(', ');

export const fmtTime = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const svg = (d: string) =>
  `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="currentColor"><path d="${d}"/></svg>`;
export const I = {
  play: svg('M8 5v14l11-7z'),
  pause: svg('M6 5h4v14H6zm8 0h4v14h-4z'),
  next: svg('M6 18l8.5-6L6 6v12zm10-12v12h2V6h-2z'),
  prev: svg('M6 6h2v12H6zm3.5 6l8.5 6V6z'),
  shuffle: svg('M10.6 9.2 5.4 4 4 5.4l5.2 5.2 1.4-1.4zM14.5 4l2 2L4 18.6 5.4 20 18 7.5l2 2V4h-5.5zm.3 9.4-1.4 1.4 3.1 3.1L14.5 20H20v-5.5l-2 2-3.2-3.1z'),
  repeat: svg('M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z'),
  heart: svg('M16.5 3c-1.7 0-3.4.8-4.5 2.1C10.9 3.8 9.2 3 7.5 3 4.4 3 2 5.4 2 8.5c0 3.8 3.4 6.9 8.6 11.5l1.4 1.3 1.4-1.3C18.6 15.4 22 12.3 22 8.5 22 5.4 19.6 3 16.5 3zm-4.4 15.6-.1.1-.1-.1C7.1 14.2 4 11.4 4 8.5 4 6.5 5.5 5 7.5 5c1.5 0 3 1 3.6 2.4h1.9C13.5 6 15 5 16.5 5c2 0 3.5 1.5 3.5 3.5 0 2.9-3.1 5.7-7.9 10.1z'),
  heartOn: svg('M12 21.4l-1.4-1.3C5.4 15.4 2 12.3 2 8.5 2 5.4 4.4 3 7.5 3c1.7 0 3.4.8 4.5 2.1C13.1 3.8 14.8 3 16.5 3 19.6 3 22 5.4 22 8.5c0 3.8-3.4 6.9-8.6 11.6L12 21.4z'),
  queue: svg('M3 6h12v2H3zm0 4h12v2H3zm0 4h8v2H3zm14 0v-4h-2v4h-4v2h4v4h2v-4h4v-2z'),
  plus: svg('M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z'),
  music: svg('M12 3v10.6A4 4 0 1 0 14 17V7h4V3h-6z'),
  search: svg('M15.5 14h-.8l-.3-.3A6.5 6.5 0 1 0 14 15.5l.3.3v.8l5 5 1.5-1.5-5-5zm-6 0a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9z'),
  list: svg('M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z'),
  chart: svg('M5 9h3v10H5zm5.5-5h3v15h-3zM16 13h3v6h-3z'),
  compass: svg('M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm-5.5-2.5 7.5-3.5 3.5-7.5L10 10l-3.5 7.5zM12 11a1 1 0 1 1 0 2 1 1 0 0 1 0-2z'),
  device: svg('M17 1H7a2 2 0 0 0-2 2v18a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V3a2 2 0 0 0-2-2zm0 18H7V5h10v14z'),
  folder: svg('M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-2z'),
  film: svg('M18 4l2 4h-3l-2-4h-2l2 4h-3l-2-4H8l2 4H7L5 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V4h-4z'),
  down: svg('M7.4 8.6 12 13.2l4.6-4.6L18 10l-6 6-6-6z'),
  fullscreen: svg('M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z'),
  more: svg('M12 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm0 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm0 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z'),
};

export function trackRow(t: Track, opts: { ctx?: string; extra?: string; rank?: number } = {}) {
  const u = esc(t.uri);
  return `<li class="row">
    ${opts.rank ? `<span class="rank">${opts.rank}</span>` : ''}
    <button class="row-main" data-act="play" data-uri="${u}"${opts.ctx ? ` data-ctx="${esc(opts.ctx)}"` : ''}>
      <img src="${esc(imgOf(t.album?.images))}" alt="" loading="lazy" width="48" height="48">
      <span class="meta"><b>${esc(t.name)}</b><small>${esc(artistsOf(t))}${opts.extra ? ' · ' + esc(opts.extra) : ''}</small></span>
    </button>
    <button class="icon" data-act="queue" data-uri="${u}" aria-label="Adicionar à fila">${I.queue}</button>
    <button class="icon" data-act="addpl" data-uri="${u}" aria-label="Adicionar à playlist">${I.plus}</button>
  </li>`;
}

export const spinner = () => `<div class="spin" role="status" aria-label="Carregando"></div>`;

let toastTimer = 0;
export function toast(msg: string) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el!.classList.remove('show'), 3200);
}
export const toastErr = (e: unknown) => toast(e instanceof Error ? e.message : String(e));

export function modal(title: string, html: string) {
  const d = document.createElement('dialog');
  d.className = 'sheet';
  d.innerHTML = `<header><h3>${esc(title)}</h3><button class="icon close" aria-label="Fechar">✕</button></header><div class="sheet-body">${html}</div>`;
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', (e) => {
    if (e.target === d || (e.target as HTMLElement).closest('.close')) d.close();
  });
  d.showModal();
  return d;
}

async function pickPlaylist(uri: string) {
  const d = modal('Adicionar à playlist', spinner());
  const body = d.querySelector('.sheet-body')!;
  try {
    const pls = await myEditablePlaylists();
    body.innerHTML = pls.length
      ? `<ul class="list">${pls
          .map(
            (p) => `<li class="row"><button class="row-main" data-pl="${esc(p.id)}">
              <img src="${esc(imgOf(p.images))}" alt="" width="48" height="48"><span class="meta"><b>${esc(p.name)}</b></span></button></li>`,
          )
          .join('')}</ul>`
      : '<p class="muted">Você ainda não tem playlists próprias.</p>';
    body.addEventListener('click', async (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-pl]');
      if (!b) return;
      try {
        await addToPlaylist(b.dataset.pl!, [uri]);
        toast('Adicionada à playlist');
        d.close();
      } catch (err) {
        toastErr(err);
      }
    });
  } catch (err) {
    toastErr(err);
    d.close();
  }
}

/** Ações globais das linhas de música (delegação de eventos). */
document.addEventListener('click', async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!b) return;
  const { act, uri, ctx } = b.dataset;
  try {
    if (act === 'play' && uri) {
      if (ctx) await play({ context_uri: ctx, ...(uri !== ctx ? { offset: { uri } } : {}) });
      else await play({ uris: [uri] });
      toast('Tocando');
    } else if (act === 'queue' && uri) {
      await addToQueue(uri);
      toast('Adicionada à fila');
    } else if (act === 'addpl' && uri) {
      await pickPlaylist(uri);
    }
  } catch (err) {
    toastErr(err);
  }
});
