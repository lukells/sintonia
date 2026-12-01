import {
  canPickDir,
  currentLocal,
  escName,
  flacSupported,
  getDirName,
  getLibrary,
  onLibrary,
  pickDirectory,
  playLocal,
  restoreDir,
  thumbOf,
  useFiles,
  type LocalItem,
} from '../local';
import { I, esc, spinner, toast, toastErr } from '../ui';

const MAX_TILES = 400;
let filter = '';

export function mountLocal(el: HTMLElement) {
  const supportsDirInput = 'webkitdirectory' in document.createElement('input');

  el.innerHTML = `<section>
    <h1>No aparelho</h1>
    <p class="muted small">Escolha uma pasta e o app encontra os arquivos .mp3, .flac e .mp4 dentro dela, inclusive em subpastas.</p>
    <div class="actions src"></div>
    <div class="lib"></div>
    <input type="file" class="fdir" webkitdirectory multiple hidden>
    <input type="file" class="ffiles" multiple accept=".mp3,.flac,.mp4,.m4v,audio/mpeg,audio/flac,audio/x-flac,video/mp4" hidden>
  </section>`;
  const src = el.querySelector<HTMLElement>('.src')!;
  const lib = el.querySelector<HTMLElement>('.lib')!;
  let shown: LocalItem[] = [];
  let io: IntersectionObserver | null = null;

  function renderSources(reopen = false) {
    const name = getDirName();
    src.innerHTML =
      (reopen && name ? `<button class="btn reopen">${I.folder} Abrir “${esc(name)}”</button>` : '') +
      (canPickDir || supportsDirInput ? `<button class="pill pickdir">${I.folder} Escolher pasta</button>` : '') +
      `<button class="pill pickfiles">${I.plus} Escolher arquivos</button>`;
  }

  const visible = (): LocalItem[] => {
    const q = filter.trim().toLowerCase();
    const all = getLibrary();
    return q ? all.filter((it) => (it.name + ' ' + it.folder).toLowerCase().includes(q)) : all;
  };

  function renderLib() {
    const all = getLibrary();
    if (!all.length) {
      io?.disconnect();
      lib.innerHTML = getDirName() ? '<p class="muted">Nenhum .mp3, .flac ou .mp4 encontrado nessa pasta.</p>' : '';
      return;
    }
    const flacWarn = !flacSupported() && all.some((i) => /\.flac$/i.test(i.name));
    lib.innerHTML = `
      ${flacWarn ? '<p class="note">Este navegador não toca FLAC. Use o Chrome atualizado.</p>' : ''}
      <div class="title-row"><h3>${all.length} arquivo(s)</h3><span>
        <button class="icon playall" aria-label="Tocar tudo">${I.play}</button>
        <button class="icon shuffleall" aria-label="Tocar no aleatório">${I.shuffle}</button></span></div>
      <input type="search" class="lq" placeholder="Filtrar por nome ou pasta" value="${esc(filter)}">
      <ul class="grid"></ul>
      <p class="muted small more"></p>`;
    renderGrid();
  }

  function renderGrid() {
    const grid = lib.querySelector<HTMLElement>('.grid');
    if (!grid) return;
    shown = visible();
    const cur = currentLocal();
    grid.innerHTML = shown
      .slice(0, MAX_TILES)
      .map(
        (it, i) => `<li><button class="tile${it === cur ? ' playing' : ''}" data-i="${i}">
          <span class="thumb" data-t="${i}">${it.kind === 'audio' ? I.music : I.film}${it.kind === 'video' ? `<i class="badge">${I.play}</i>` : ''}</span>
          <b>${escName(it)}</b><small>${esc(it.folder)}</small></button></li>`,
      )
      .join('');
    lib.querySelector('.more')!.textContent =
      shown.length > MAX_TILES ? `Mostrando ${MAX_TILES} de ${shown.length}. Use o filtro.` : '';

    // Gera as miniaturas só quando o quadrado aparece na tela.
    io?.disconnect();
    io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const box = e.target as HTMLElement;
          io!.unobserve(box);
          const it = shown[+box.dataset.t!];
          thumbOf(it).then((url) => {
            if (!url || !box.isConnected) return;
            const img = new Image();
            img.alt = '';
            img.onload = () => box.classList.add('has-img');
            img.src = url;
            box.prepend(img);
          });
        }
      },
      { rootMargin: '300px' },
    );
    grid.querySelectorAll('.thumb').forEach((t) => io!.observe(t));
  }

  function markPlaying() {
    const cur = currentLocal();
    lib.querySelectorAll<HTMLElement>('.tile').forEach((t) =>
      t.classList.toggle('playing', shown[+t.dataset.i!] === cur),
    );
  }

  el.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement;
    try {
      if (t.closest('.pickdir')) {
        if (canPickDir) {
          lib.innerHTML = spinner();
          await pickDirectory();
          renderSources();
        } else el.querySelector<HTMLInputElement>('.fdir')!.click();
      } else if (t.closest('.pickfiles')) el.querySelector<HTMLInputElement>('.ffiles')!.click();
      else if (t.closest('.reopen')) {
        lib.innerHTML = spinner();
        if ((await restoreDir(true)) === 'ok') renderSources();
        else renderLib();
      } else if (t.closest('.playall')) playLocal(visible(), 0);
      else if (t.closest('.shuffleall')) playLocal([...visible()].sort(() => Math.random() - 0.5), 0);
      else {
        const tile = t.closest<HTMLElement>('[data-i]');
        if (tile) playLocal(shown, +tile.dataset.i!);
      }
    } catch (err) {
      renderLib();
      if ((err as Error).name !== 'AbortError') toastErr(err);
    }
  });

  el.addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement;
    if (input.type !== 'file' || !input.files?.length) return;
    const n = useFiles(input.files);
    toast(n ? `${n} arquivo(s) encontrados` : 'Nenhum .mp3, .flac ou .mp4 encontrado');
    input.value = '';
  });

  el.addEventListener('input', (e) => {
    const q = e.target as HTMLInputElement;
    if (!q.classList.contains('lq')) return;
    filter = q.value;
    renderGrid();
  });

  const offLib = onLibrary(renderLib);
  window.addEventListener('local-changed', markPlaying);

  renderSources();
  renderLib();
  if (!getLibrary().length && canPickDir) {
    restoreDir(false)
      .then((r) => {
        renderSources(r === 'prompt');
        renderLib();
      })
      .catch(() => {});
  }

  return () => {
    offLib();
    io?.disconnect();
    window.removeEventListener('local-changed', markPlaying);
  };
}
