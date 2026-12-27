/**
 * A steady beat that goes on when the tab is hidden. Browsers slow a hidden page's own timers to one a second or
 * worse, but leave workers alone, so the beat comes from a tiny worker, with an ordinary timer as plan B.
 */
export class Ticker {
  private worker: Worker | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private url = '';

  constructor(ms: number, beat: () => void) {
    const plain = () => { this.timer ??= setInterval(beat, ms); };
    if (typeof Worker === 'undefined' || typeof document === 'undefined') { plain(); return; }
    try {
      this.url = URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${ms})`], { type: 'text/javascript' }));
      this.worker = new Worker(this.url);
      this.worker.onmessage = beat;
      this.worker.onerror = () => { this.worker?.terminate(); this.worker = null; plain(); };
    } catch {
      plain();
    }
  }
  stop(): void {
    this.worker?.terminate();
    this.worker = null;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.url) URL.revokeObjectURL(this.url);
  }
}
