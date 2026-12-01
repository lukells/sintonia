// Lê título, artista, álbum e capa dos blocos de metadados de um FLAC, sem ler o áudio.
export type Tags = { title?: string; artist?: string; album?: string; picture?: Blob };

export async function flacTags(file: Blob): Promise<Tags> {
  const bytes = async (a: number, b: number) => new DataView(await file.slice(a, b).arrayBuffer());
  if ((await bytes(0, 4)).getUint32(0) !== 0x664c6143) return {}; // "fLaC"
  const out: Tags = {};
  const dec = new TextDecoder();
  let pos = 4;
  for (let i = 0; i < 128 && pos < file.size; i++) {
    const h = await bytes(pos, pos + 4);
    const last = h.getUint8(0) & 0x80;
    const type = h.getUint8(0) & 0x7f;
    const len = h.getUint32(0) & 0xffffff;
    pos += 4;
    if (type === 4) {
      const v = await bytes(pos, pos + len);
      let p = 4 + v.getUint32(0, true); // pula "vendor"
      const n = v.getUint32(p, true);
      p += 4;
      for (let k = 0; k < n && p < len; k++) {
        const l = v.getUint32(p, true);
        const s = dec.decode(new Uint8Array(v.buffer, p + 4, l));
        p += 4 + l;
        const eq = s.indexOf('=');
        const key = s.slice(0, eq).toUpperCase();
        const val = s.slice(eq + 1);
        if (key === 'TITLE') out.title ??= val;
        else if (key === 'ARTIST') out.artist ??= val;
        else if (key === 'ALBUM') out.album ??= val;
      }
    } else if (type === 6 && !out.picture) {
      const v = await bytes(pos, pos + Math.min(len, 64 * 1024));
      let p = 4;
      const mimeLen = v.getUint32(p);
      const mime = dec.decode(new Uint8Array(v.buffer, p + 4, mimeLen));
      p += 4 + mimeLen;
      p += 4 + v.getUint32(p); // descrição
      p += 16; // largura, altura, profundidade, cores
      const dataLen = v.getUint32(p);
      out.picture = file.slice(pos + p + 4, pos + p + 4 + dataLen, mime || 'image/jpeg');
    }
    pos += len;
    if (last) break;
  }
  return out;
}

