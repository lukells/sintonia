// Lê título, artista, álbum e capa de uma tag ID3v2.3/2.4 (MP3), sem ler o áudio.
import type { Tags } from './flac';

const syncsafe = (b: Uint8Array, p: number) =>
  ((b[p] & 0x7f) << 21) | ((b[p + 1] & 0x7f) << 14) | ((b[p + 2] & 0x7f) << 7) | (b[p + 3] & 0x7f);
const u32 = (b: Uint8Array, p: number) => ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0;

/** Remove a "dessincronização" (0xFF 0x00 → 0xFF). */
function unsync(b: Uint8Array) {
  const out = new Uint8Array(b.length);
  let n = 0;
  for (let i = 0; i < b.length; i++) {
    out[n++] = b[i];
    if (b[i] === 0xff && b[i + 1] === 0x00) i++;
  }
  return out.subarray(0, n);
}

function decode(b: Uint8Array, enc: number) {
  let label = 'windows-1252';
  if (enc === 1) label = b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : 'utf-16le';
  else if (enc === 2) label = 'utf-16be';
  else if (enc === 3) label = 'utf-8';
  return new TextDecoder(label).decode(b);
}

const text = (body: Uint8Array) =>
  decode(body.subarray(1), body[0]).replace(/^﻿/, '').split('\0')[0].trim() || undefined;

function picture(body: Uint8Array): Blob | undefined {
  const enc = body[0];
  let i = body.indexOf(0, 1);
  if (i < 0) return;
  let mime = new TextDecoder('windows-1252').decode(body.subarray(1, i)).toLowerCase();
  if (!mime.includes('/')) mime = mime === 'png' ? 'image/png' : 'image/jpeg';
  i += 2; // fim do mime + tipo da imagem
  if (enc === 1 || enc === 2) {
    while (i + 1 < body.length && !(body[i] === 0 && body[i + 1] === 0)) i += 2;
    i += 2;
  } else {
    while (i < body.length && body[i] !== 0) i++;
    i += 1;
  }
  return i < body.length ? new Blob([body.slice(i)], { type: mime }) : undefined;
}

export async function id3Tags(file: Blob): Promise<Tags> {
  const h = new Uint8Array(await file.slice(0, 10).arrayBuffer());
  if (h[0] !== 0x49 || h[1] !== 0x44 || h[2] !== 0x33) return {}; // "ID3"
  const ver = h[3];
  if (ver !== 3 && ver !== 4) return {};
  const flags = h[5];
  let buf = new Uint8Array(await file.slice(10, 10 + syncsafe(h, 6)).arrayBuffer());
  if (ver === 3 && flags & 0x80) buf = unsync(buf);
  let p = flags & 0x40 ? (ver === 4 ? syncsafe(buf, 0) : u32(buf, 0) + 4) : 0;

  const out: Tags = {};
  while (p + 10 <= buf.length) {
    const id = String.fromCharCode(buf[p], buf[p + 1], buf[p + 2], buf[p + 3]);
    if (!/^[A-Z0-9]{4}$/.test(id)) break; // chegou no preenchimento
    const len = ver === 4 ? syncsafe(buf, p + 4) : u32(buf, p + 4);
    const frameFlags = buf[p + 9];
    let body = buf.subarray(p + 10, p + 10 + len);
    p += 10 + len;
    if (ver === 4 && frameFlags & 0x02) body = unsync(body);
    if (frameFlags & (ver === 4 ? 0x0c : 0xc0)) continue; // comprimido/criptografado: ignora
    if (id === 'TIT2') out.title ??= text(body);
    else if (id === 'TPE1') out.artist ??= text(body);
    else if (id === 'TALB') out.album ??= text(body);
    else if (id === 'APIC') out.picture ??= picture(body);
  }
  return out;
}
