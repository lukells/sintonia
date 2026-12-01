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
  useFiles,
  type LocalItem,
} from '../local';
import { I, esc, spinner, toast, toastErr } from '../ui';

const MAX_ROWS = 400;
let filter = '';

export function mountLocal(el: HTMLElement) {
  const dirInput = document.createElement('input');
  const supportsDirInput = 'webkitdirectory' in dirInput;

  el.innerHTML = `<section>
    <h1>No aparelho</h1>
    <p class="muted small">Escolha uma pasta e o app encontra os arquivos .flac e .mp4 dentro dela, inclusive em subpastas.</p>
    <div class="actions src"></div>
    <div class="lib"></div>
    <input type="file" class="fdir" webkitdirectory multiple hidden>
    <input type="file" class="ffiles" multiple accept=".mp4,.m4v,.flac,video/mp4,audio/flac,audio/x-flac" hidden>
  </section>`;
  const src = el.querySelector<HTMLElement>('.src')!;
  const lib = el.querySelector<HTMLElement>('.lib')!;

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

  function renderList() {
    const all = getLibrary();
    if (!all.length) {
      lib.innerHTML = getDirName()
        ? '<p class="muted">Nenhum .flac ou .mp4 encontrado nessa pasta.</p>'
        : '';
      return;
    }
    const items = visible();
    const cur = currentLocal();
    const flacWarn = !flacSupported() && all.some((i) => i.kind === 'audio');
    lib.innerHTML = `
      ${flacWarn ? '<p class="note">Este navegador não toca FLAC. Use o Chrome atualizado.</p>' : ''}
      <div class="title-row"><h3>${all.length} arquivo(s)</h3><span>
        <button class="icon playall" aria-label="Tocar tudo">${I.play}</button>
        <button class="icon shuffleall" aria-label="Tocar no aleatório">${I.shuffle}</button></span></div>
      <input type="search" class="lq" placeholder="Filtrar por nome ou pasta" value="${esc(filter)}">
      <ul class="list">${items
        .slice(0, MAX_ROWS)
        .map(
          (it, i) => `<li class="row${it === cur ? ' playing' : ''}"><button class="row-main" data-i="${i}">
            <span class="ficon">${it.kind === 'audio' ? I.music : I.film}</span>
            <span class="meta"><b>${escName(it)}</b><small>${esc(it.folder)}</small></span></button></li>`,
        )
        .join('')}</ul>
      ${items.length > MAX_ROWS ? `<p class="muted small">Mostrando ${MAX_ROWS} de ${items.length}. Use o filtro.</p>` : ''}`;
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
        else renderList();
      } else if (t.closest('.playall')) playLocal(visible(), 0);
      else if (t.closest('.shuffleall')) {
        const list = [...visible()].sort(() => Math.random() - 0.5);
        playLocal(list, 0);
      } else {
        const row = t.closest<HTMLElement>('[data-i]');
        if (row) playLocal(visible(), +row.dataset.i!);
      }
    } catch (err) {
      renderList();
      if ((err as Error).name !== 'AbortError') toastErr(err);
    }
  });

  el.addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement;
    if (input.type !== 'file' || !input.files?.length) return;
    const n = useFiles(input.files);
    toast(n ? `${n} arquivo(s) encontrados` : 'Nenhum .flac ou .mp4 encontrado');
    input.value = '';
  });

  el.addEventListener('input', (e) => {
    const q = e.target as HTMLInputElement;
    if (!q.classList.contains('lq')) return;
    filter = q.value;
    const pos = q.selectionStart;
    renderList();
    const nq = el.querySelector<HTMLInputElement>('.lq')!;
    nq.focus();
    nq.setSelectionRange(pos, pos);
  });

  const offLib = onLibrary(renderList);
  const onLocal = () => renderList();
  window.addEventListener('local-changed', onLocal);

  renderSources();
  renderList();
  if (!getLibrary().length && canPickDir) {
    restoreDir(false)
      .then((r) => {
        renderSources(r === 'prompt');
        renderList();
      })
      .catch(() => {});
  }

  return () => {
    offLib();
    window.removeEventListener('local-changed', onLocal);
  };
}
