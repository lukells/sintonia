import { api, createPlaylist, getMe, play } from '../api';
import type { Paging, Playlist, Track } from '../types';
import { I, esc, imgOf, spinner, toast, toastErr, trackRow } from '../ui';

export function mountPlaylists(el: HTMLElement) {
  async function list() {
    el.innerHTML = `<section><div class="title-row"><h1>Playlists</h1>
      <button class="pill new">${I.plus} Nova</button></div><div class="pls">${spinner()}</div></section>`;
    try {
      const res = await api<Paging<Playlist>>('/me/playlists', { query: { limit: 50 } });
      el.querySelector('.pls')!.innerHTML = `<ul class="list">${res.items
        .filter(Boolean)
        .map(
          (p) => `<li class="row"><button class="row-main" data-open="${esc(p.id)}">
            <img src="${esc(imgOf(p.images))}" alt="" loading="lazy" width="48" height="48">
            <span class="meta"><b>${esc(p.name)}</b><small>${esc(p.owner.display_name ?? '')}${p.items ? ` · ${p.items.total} músicas` : ''}</small></span></button>
            <button class="icon" data-act="play" data-uri="${esc(p.uri)}" data-ctx="${esc(p.uri)}" aria-label="Tocar">${I.play}</button></li>`,
        )
        .join('')}</ul>`;
    } catch (e) {
      toastErr(e);
    }
  }

  async function open(id: string) {
    el.innerHTML = `<section>${spinner()}</section>`;
    try {
      const [p, me] = await Promise.all([api<Playlist>(`/playlists/${id}`), getMe()]);
      const own = p.owner.id === me.id || p.collaborative;
      let tracks: Track[] = [];
      if (own) {
        const items = await api<Paging<{ item: Track | null }>>(`/playlists/${id}/items`, { query: { limit: 100 } });
        tracks = items.items.map((i) => i.item).filter((t): t is Track => !!t && t.type === 'track');
      }
      el.innerHTML = `<section>
        <button class="back">‹ Playlists</button>
        <div class="pl-head"><img src="${esc(imgOf(p.images, true))}" alt="" width="140" height="140">
          <div><h1>${esc(p.name)}</h1><p class="muted">${esc(p.owner.display_name ?? '')}</p>
          <div class="actions"><button class="btn" data-act="play" data-uri="${esc(p.uri)}" data-ctx="${esc(p.uri)}">${I.play} Tocar</button>
          <button class="pill shuf">${I.shuffle} Aleatório</button></div></div></div>
        ${
          own
            ? `<ul class="list">${tracks.map((t) => trackRow(t, { ctx: p.uri })).join('')}</ul>`
            : '<p class="muted">O Spotify só mostra as músicas de playlists suas ou colaborativas, mas você pode tocar esta.</p>'
        }
      </section>`;
      el.querySelector('.shuf')!.addEventListener('click', async () => {
        try {
          await api('/me/player/shuffle', { method: 'PUT', query: { state: true } }).catch(() => {});
          await play({ context_uri: p.uri });
          toast('Tocando no aleatório');
        } catch (e) {
          toastErr(e);
        }
      });
    } catch (e) {
      toastErr(e);
      list();
    }
  }

  el.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement;
    const o = t.closest<HTMLElement>('[data-open]');
    if (o) open(o.dataset.open!);
    else if (t.closest('.back')) list();
    else if (t.closest('.new')) {
      const name = prompt('Nome da nova playlist:');
      if (!name?.trim()) return;
      try {
        await createPlaylist(name.trim());
        toast('Playlist criada');
        list();
      } catch (err) {
        toastErr(err);
      }
    }
  });

  list();
}
