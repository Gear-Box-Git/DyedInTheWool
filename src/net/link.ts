/** One line to one other machine: two WebRTC data channels, or anything that behaves the same in tests. */
import type { Wire } from './lockstep.ts';
import { Kind } from './wire.ts';

export interface Link {
  readonly open: boolean;
  send(data: string | Uint8Array, reliable: boolean): void;
  close(): void;
  onOpen: () => void;
  onMessage: (data: string | Uint8Array) => void;
  /** Called once, whoever hung up. */
  onClose: () => void;
}

export const STUN: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];

export class RtcLink implements Link {
  readonly pc: RTCPeerConnection;
  private readonly sure: RTCDataChannel;
  private readonly fast: RTCDataChannel;
  private readonly early: RTCIceCandidateInit[] = [];
  private described = false;
  private done = false;
  open = false;
  onOpen = () => {};
  onMessage: (data: string | Uint8Array) => void = () => {};
  onClose = () => {};
  /** Ways to reach this machine, as they are found. */
  onCandidate: (c: RTCIceCandidateInit) => void = () => {};

  constructor(ice: RTCIceServer[] = STUN) {
    this.pc = new RTCPeerConnection({ iceServers: ice });
    // Both ends open the same two channels by number, so neither has to wait for the other to announce them.
    this.sure = this.pc.createDataChannel('sure', { negotiated: true, id: 0 });
    this.fast = this.pc.createDataChannel('fast', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
    for (const ch of [this.sure, this.fast]) {
      ch.binaryType = 'arraybuffer';
      ch.onopen = () => {
        if (this.open || this.done || this.sure.readyState !== 'open' || this.fast.readyState !== 'open') return;
        this.open = true;
        this.onOpen();
      };
      ch.onclose = () => this.close();
      ch.onmessage = (e: MessageEvent) => {
        if (this.done) return;
        if (typeof e.data === 'string') this.onMessage(e.data);
        else if (e.data instanceof ArrayBuffer) this.onMessage(new Uint8Array(e.data));
      };
    }
    this.pc.onicecandidate = (e) => { if (e.candidate?.candidate) this.onCandidate(e.candidate.toJSON()); };
    this.pc.onconnectionstatechange = () => {
      if (this.pc.connectionState === 'failed' || this.pc.connectionState === 'closed') this.close();
    };
  }

  async offer(): Promise<string> {
    await this.pc.setLocalDescription(await this.pc.createOffer());
    return this.pc.localDescription!.sdp;
  }
  async answer(offer: string): Promise<string> {
    await this.pc.setRemoteDescription({ type: 'offer', sdp: offer });
    await this.flush();
    await this.pc.setLocalDescription(await this.pc.createAnswer());
    return this.pc.localDescription!.sdp;
  }
  async accept(answer: string): Promise<void> {
    await this.pc.setRemoteDescription({ type: 'answer', sdp: answer });
    await this.flush();
  }
  /** Candidates may overtake the offer or answer they belong to. */
  candidate(c: RTCIceCandidateInit): void {
    if (this.described) void this.pc.addIceCandidate(c).catch(() => {});
    else if (this.early.length < 40) this.early.push(c);
  }
  private async flush(): Promise<void> {
    this.described = true;
    for (const c of this.early.splice(0)) await this.pc.addIceCandidate(c).catch(() => {});
  }
  /** The local description with every candidate inside, for sending in one piece. */
  async gathered(ms = 4000): Promise<string> {
    if (this.pc.iceGatheringState !== 'complete')
      await new Promise<void>((ok) => {
        const t = setTimeout(ok, ms);
        this.pc.addEventListener('icegatheringstatechange', () => {
          if (this.pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); }
        });
      });
    return this.pc.localDescription!.sdp;
  }

  send(data: string | Uint8Array, reliable: boolean): void {
    const ch = reliable ? this.sure : this.fast;
    if (ch.readyState !== 'open' || (!reliable && ch.bufferedAmount > 60000)) return;
    try {
      if (typeof data === 'string') ch.send(data);
      else ch.send(data as Uint8Array<ArrayBuffer>);
    } catch { /* The channel closed under us; onClose tells the rest. */ }
  }
  close(): void {
    if (this.done) return;
    this.done = true;
    this.open = false;
    this.pc.close();
    this.onClose();
  }
}

/** A link plus a running measurement of how long a round trip takes, and a guard against floods. */
export class Conn implements Wire {
  readonly link: Link;
  /** Guesses until the first few pings are back. */
  rtt = 80;
  jitter = 10;
  onText: (s: string) => void = () => {};
  onBytes: (b: Uint8Array) => void = () => {};
  onClose: () => void = () => {};
  private readonly now: () => number;
  private readonly trips: number[] = [];
  private lastPing = -1e9;
  private sum = 0;
  private sumAt = 0;
  private texts = 0;
  heard: number;

  constructor(link: Link, now: () => number = () => performance.now()) {
    this.link = link;
    this.now = now;
    this.heard = now();
    link.onMessage = (d) => this.got(d);
    link.onClose = () => this.onClose();
  }

  private got(d: string | Uint8Array): void {
    const t = this.now();
    // An honest player sends well under 200 messages a second.
    if (t - this.sumAt > 1000) { this.sumAt = t; this.sum = this.texts = 0; }
    // Words are rare, a click or a change of settings each, and cost more to act on.
    if (++this.sum > 1500 || d.length > 20000 || (typeof d === 'string' && ++this.texts > 120)) { this.link.close(); return; }
    this.heard = t;
    if (typeof d === 'string') { this.onText(d); return; }
    if (d[0] === Kind.Ping) {
      if (d.length !== 5) return;
      const r = d.slice();
      r[0] = Kind.Pong;
      this.link.send(r, false);
    } else if (d[0] === Kind.Pong) {
      if (d.length !== 5) return;
      const ms = ((t | 0) - new DataView(d.buffer, d.byteOffset).getInt32(1, true)) | 0;
      if (ms < 0 || ms > 10000) return;
      this.trips.push(ms);
      if (this.trips.length > 16) this.trips.shift();
      const s = [...this.trips].sort((a, b) => a - b), at = (q: number) => s[Math.min(s.length - 1, Math.floor(s.length * q))];
      this.rtt = at(0.5);
      this.jitter = Math.max(1, (at(0.85) - at(0.5)) / 2);
    } else if (d.length > 0) this.onBytes(d);
  }
  pump(): void {
    const t = this.now();
    if (t - this.lastPing < (this.trips.length < 6 ? 100 : 300)) return;
    this.lastPing = t;
    const b = new Uint8Array(5);
    b[0] = Kind.Ping;
    new DataView(b.buffer).setInt32(1, t | 0, true);
    this.link.send(b, false);
  }
  send(bytes: Uint8Array, reliable: boolean): void {
    this.link.send(bytes, reliable);
  }
  text(s: string): void {
    this.link.send(s, true);
  }
  close(): void {
    this.link.close();
  }
}
