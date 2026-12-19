/**
 * Servidor LAN Offline (HTTP + WebSocket RFC 6455) para AIX vs REDSCAR 2P — Versão Node.js (Zero dependências).
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const PORT = Number(process.env.PORT || 8080);
const ROOT_DIR = path.resolve(__dirname, '..');
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const ROOMS = new Map();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
};

function getLanIp() {
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    for (const ni of list || []) {
      if (ni.family === 'IPv4' && !ni.internal) return ni.address;
    }
  }
  return '127.0.0.1';
}

function wsFrame(text) {
  const buf = Buffer.from(text, 'utf8');
  const len = buf.length;
  let head;
  if (len < 126) head = Buffer.from([0x81, len]);
  else if (len < 65536) { head = Buffer.alloc(4); head[0] = 0x81; head[1] = 126; head.writeUInt16BE(len, 2); }
  else { head = Buffer.alloc(10); head[0] = 0x81; head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
  return Buffer.concat([head, buf]);
}

function broadcast(roomId, sender, obj) {
  const peers = ROOMS.get(roomId);
  if (!peers) return;
  const frame = wsFrame(JSON.stringify(obj));
  for (const p of peers) {
    if (p !== sender && !p.socket.destroyed) p.socket.write(frame);
  }
}

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  if (urlPath === '/api/info') {
    const lanIp = getLanIp();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify({
      lanIp, port: PORT,
      wsUrl: `ws://${lanIp}:${PORT}/ws`,
      gameUrl: `http://${lanIp}:${PORT}/index.html`,
      controllerUrl: `http://${lanIp}:${PORT}/controller.html`,
    }));
    return;
  }
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const full = path.resolve(ROOT_DIR, rel);
  if (!full.startsWith(ROOT_DIR) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404); res.end('404 Not Found'); return;
  }
  const ext = path.extname(full).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(full).pipe(res);
});

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key) { socket.destroy(); return; }
  const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );

  const client = { socket, room: null, role: 'guest', clientType: 'game', slot: 2 };
  let buf = Buffer.alloc(0);

  socket.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const opcode = buf[0] & 0x0f;
      const masked = (buf[1] & 0x80) !== 0;
      let len = buf[1] & 0x7f;
      let off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      const maskLen = masked ? 4 : 0;
      if (buf.length < off + maskLen + len) return;
      const mask = masked ? buf.subarray(off, off + 4) : null;
      const payload = Buffer.from(buf.subarray(off + maskLen, off + maskLen + len));
      buf = buf.subarray(off + maskLen + len);
      if (mask) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      if (opcode === 0x8) { socket.end(); return; }
      if (opcode === 0x9) { socket.write(Buffer.from([0x8a, 0x00])); continue; }
      if (opcode !== 0x1) continue;
      let msg;
      try { msg = JSON.parse(payload.toString('utf8')); } catch { continue; }
      if (msg.type === 'ping') { socket.write(wsFrame(JSON.stringify({ type: 'pong', t: msg.t || 0 }))); continue; }
      if (msg.type === 'join') {
        const room = String(msg.room || 'RX-0000').toUpperCase();
        client.room = room;
        client.role = msg.role || 'guest';
        client.clientType = msg.clientType || 'game';
        client.slot = Number(msg.slot || 2);
        if (!ROOMS.has(room)) ROOMS.set(room, new Set());
        const peers = ROOMS.get(room);
        for (const p of peers) {
          socket.write(wsFrame(JSON.stringify({ type: 'peer_joined', room, role: p.role, clientType: p.clientType, slot: p.slot })));
        }
        peers.add(client);
        broadcast(room, client, { type: 'peer_joined', room, role: client.role, clientType: client.clientType, slot: client.slot });
        continue;
      }
      if (client.room) broadcast(client.room, client, msg);
    }
  });

  const cleanup = () => {
    if (client.room && ROOMS.has(client.room)) {
      const peers = ROOMS.get(client.room);
      peers.delete(client);
      if (peers.size === 0) ROOMS.delete(client.room);
      broadcast(client.room, client, { type: 'peer_left', room: client.room, slot: client.slot });
    }
  };
  socket.on('close', cleanup);
  socket.on('error', cleanup);
});

server.listen(PORT, '0.0.0.0', () => {
  const lanIp = getLanIp();
  console.log('============================================================');
  console.log('  AIX vs REDSCAR — SERVIDOR LAN / WI-FI / CONTROLE MOBILE');
  console.log('============================================================');
  console.log(`  Jogo neste PC   : http://localhost:${PORT}`);
  console.log(`  Jogo na Rede LAN: http://${lanIp}:${PORT}`);
  console.log(`  Controle Celular: http://${lanIp}:${PORT}/controller.html`);
  console.log('============================================================');
});
