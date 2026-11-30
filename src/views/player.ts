import { api } from '../api';
import type { Device, Episode, PlayerState, Track } from '../types';
import { I, artistsOf, esc, fmtTime, imgOf, modal, toast, toastErr, trackRow } from '../ui';

const isTrack = (i: Track | Episode): i is Track => i.type === 'track';

export function mountPlayer(el: HTMLElement) {
  el.innerHTML = `<section class="player">
    <div class="np-empty" hidden></div>
    <div class="np" hidden>
      <img class="cover" alt="" width="600" height="600">
      <div class="np-head">
        <div class="np-title"><h2></h2><p></p></div>
        <button class="icon like" aria-label="Curtir"></button>
      </div>
      <input type="range" class="seek" min="0" max="1000" value="0" aria-label="Posição da música">
      <div class="times"><span class="cur">0:00</span><span class="dur">0:00</span></div>
      <div class="controls">
        <button class="icon shuffle" aria-label="Aleatório">${I.shuffle}</button>
        <button class="icon prev" aria-label="Anterior">${I.prev}</button>
        <button class="big toggle" aria-label="Tocar/pausar"></button>
        <button class="icon next" aria-label="Próxima">${I.next}</button>
        <button class="icon repeat" aria-label="Repetir">${I.repeat}<i class="rep1">1</i></button>
      </div>
      <button class="device">${I.device}<span></span></button>
      <h3>A seguir</h3>
      <ul class="list queue"></ul>
    </div>
  </section>`;

  const $ = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)!;
  const seek = $<HTMLInputElement>('.seek');
  let st: PlayerState | null = null;
  let fetchedAt = 0;
  let dragging = false;
  let lastId = '';
  let liked = false;

  const progress = () =>
    !st?.item ? 0 : Math.min(st.item.duration_ms, (st.progress_ms ?? 0) + (st.is_playing ? Date.now() - fetchedAt : 0));

  function tick() {
    if (!st?.item || dragging) return;
    const p = progress();
    seek.value = String(Math.round((p / st.item.duration_ms) * 1000));
    $('.cur').textContent = fmtTime(p);
  }

  async function refresh() {
    try {
      st = await api<PlayerState | null>('/me/player', { query: { additional_types: 'episode' } });
      fetchedAt = Date.now();
      render();
    } catch (e) {
      toastErr(e);
    }
  }

  async function renderEmpty() {
    const box = $('.np-empty');
    $('.np').hidden = true;
    box.hidden = false;
    box.innerHTML = `<div class="empty-card">${I.music}<h2>Nada tocando</h2>
      <p class="muted">Abra o Spotify no celular (ou em outro aparelho) e escolha onde tocar.</p>
      <a class="btn" href="spotify:">Abrir Spotify</a><ul class="list devices"></ul></div>`;
    try {
      const { devices } = await api<{ devices: Device[] }>('/me/player/devices');
      box.querySelector('.devices')!.innerHTML = devices
        .filter((d) => d.id)
        .map((d) => `<li><button class="pill" data-dev="${esc(d.id)}">${I.device} Tocar em ${esc(d.name)}</button></li>`)
        .join('');
    } catch {}
  }

  function render() {
    if (!st?.item) return void renderEmpty();
    $('.np-empty').hidden = true;
    $('.np').hidden = false;
    const it = st.item;
    const imgs = isTrack(it) ? it.album.images : it.images;
    const cover = $<HTMLImageElement>('.cover');
    const src = imgOf(imgs, true);
    if (cover.src !== src) cover.src = src;
    $('.np-title h2').textContent = it.name;
    $('.np-title p').textContent = isTrack(it) ? artistsOf(it) : (it.show?.name ?? '');
    $('.dur').textContent = fmtTime(it.duration_ms);
    $('.toggle').innerHTML = st.is_playing ? I.pause : I.play;
    $('.shuffle').classList.toggle('on', st.shuffle_state);
    $('.repeat').classList.toggle('on', st.repeat_state !== 'off');
    $('.repeat').classList.toggle('one', st.repeat_state === 'track');
    $('.device span').textContent = st.device?.name ?? '';
    tick();
    if (it.id !== lastId) {
      lastId = it.id;
      loadQueue();
      loadLiked(it.uri);
    }
  }

  async function loadLiked(uri: string) {
    try {
      const r = await api<boolean[]>('/me/library/contains', { query: { uris: uri } });
      liked = !!r?.[0];
    } catch {
      liked = false;
    }
    $('.like').innerHTML = liked ? I.heartOn : I.heart;
    $('.like').classList.toggle('on', liked);
  }

  async function loadQueue() {
    try {
      const q = await api<{ queue: (Track | Episode)[] }>('/me/player/queue');
      $('.queue').innerHTML =
        q.queue
          .filter(isTrack)
          .slice(0, 10)
          .map((t) => trackRow(t))
          .join('') || '<li class="muted">Fila vazia</li>';
    } catch {}
  }

  const cmd = async (path: string, method: string, query?: Record<string, string | number>) => {
    try {
      await api(path, { method, query });
      setTimeout(refresh, 350);
    } catch (e) {
      toastErr(e);
    }
  };

  el.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('.toggle')) {
      if (st) {
        st.progress_ms = progress();
        fetchedAt = Date.now();
        st.is_playing = !st.is_playing;
        render();
        cmd(st.is_playing ? '/me/player/play' : '/me/player/pause', 'PUT');
      }
    } else if (t.closest('.next')) cmd('/me/player/next', 'POST');
    else if (t.closest('.prev')) cmd('/me/player/previous', 'POST');
    else if (t.closest('.shuffle')) cmd('/me/player/shuffle', 'PUT', { state: String(!st?.shuffle_state) });
    else if (t.closest('.repeat')) {
      const next = { off: 'context', context: 'track', track: 'off' } as const;
      cmd('/me/player/repeat', 'PUT', { state: next[st?.repeat_state ?? 'off'] });
    } else if (t.closest('.like') && st?.item) {
      try {
        await api('/me/library', { method: liked ? 'DELETE' : 'PUT', query: { uris: st.item.uri } });
        toast(liked ? 'Removida das curtidas' : 'Curtida');
        loadLiked(st.item.uri);
      } catch (err) {
        toastErr(err);
      }
    } else if (t.closest('.device')) pickDevice();
    else {
      const dev = t.closest<HTMLElement>('[data-dev]');
      if (dev) transfer(dev.dataset.dev!);
    }
  });

  async function transfer(id: string) {
    try {
      await api('/me/player', { method: 'PUT', body: { device_ids: [id], play: true } });
      setTimeout(refresh, 600);
    } catch (e) {
      toastErr(e);
    }
  }

  async function pickDevice() {
    try {
      const { devices } = await api<{ devices: Device[] }>('/me/player/devices');
      const d = modal(
        'Tocar em',
        `<ul class="list">${devices
          .filter((x) => x.id)
          .map(
            (x) =>
              `<li><button class="pill${x.is_active ? ' on' : ''}" data-dev="${esc(x.id)}">${I.device} ${esc(x.name)}</button></li>`,
          )
          .join('')}</ul>`,
      );
      d.addEventListener('click', (e) => {
        const b = (e.target as HTMLElement).closest<HTMLElement>('[data-dev]');
        if (b) {
          transfer(b.dataset.dev!);
          d.close();
        }
      });
    } catch (e) {
      toastErr(e);
    }
  }

  seek.addEventListener('input', () => {
    dragging = true;
    if (st?.item) $('.cur').textContent = fmtTime((+seek.value / 1000) * st.item.duration_ms);
  });
  seek.addEventListener('change', async () => {
    if (!st?.item) return;
    const pos = Math.round((+seek.value / 1000) * st.item.duration_ms);
    st.progress_ms = pos;
    fetchedAt = Date.now();
    dragging = false;
    cmd('/me/player/seek', 'PUT', { position_ms: pos });
  });

  const onChange = () => setTimeout(refresh, 500);
  window.addEventListener('player-changed', onChange);
  refresh();
  const poll = setInterval(() => !document.hidden && refresh(), 4000);
  const ticker = setInterval(tick, 500);
  return () => {
    clearInterval(poll);
    clearInterval(ticker);
    window.removeEventListener('player-changed', onChange);
  };
}
