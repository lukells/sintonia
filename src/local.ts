// Mídia local (.mp3 / .flac / .mp4): biblioteca, tags, miniaturas e um player global
// que continua tocando ao trocar de aba.
import { flacTags, type Tags } from './flac';
import { id3Tags } from './id3';
import { I, esc, fmtTime, toast } from './ui';

export type LocalItem = {
  name: string;
  folder: string;
  kind: 'audio' | 'video';
  file?: File;
  handle?: FileSystemFileHandle;
};

export const MEDIA_EXT = /\.(mp3|flac|mp4|m4v)$/i;
const stripExt = (n: string) => n.replace(/\.[^.]+$/, '');
const kindOf = (n: string): LocalItem['kind'] => (/\.(flac|mp3)$/i.test(n) ? 'audio' : 'video');
const fileOf = (it: LocalItem) => (it.file ? Promise.resolve(it.file) : it.handle!.getFile());

/* ---------- Tags (cache por arquivo) ---------- */
const tagCache = new WeakMap<LocalItem, Promise<Tags>>();
function tagsOf(it: LocalItem, file: File): Promise<Tags> {
  let p = tagCache.get(it);
  if (!p) {
    const read = /\.flac$/i.test(it.name) ? flacTags : /\.mp3$/i.test(it.name) ? id3Tags : null;
    p = read ? read(file).catch((): Tags => ({})) : Promise.resolve({});
    tagCache.set(it, p);
  }
  return p;
}

/* ---------- Miniaturas: capa do álbum ou um frame do vídeo ---------- */
const THUMB = 360;
const thumbCache = new WeakMap<LocalItem, Promise<string>>();
let active = 0;
const waiting: (() => void)[] = [];
async function limit<T>(f: () => Promise<T>): Promise<T> {
  if (active >= 2) await new Promise<void>((r) => waiting.push(r));
  active++;
  try {
    return await f();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

function drawCover(src: CanvasImageSource, w: number, h: number): Promise<string> {
  const c = document.createElement('canvas');
  c.width = c.height = THUMB;
  const k = Math.max(THUMB / w, THUMB / h);
  c.getContext('2d')!.drawImage(src, (THUMB - w * k) / 2, (THUMB - h * k) / 2, w * k, h * k);
  return new Promise((res) => c.toBlob((b) => res(b ? URL.createObjectURL(b) : ''), 'image/jpeg', 0.8));
}

async function shrink(img: Blob) {
  try {
    const bmp = await createImageBitmap(img);
    const url = await drawCover(bmp, bmp.width, bmp.height);
    bmp.close();
    return url;
  } catch {
    return URL.createObjectURL(img);
  }
}

const once = (el: HTMLMediaElement, ev: string, ms: number) =>
  new Promise<void>((res, rej) => {
    const t = setTimeout(() => rej(new Error('timeout')), ms);
    el.addEventListener(ev, () => (clearTimeout(t), res()), { once: true });
    el.addEventListener('error', () => (clearTimeout(t), rej(new Error('erro'))), { once: true });
  });

async function videoFrame(file: File) {
  const url = URL.createObjectURL(file);
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'metadata';
  v.src = url;
  try {
    await once(v, 'loadedmetadata', 8000);
    if (!v.videoWidth) return '';
    v.currentTime = Math.min((v.duration || 0) * 0.1, 10) || 0.1;
    await once(v, 'seeked', 8000);
    return await drawCover(v, v.videoWidth, v.videoHeight);
  } catch {
    return '';
  } finally {
    v.removeAttribute('src');
    v.load();
    URL.revokeObjectURL(url);
  }
}

export function thumbOf(it: LocalItem): Promise<string> {
  let p = thumbCache.get(it);
  if (!p) {
    p = limit(async () => {
      const file = await fileOf(it);
      if (it.kind === 'video') return videoFrame(file);
      const t = await tagsOf(it, file);
      return t.picture ? shrink(t.picture) : '';
    }).catch(() => '');
    thumbCache.set(it, p);
  }
  return p;
}

/* ---------- IndexedDB mínimo (guarda a pasta escolhida) ---------- */
function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open('sintonia', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await idb();
  return new Promise((res, rej) => {
    const q = db.transaction('kv').objectStore('kv').get(key);
    q.onsuccess = () => res(q.result as T);
    q.onerror = () => rej(q.error);
  });
}
async function idbSet(key: string, value: unknown) {
  const db = await idb();
  return new Promise<void>((res, rej) => {
    const t = db.transaction('kv', 'readwrite');
    t.objectStore('kv').put(value, key);
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
  });
}

/* ---------- Biblioteca ---------- */
let library: LocalItem[] = [];
let dirName = '';
const listeners = new Set<() => void>();
export const onLibrary = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));
export const getLibrary = () => library;
export const getDirName = () => dirName;

function setLibrary(items: LocalItem[], name: string) {
  const coll = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });
  library = items.sort((a, b) => coll.compare(a.folder, b.folder) || coll.compare(a.name, b.name));
  dirName = name;
  listeners.forEach((f) => f());
}

export const canPickDir = typeof window.showDirectoryPicker === 'function';

async function* walk(dir: FileSystemDirectoryHandle, folder: string): AsyncGenerator<LocalItem> {
  for await (const [name, h] of dir.entries()) {
    if (name.startsWith('._')) continue; // lixo de metadados do macOS
    if (h.kind === 'directory') yield* walk(h as FileSystemDirectoryHandle, folder ? `${folder}/${name}` : name);
    else if (MEDIA_EXT.test(name))
      yield { name, folder: folder || dir.name, kind: kindOf(name), handle: h as FileSystemFileHandle };
  }
}

async function scanDir(dir: FileSystemDirectoryHandle) {
  const items: LocalItem[] = [];
  for await (const it of walk(dir, '')) items.push(it);
  setLibrary(items, dir.name);
}

export async function pickDirectory() {
  const dir = await window.showDirectoryPicker({ id: 'sintonia-midia', mode: 'read' });
  await idbSet('dir', dir).catch(() => {});
  await scanDir(dir);
}

/** Reabre a pasta escolhida antes. Sem gesto do usuário, só funciona se a permissão já estiver dada. */
export async function restoreDir(interactive: boolean): Promise<'ok' | 'prompt' | 'none'> {
  const dir = await idbGet<FileSystemDirectoryHandle>('dir').catch(() => undefined);
  if (!dir) return 'none';
  dirName = dir.name;
  let perm = await dir.queryPermission({ mode: 'read' });
  if (perm !== 'granted' && interactive) perm = await dir.requestPermission({ mode: 'read' });
  if (perm !== 'granted') return 'prompt';
  await scanDir(dir);
  return 'ok';
}

export function useFiles(files: FileList) {
  const items: LocalItem[] = [];
  for (const file of Array.from(files)) {
    if (!MEDIA_EXT.test(file.name) || file.name.startsWith('._')) continue;
    const rel = file.webkitRelativePath;
    const folder = rel ? rel.split('/').slice(0, -1).join('/') : 'Arquivos escolhidos';
    items.push({ name: file.name, folder, kind: kindOf(file.name), file });
  }
  setLibrary(items, items[0]?.folder.split('/')[0] ?? '');
  return items.length;
}

/* ---------- Player global ---------- */
let queue: LocalItem[] = [];
let idx = -1;
let srcUrl = '';
let artUrl = '';
let meta = { title: '', artist: '', album: '' };
let panel: HTMLElement | null = null;
let seeking = false;

const media = document.createElement('video');
media.playsInline = true;
media.preload = 'metadata';
media.className = 'lp-video';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => panel!.querySelector<T>(s)!;
const $$ = (s: string) => panel!.querySelectorAll<HTMLElement>(s);

function ensurePanel() {
  if (panel) return;
  panel = document.createElement('div');
  panel.className = 'lp';
  panel.innerHTML = `
    <button class="icon lp-close" aria-label="Minimizar">${I.down}</button>
    <div class="lp-stage" role="button" aria-label="Abrir player">
      <div class="lp-ph">${I.music}</div><img class="lp-art" alt="" hidden>
    </div>
    <div class="lp-info" role="button"><b class="lp-title"></b><small class="lp-artist"></small></div>
    <div class="lp-mini">
      <button class="icon lp-toggle" aria-label="Tocar/pausar"></button>
      <button class="icon lp-next" aria-label="Próxima">${I.next}</button>
    </div>
    <div class="lp-full">
      <input type="range" class="seek lp-seek" min="0" max="1000" value="0" aria-label="Posição">
      <div class="times"><span class="lp-cur">0:00</span><span class="lp-dur">0:00</span></div>
      <div class="controls">
        <button class="icon lp-fs" aria-label="Tela cheia">${I.fullscreen}</button>
        <button class="icon lp-prev" aria-label="Anterior">${I.prev}</button>
        <button class="big lp-toggle" aria-label="Tocar/pausar"></button>
        <button class="icon lp-next" aria-label="Próxima">${I.next}</button>
        <button class="icon lp-stop" aria-label="Parar e fechar">✕</button>
      </div>
    </div>`;
  $('.lp-stage').append(media);
  document.body.append(panel);

  panel.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('.lp-toggle')) media.paused ? media.play().catch(() => {}) : media.pause();
    else if (t.closest('.lp-next')) next();
    else if (t.closest('.lp-prev')) prev();
    else if (t.closest('.lp-stop')) stopLocal();
    else if (t.closest('.lp-close')) panel!.classList.remove('open');
    else if (t.closest('.lp-fs')) media.requestFullscreen?.().catch(() => {});
    else if (t.closest('.lp-stage, .lp-info') && !panel!.classList.contains('open')) panel!.classList.add('open');
  });
  const seek = $<HTMLInputElement>('.lp-seek');
  seek.addEventListener('input', () => {
    seeking = true;
    $('.lp-cur').textContent = fmtTime((+seek.value / 1000) * media.duration * 1000);
  });
  seek.addEventListener('change', () => {
    if (isFinite(media.duration)) media.currentTime = (+seek.value / 1000) * media.duration;
    seeking = false;
  });
}

function renderState() {
  if (!panel) return;
  const playing = !media.paused;
  $$('.lp-toggle').forEach((b) => (b.innerHTML = playing ? I.pause : I.play));
  const hasVideo = media.videoWidth > 0;
  panel.classList.toggle('has-video', hasVideo);
  $('.lp-fs').classList.toggle('off', !hasVideo);
  $<HTMLImageElement>('.lp-art').hidden = hasVideo || !artUrl;
  $('.lp-ph').hidden = hasVideo || !!artUrl;
}

function renderTime() {
  if (!panel || seeking || !isFinite(media.duration)) return;
  $<HTMLInputElement>('.lp-seek').value = String(Math.round((media.currentTime / media.duration) * 1000) || 0);
  $('.lp-cur').textContent = fmtTime(media.currentTime * 1000);
  $('.lp-dur').textContent = fmtTime(media.duration * 1000);
}

function updateSession() {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: meta.title,
    artist: meta.artist,
    album: meta.album,
    artwork: artUrl ? [{ src: artUrl }] : [],
  });
}

if ('mediaSession' in navigator) {
  const ms = navigator.mediaSession;
  const set = (a: MediaSessionAction, f: MediaSessionActionHandler) => {
    try {
      ms.setActionHandler(a, f);
    } catch {}
  };
  set('play', () => media.play());
  set('pause', () => media.pause());
  set('nexttrack', () => next());
  set('previoustrack', () => prev());
  set('seekto', (d) => d.seekTime != null && (media.currentTime = d.seekTime));
}

media.addEventListener('play', renderState);
media.addEventListener('pause', renderState);
media.addEventListener('loadedmetadata', () => {
  renderState();
  renderTime();
});
media.addEventListener('timeupdate', renderTime);
media.addEventListener('ended', () => (idx < queue.length - 1 ? next() : renderState()));
media.addEventListener('error', () => {
  if (media.getAttribute('src')) toast('Este navegador não consegue tocar esse arquivo.');
});

async function load() {
  const it = queue[idx];
  if (!it) return;
  let file: File;
  try {
    file = await fileOf(it);
  } catch {
    return toast('Não consegui abrir o arquivo. Escolha a pasta de novo.');
  }
  if (srcUrl) URL.revokeObjectURL(srcUrl);
  if (artUrl) URL.revokeObjectURL(artUrl);
  srcUrl = URL.createObjectURL(file);
  artUrl = '';
  meta = { title: stripExt(it.name), artist: it.folder.split('/').pop() ?? '', album: '' };
  if (it.kind === 'audio') {
    const tags = await tagsOf(it, file);
    meta = { title: tags.title || meta.title, artist: tags.artist || meta.artist, album: tags.album ?? '' };
    if (tags.picture) artUrl = URL.createObjectURL(tags.picture);
  }

  ensurePanel();
  document.body.classList.add('has-lp');
  $('.lp-title').textContent = meta.title;
  $('.lp-artist').textContent = [meta.artist, meta.album].filter(Boolean).join(' · ');
  const art = $<HTMLImageElement>('.lp-art');
  if (artUrl) art.src = artUrl;
  media.src = srcUrl;
  window.dispatchEvent(new Event('local-changed'));
  renderState();
  updateSession();
  try {
    await media.play();
  } catch (e) {
    if ((e as Error).name !== 'AbortError') renderState();
  }
}

/** Toca a lista a partir de `start` e já abre o player em tela cheia. */
export function playLocal(list: LocalItem[], start: number) {
  queue = list;
  idx = start;
  ensurePanel();
  panel!.classList.add('open');
  document.body.classList.add('has-lp');
  load();
}

export function currentLocal() {
  return media.getAttribute('src') ? queue[idx] : undefined;
}

function next() {
  if (idx < queue.length - 1) {
    idx++;
    load();
  }
}

function prev() {
  if (media.currentTime > 3 || idx === 0) media.currentTime = 0;
  else {
    idx--;
    load();
  }
}

export function stopLocal() {
  media.pause();
  media.removeAttribute('src');
  media.load();
  if (srcUrl) URL.revokeObjectURL(srcUrl);
  srcUrl = '';
  panel?.classList.remove('open');
  document.body.classList.remove('has-lp');
  window.dispatchEvent(new Event('local-changed'));
}

export const flacSupported = () => media.canPlayType('audio/flac') !== '';

export const escName = (it: LocalItem) => esc(stripExt(it.name));
