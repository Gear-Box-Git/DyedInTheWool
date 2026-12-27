/** The binary packets of a running match. Everything read here came from a stranger, so every reader checks lengths first. */
import type { RamInput } from '../contracts.ts';

/** Raise this whenever packets or lobby messages change shape. */
export const PROTOCOL = 2;
export const MAX_SEATS = 4;
/** Most ticks in one packet, which keeps it well under one network packet's worth. */
export const MAX_BATCH = 60;
export const CHUNK = 15000;

export const Kind = { Ping: 1, Pong: 2, Inputs: 3, Frames: 4, Hash: 5, Snapshot: 6, Restored: 7 } as const;

/** A stick position packed into 17 bits: x, y, bell. */
export const packInput = (q: RamInput): number =>
  ((clamp127(q.x) + 128) << 9) | ((clamp127(q.y) + 128) << 1) | (q.bell ? 1 : 0);
export const unpackInput = (v: number): RamInput => ({ x: ((v >> 9) & 255) - 128, y: ((v >> 1) & 255) - 128, bell: (v & 1) === 1 });
function clamp127(v: number): number {
  const r = Math.round(v);
  return r > 127 ? 127 : r < -127 ? -127 : r || 0;
}
/** From the two bytes sent. -128 is never sent by us, so treat it as -127. */
const fromBytes = (x: number, y: number, bell: boolean): number => ((Math.max(-127, x) + 128) << 9) | ((Math.max(-127, y) + 128) << 1) | (bell ? 1 : 0);

const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** Guest to host: my stick for some ticks in a row. Two bytes a tick, plus one bit for the bell. */
export interface InputsPacket {
  round: number;
  /** First tick for which I still lack somebody's stick. */
  need: number;
  /** How many times I have had to wait so far, modulo 256. */
  stalls: number;
  first: number;
  sticks: number[];
}
const IN_HEAD = 12;
export function writeInputs(p: InputsPacket): Uint8Array {
  const n = p.sticks.length, out = new Uint8Array(IN_HEAD + n * 2 + Math.ceil(n / 8)), v = view(out);
  out[0] = Kind.Inputs; out[1] = p.round; out[2] = p.stalls; out[3] = n;
  v.setUint32(4, p.need, true); v.setUint32(8, p.first, true);
  p.sticks.forEach((s, i) => {
    out[IN_HEAD + i * 2] = ((s >> 9) & 255) - 128; out[IN_HEAD + i * 2 + 1] = ((s >> 1) & 255) - 128;
    if (s & 1) out[IN_HEAD + n * 2 + (i >> 3)] |= 1 << (i & 7);
  });
  return out;
}
export function readInputs(b: Uint8Array): InputsPacket | null {
  if (b.length < IN_HEAD || b[0] !== Kind.Inputs) return null;
  const n = b[3];
  if (n > MAX_BATCH || b.length !== IN_HEAD + n * 2 + Math.ceil(n / 8)) return null;
  const v = view(b), sticks: number[] = [];
  for (let i = 0; i < n; i++)
    sticks.push(fromBytes(v.getInt8(IN_HEAD + i * 2), v.getInt8(IN_HEAD + i * 2 + 1), ((b[IN_HEAD + n * 2 + (i >> 3)] >> (i & 7)) & 1) === 1));
  return { round: b[1], stalls: b[2], need: v.getUint32(4, true), first: v.getUint32(8, true), sticks };
}

/** Host to guest: everybody else's sticks for some ticks in a row. */
export interface FramesPacket {
  round: number;
  /** The delay, in ticks, that everyone should use from now on. */
  delay: number;
  /** The tick the host is about to play. */
  tick: number;
  /** First tick for which the host still lacks your stick. */
  need: number;
  first: number;
  /** One per tick: stick by seat. A missing seat is no longer steered by a person. The receiver's own seat is always missing. */
  frames: (number | undefined)[][];
}
const FR_HEAD = 16;
export function writeFrames(p: FramesPacket): Uint8Array {
  let size = FR_HEAD;
  for (const f of p.frames) { size++; for (const s of f) if (s !== undefined) size += 2; }
  const out = new Uint8Array(size), v = view(out);
  out[0] = Kind.Frames; out[1] = p.round; out[2] = p.delay; out[3] = p.frames.length;
  v.setUint32(4, p.tick, true); v.setUint32(8, p.need, true); v.setUint32(12, p.first, true);
  let o = FR_HEAD;
  for (const f of p.frames) {
    const at = o++;
    f.forEach((s, seat) => {
      if (s === undefined) return;
      // Low half of the byte: who is here. High half: who is ringing.
      out[at] |= (1 << seat) | ((s & 1) << (seat + 4));
      out[o++] = ((s >> 9) & 255) - 128; out[o++] = ((s >> 1) & 255) - 128;
    });
  }
  return out;
}
export function readFrames(b: Uint8Array): FramesPacket | null {
  if (b.length < FR_HEAD || b[0] !== Kind.Frames || b[3] > MAX_BATCH) return null;
  const v = view(b), frames: (number | undefined)[][] = [];
  let o = FR_HEAD;
  for (let k = 0; k < b[3]; k++) {
    if (o >= b.length) return null;
    const mask = b[o++], f: (number | undefined)[] = [];
    for (let seat = 0; seat < MAX_SEATS; seat++) {
      if (!((mask >> seat) & 1)) continue;
      if (o + 2 > b.length) return null;
      f[seat] = fromBytes(v.getInt8(o), v.getInt8(o + 1), ((mask >> (seat + 4)) & 1) === 1);
      o += 2;
    }
    frames.push(f);
  }
  if (o !== b.length) return null;
  return { round: b[1], delay: b[2], tick: v.getUint32(4, true), need: v.getUint32(8, true), first: v.getUint32(12, true), frames };
}

/** Guest to host: my fingerprint of the match at a tick. `epoch` counts snapshots restored, so old news can be ignored. */
export interface HashPacket { round: number; epoch: number; tick: number; hash: number }
export function writeHash(p: HashPacket): Uint8Array {
  const out = new Uint8Array(12), v = view(out);
  out[0] = Kind.Hash; out[1] = p.round; out[2] = p.epoch;
  v.setUint32(4, p.tick, true); v.setUint32(8, p.hash, true);
  return out;
}
export function readHash(b: Uint8Array): HashPacket | null {
  if (b.length !== 12 || b[0] !== Kind.Hash) return null;
  const v = view(b);
  return { round: b[1], epoch: b[2], tick: v.getUint32(4, true), hash: v.getUint32(8, true) };
}

/** Host to guest: one slice of a squeezed snapshot. */
export interface SnapPacket { round: number; epoch: number; total: number; offset: number; part: Uint8Array }
const SN_HEAD = 12;
export function writeSnap(p: SnapPacket): Uint8Array {
  const out = new Uint8Array(SN_HEAD + p.part.length), v = view(out);
  out[0] = Kind.Snapshot; out[1] = p.round; out[2] = p.epoch;
  v.setUint32(4, p.total, true); v.setUint32(8, p.offset, true);
  out.set(p.part, SN_HEAD);
  return out;
}
export function readSnap(b: Uint8Array): SnapPacket | null {
  if (b.length <= SN_HEAD || b.length > SN_HEAD + CHUNK || b[0] !== Kind.Snapshot) return null;
  const v = view(b);
  return { round: b[1], epoch: b[2], total: v.getUint32(4, true), offset: v.getUint32(8, true), part: b.subarray(SN_HEAD) };
}
export const writeRestored = (round: number, epoch: number): Uint8Array => new Uint8Array([Kind.Restored, round, epoch]);

/** Squeeze bytes with the browser's own deflate. */
export async function deflate(b: Uint8Array): Promise<Uint8Array> {
  const s = new Blob([b as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
/** Undo deflate, giving up beyond `limit` bytes so that a tiny message cannot fill the memory. */
export async function inflate(b: Uint8Array, limit: number): Promise<Uint8Array | null> {
  try {
    const r = new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const parts: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await r.read();
      if (done) break;
      size += value.length;
      if (size > limit) { void r.cancel(); return null; }
      parts.push(value);
    }
    const out = new Uint8Array(size);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  } catch {
    return null;
  }
}
