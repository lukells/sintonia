export type Image = { url: string; width?: number | null; height?: number | null };
export type Artist = { id: string; name: string; uri: string; images?: Image[]; genres?: string[] };
export type Album = { id: string; name: string; uri: string; images: Image[]; artists: Artist[] };
export type Track = {
  id: string;
  name: string;
  uri: string;
  duration_ms: number;
  artists: Artist[];
  album: Album;
  type: 'track';
};
export type Episode = {
  id: string;
  name: string;
  uri: string;
  duration_ms: number;
  images: Image[];
  show?: { name: string };
  type: 'episode';
};
export type Paging<T> = { items: T[]; next: string | null; total: number };
export type Device = {
  id: string | null;
  name: string;
  type: string;
  is_active: boolean;
  volume_percent: number | null;
};
export type PlayerState = {
  device: Device;
  is_playing: boolean;
  progress_ms: number | null;
  shuffle_state: boolean;
  repeat_state: 'off' | 'context' | 'track';
  item: Track | Episode | null;
  context: { uri: string } | null;
};
export type Playlist = {
  id: string;
  name: string;
  uri: string;
  images: Image[] | null;
  owner: { id: string; display_name?: string };
  collaborative: boolean;
  items?: { total: number };
};
export type Me = { id: string; display_name: string; images?: Image[] };
