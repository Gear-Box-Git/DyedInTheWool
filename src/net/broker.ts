/**
 * Talks to a PeerJS signalling server: a post office that passes notes between browsers until they have found each
 * other. Written from its public protocol: one JSON object per WebSocket message, { type, src, dst, payload }.
 * The server never sees the game itself.
 */
export const PUBLIC_BROKER = 'wss://0.peerjs.com/peerjs';

export type NoteType = 'OFFER' | 'ANSWER' | 'CANDIDATE' | 'LEAVE' | 'EXPIRE';
export interface Note { type: NoteType; src: string; payload: unknown }

/** The broker to use: the public one, unless the address bar says ?broker=... (secure, or on this very machine). */
export function brokerFrom(search: string): string {
  const b = new URLSearchParams(search).get('broker');
  if (!b) return PUBLIC_BROKER;
  try {
    const u = new URL(b);
    if (u.protocol === 'wss:' || (u.protocol === 'ws:' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname))) return u.href;
  } catch { /* Not an address. */ }
  return PUBLIC_BROKER;
}

export class BrokerClient {
  readonly id: string;
  /** The server knows us and will pass notes on. */
  ready = false;
  onReady = () => {};
  /** Somebody else has this id. */
  onTaken = () => {};
  /** It could not be reached at all. Once it has worked, losing it only leads to quiet retries. */
  onFail = () => {};
  onNote: (n: Note) => void = () => {};

  private readonly url: string;
  private readonly token = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  private ws: WebSocket | null = null;
  private was = false;
  private closed = false;
  private tries = 0;
  private lastBeat = 0;
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor(base: string, id: string) {
    this.id = id;
    const u = new URL(base);
    if (!u.searchParams.has('key')) u.searchParams.set('key', 'peerjs');
    u.searchParams.set('id', id);
    u.searchParams.set('token', this.token);
    u.searchParams.set('version', '1.5.5');
    this.url = u.href;
    this.connect();
  }

  private later(ms: number, f: () => void): void {
    this.timers.push(setTimeout(() => { if (!this.closed) f(); }, ms));
  }
  private connect(): void {
    let ws: WebSocket;
    try { ws = new WebSocket(this.url); } catch { this.later(0, () => this.fail()); return; }
    this.ws = ws;
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.later(8000, () => { if (!this.ready) ws.close(); });
    ws.onopen = () => {
      // Coming back with the same token while the server still has the old line, it says nothing at all: no news is good news.
      if (this.was) this.later(1500, () => { if (ws.readyState === 1) this.up(); });
    };
    ws.onmessage = (e) => { if (this.ws === ws && !this.closed) this.got(e.data); };
    ws.onclose = () => {
      if (this.closed || this.ws !== ws) return;
      this.ws = null;
      this.ready = false;
      if (!this.was) this.fail();
      else this.later(Math.min(30000, 1000 * 2 ** this.tries++), () => this.connect());
    };
  }
  private up(): void {
    if (this.ready) return;
    this.ready = true;
    this.tries = 0;
    const first = !this.was;
    this.was = true;
    if (first) this.onReady();
  }
  private fail(): void {
    if (this.closed) return;
    this.close();
    this.onFail();
  }

  private got(data: unknown): void {
    if (typeof data !== 'string' || data.length > 30000) return;
    let m: { type?: unknown; src?: unknown; payload?: unknown };
    try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m !== 'object') return;
    switch (m.type) {
      case 'OPEN': this.up(); break;
      case 'ID-TAKEN':
        // On a retry this means somebody took our place while we were away; the lines we have still work.
        if (!this.was) { this.close(); this.onTaken(); }
        break;
      case 'ERROR': case 'INVALID-KEY': if (!this.was) this.fail(); break;
      case 'OFFER': case 'ANSWER': case 'CANDIDATE': case 'LEAVE': case 'EXPIRE':
        if (typeof m.src === 'string' && m.src.length <= 64) this.onNote({ type: m.type, src: m.src, payload: m.payload });
    }
  }

  send(type: NoteType, dst: string, payload: unknown): void {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ type, dst, payload }));
  }
  /** The server forgets anyone it has not heard from for a minute. */
  pump(now: number): void {
    if (now - this.lastBeat < 5000) return;
    this.lastBeat = now;
    if (this.ws?.readyState === 1) this.ws.send('{"type":"HEARTBEAT"}');
  }
  close(): void {
    this.closed = true;
    this.ready = false;
    this.timers.forEach(clearTimeout);
    const ws = this.ws;
    this.ws = null;
    if (ws) { ws.onclose = null; ws.close(); }
  }
}
