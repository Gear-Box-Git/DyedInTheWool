/**
 * A small stand-in for the public PeerJS signalling server, for tests and for playing without the internet:
 *   node scripts/netbroker.ts 9187
 * then open the game with ?broker=ws://localhost:9187/peerjs
 * Same protocol, node only, WebSocket framing by hand (RFC 6455).
 */
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import type { Socket } from 'node:net';
import { fileURLToPath } from 'node:url';

export interface Broker { port: number; ids: () => string[]; close: () => void }

export function startBroker(port: number, o: { expire?: number; log?: (s: string) => void } = {}): Promise<Broker> {
  const { expire = 5000, log = () => {} } = o;
  interface Client { token: string; send: (m: unknown) => void; sock: Socket }
  const clients = new Map<string, Client>();
  const server = createServer((_, res) => { res.writeHead(200, { 'content-type': 'text/plain' }); res.end('A signalling server for sheep.\n'); });

  const deliver = (m: { type: string; src: string; dst: string; payload?: unknown }): boolean => {
    const to = clients.get(m.dst);
    if (to) to.send(m);
    return !!to;
  };
  server.on('upgrade', (req, sock: Socket) => {
    const q = new URL(req.url ?? '', 'http://x').searchParams, id = q.get('id') ?? '', token = q.get('token') ?? '';
    const accept = createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    sock.setNoDelay(true);
    const frame = (op: number, body: Buffer) => {
      const head = body.length < 126 ? Buffer.from([0x80 | op, body.length]) : Buffer.from([0x80 | op, 126, body.length >> 8, body.length & 255]);
      if (!sock.destroyed) sock.write(Buffer.concat([head, body]));
    };
    const send = (m: unknown) => frame(1, Buffer.from(JSON.stringify(m)));
    const bye = (m: unknown) => { send(m); frame(8, Buffer.alloc(0)); sock.end(); };
    sock.on('error', () => {});
    if (!id || !token || !q.get('key')) { bye({ type: 'ERROR', payload: { msg: 'No id, token, or key supplied to websocket server' } }); return; }
    const old = clients.get(id);
    if (old && old.token !== token) { bye({ type: 'ID-TAKEN', payload: { msg: 'ID is taken' } }); return; }
    const me: Client = { token, send, sock };
    clients.set(id, me);
    // The real server says nothing to somebody who comes back while it still remembers them.
    if (!old) send({ type: 'OPEN' });
    log(`+ ${id}`);
    sock.on('close', () => { if (clients.get(id) === me) { clients.delete(id); log(`- ${id}`); } });

    const got = (text: string) => {
      let m: { type: string; src: string; dst: string; payload?: unknown };
      try { m = JSON.parse(text); } catch { return; }
      if (m.type === 'HEARTBEAT') return;
      m.src = id;
      log(`${m.type} ${id} > ${m.dst}`);
      if (!['OFFER', 'ANSWER', 'CANDIDATE', 'LEAVE', 'EXPIRE'].includes(m.type) || deliver(m) || m.type === 'LEAVE' || m.type === 'EXPIRE') return;
      // Nobody by that name yet: try once more later, then say so.
      setTimeout(() => { if (!deliver(m)) deliver({ type: 'EXPIRE', src: m.dst, dst: id }); }, expire);
    };
    let buf: Buffer = Buffer.alloc(0), text: Buffer[] = [];
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 6) {
        const op = buf[0] & 15;
        let n = buf[1] & 127, at = 2;
        if (n === 126) { if (buf.length < 8) return; n = buf.readUInt16BE(2); at = 4; }
        else if (n === 127) { sock.destroy(); return; }
        if (buf.length < at + 4 + n) return;
        const mask = buf.subarray(at, at + 4), body = Buffer.from(buf.subarray(at + 4, at + 4 + n));
        for (let i = 0; i < n; i++) body[i] ^= mask[i & 3];
        const fin = buf[0] & 128;
        buf = buf.subarray(at + 4 + n);
        if (op === 8) { frame(8, body); sock.end(); return; }
        if (op === 9) { frame(10, body); continue; }
        if (op > 1) continue;
        text.push(body);
        if (fin) { got(Buffer.concat(text).toString()); text = []; }
      }
    });
  });
  return new Promise((ok, no) => {
    server.on('error', no);
    server.listen(port, '127.0.0.1', () => ok({
      port: (server.address() as { port: number }).port, ids: () => [...clients.keys()],
      close: () => { for (const c of clients.values()) c.sock.destroy(); server.close(); },
    }));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const b = await startBroker(Number(process.argv[2] ?? 9187), { log: (s) => console.log(s) });
  console.log(`listening: ?broker=ws://localhost:${b.port}/peerjs`);
}
