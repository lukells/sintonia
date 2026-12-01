import './style.css';
import { getMe } from './api';
import { getClientId, handleCallback, isLoggedIn, login, logout, redirectUri, setClientId } from './auth';
import { exportPlays, importPlays, loadPlays, syncPlays } from './history';
import { I, esc, modal, toast, toastErr } from './ui';
import { mountDiscover } from './views/discover';
import { mountLocal } from './views/local';
import { mountPlayer } from './views/player';
import { mountPlaylists } from './views/playlists';
import { mountSearch } from './views/search';
import { mountStats } from './views/stats';

type Mount = (el: HTMLElement) => (() => void) | void;
const TABS: [string, string, string, Mount][] = [
  ['player', 'Tocando', I.music, mountPlayer],
  ['search', 'Buscar', I.search, mountSearch],
  ['playlists', 'Playlists', I.list, mountPlaylists],
  ['stats', 'Stats', I.chart, mountStats],
  ['discover', 'Descobrir', I.compass, mountDiscover],
  ['local', 'Arquivos', I.folder, mountLocal],
];

const app = document.getElementById('app')!;

function renderSetup() {
  app.innerHTML = `<main class="center"><div class="setup">
    <h1>Sintonia</h1>
    <p>Para conectar ao seu Spotify, crie um app (uma vez só):</p>
    <ol>
      <li>Acesse <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener">developer.spotify.com/dashboard</a> e clique em <b>Create app</b>.</li>
      <li>Em <b>Redirect URIs</b>, cole exatamente:<br><code class="copy">${esc(redirectUri())}</code></li>
      <li>Marque <b>Web API</b>, salve e copie o <b>Client ID</b>.</li>
    </ol>
    <form class="cid"><input name="cid" placeholder="Client ID" required autocomplete="off" pattern="[0-9a-fA-F]{32}">
    <button class="btn">Continuar</button></form>
  </div></main>`;
  app.querySelector('.copy')!.addEventListener('click', () => {
    navigator.clipboard?.writeText(redirectUri()).then(() => toast('Copiado'));
  });
  app.querySelector('form')!.addEventListener('submit', (e) => {
    e.preventDefault();
    setClientId(new FormData(e.target as HTMLFormElement).get('cid') as string);
    renderLogin();
  });
}

function renderLogin() {
  app.innerHTML = `<main class="center"><div class="setup">
    <h1>Sintonia</h1><p>Seu player, suas estatísticas e descobertas, ligados à sua conta Spotify Premium.</p>
    <button class="btn login">Entrar com Spotify</button>
    <button class="link reset">Trocar Client ID</button>
  </div></main>`;
  app.querySelector('.login')!.addEventListener('click', () => login());
  app.querySelector('.reset')!.addEventListener('click', () => {
    localStorage.removeItem('sint.client_id');
    renderSetup();
  });
}

let cleanup: (() => void) | void;

function route() {
  const name = location.hash.slice(1);
  const tab = TABS.find((t) => t[0] === name) ?? TABS[0];
  cleanup?.();
  // Elemento novo a cada troca de aba: os listeners da aba anterior somem junto.
  const view = document.createElement('div');
  view.className = 'view';
  app.querySelector('.view')!.replaceWith(view);
  window.scrollTo(0, 0);
  cleanup = tab[3](view);
  app.querySelectorAll<HTMLElement>('.tabs a').forEach((a) =>
    a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + tab[0]),
  );
}

async function openMenu() {
  const me = await getMe().catch(() => null);
  const d = modal(
    me?.display_name ?? 'Conta',
    `<p class="muted">${loadPlays().length} reproduções guardadas neste aparelho.</p>
    <div class="stack">
      <button class="pill exp">Exportar histórico</button>
      <label class="pill">Importar histórico<input type="file" accept="application/json" hidden class="imp"></label>
      <button class="pill out">Sair</button>
    </div>`,
  );
  d.querySelector('.exp')!.addEventListener('click', exportPlays);
  d.querySelector<HTMLInputElement>('.imp')!.addEventListener('change', async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    try {
      toast(`${await importPlays(f)} reproduções importadas`);
      d.close();
      route();
    } catch (err) {
      toastErr(err);
    }
  });
  d.querySelector('.out')!.addEventListener('click', () => {
    logout();
    location.hash = '';
    location.reload();
  });
}

function renderShell() {
  app.innerHTML = `<header class="top"><span class="brand">Sintonia</span>
      <button class="icon menu" aria-label="Menu">${I.more}</button></header>
    <div class="view"></div>
    <nav class="tabs">${TABS.map(([k, l, ic]) => `<a href="#${k}">${ic}<span>${l}</span></a>`).join('')}</nav>`;
  app.querySelector('.menu')!.addEventListener('click', openMenu);
  window.addEventListener('hashchange', route);
  route();

  const sync = () => syncPlays().catch(() => {});
  sync();
  setInterval(() => !document.hidden && sync(), 5 * 60_000);
  document.addEventListener('visibilitychange', () => !document.hidden && sync());
}

async function boot() {
  try {
    await handleCallback();
  } catch (e) {
    toastErr(e);
  }
  if (!getClientId()) return renderSetup();
  if (!isLoggedIn()) return renderLogin();
  renderShell();
}

boot();

if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('./sw.js');
