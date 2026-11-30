# Sintonia

PWA em TypeScript (só Vite + TypeScript, sem framework) que controla o seu Spotify Premium:

- **Tocando**: capa, play/pause, pular, seek, aleatório, repetir, curtir, trocar dispositivo e fila
- **Buscar**: músicas, artistas e álbuns; tocar, pôr na fila ou adicionar a uma playlist
- **Playlists**: ver, tocar e criar
- **Stats**: últimos 7 dias (estilo Last.fm), 4 semanas, 6 meses e sempre
- **Descobrir**: músicas novas dos seus artistas e de artistas novos nos seus gêneros; salvar como playlist

## Rodar no PC

```sh
npm install
npm run dev        # http://127.0.0.1:5173
```

Redirect URI para cadastrar no Spotify: `http://127.0.0.1:5173/`

## Colocar no celular

O Spotify exige https fora do 127.0.0.1, então o app precisa estar hospedado. Com o GitHub Pages:

1. Crie um repositório no GitHub e faça push deste projeto na branch `main`.
2. Em *Settings → Pages*, escolha **GitHub Actions** como origem. O workflow `.github/workflows/deploy.yml` publica sozinho.
3. No [painel do Spotify](https://developer.spotify.com/dashboard), adicione a Redirect URI `https://SEU-USUARIO.github.io/NOME-DO-REPO/`.
4. Abra esse endereço no celular, cole o Client ID e entre.
5. Instale: no Android (Chrome), menu ⋮ → **Instalar app**; no iPhone (Safari), Compartilhar → **Adicionar à Tela de Início**.

## Limites do Spotify (regras de 2026 para apps em modo de desenvolvimento)

- O áudio sai do app oficial do Spotify; o Sintonia é o controle. Se aparecer "Nada tocando", abra o Spotify e toque algo uma vez.
- Só funciona com Premium, e o app aceita até 5 usuários (cadastre-os em *User Management* no painel).
- O Spotify não fornece um "top 7 dias". O app guarda cada reprodução **no aparelho**, mas a API só mostra as últimas 50 músicas, então abra o app pelo menos a cada ~3 horas de música para não perder nada. Use o menu ⋯ para exportar ou importar o histórico.
- `/recommendations` e "top músicas do artista" não estão mais disponíveis, então a aba Descobrir usa a busca.
