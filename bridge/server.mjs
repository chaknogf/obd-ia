/**
 * OBD-IA local bridge + web UI server
 *
 * Problem: browsers cannot open raw TCP sockets. Kingbolen/ELM327 WiFi adapters
 * expose a TCP socket (default 192.168.0.10:35000). This tiny bridge runs on a
 * device in the SAME network as the OBD adapter and translates:
 *
 *   Browser (WebSocket JSON) <-> Bridge (this) <-> OBD (TCP raw)
 *
 * It also serves the compiled Angular app (dist/obd-ia/browser) on the same
 * port. That is the recommended setup: open http://<bridge-ip>:8080 from the
 * phone, so the page is HTTP and the WebSocket is same-origin. No mixed content.
 *
 * Usage:
 *   cd bridge
 *   pnpm install
 *   pnpm start
 *
 * Env vars:
 *   BRIDGE_PORT  (default 8080)   - HTTP + WebSocket port
 *   BRIDGE_HOST  (default 0.0.0.0)- interface to bind
 *   OBD_HOST     (default 192.168.0.10)
 *   OBD_PORT     (default 35000)
 *   WEB_ROOT     (default ../dist/obd-ia/browser) - compiled app to serve
 *   TLS_CERT     (optional) path to certificate PEM -> serves HTTPS + wss
 *   TLS_KEY      (optional) path to private key PEM  -> serves HTTPS + wss
 *
 * TLS is only needed if you open the UI from an HTTPS page (e.g. Vercel) and
 * want it to reach this bridge (wss://). The certificate must be trusted by
 * the device, otherwise the browser rejects the WebSocket handshake.
 *
 * WebSocket protocol (JSON):
 *   -> { "type": "cmd", "cmd": "010C" }
 *   <- { "type": "resp", "data": "41 0C 1A F8" }
 *   <- { "type": "error", "message": "..." }
 *   <- { "type": "status", "message": "..." }
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const BRIDGE_PORT = Number(process.env.BRIDGE_PORT || 8080);
const BRIDGE_HOST = process.env.BRIDGE_HOST || '0.0.0.0';
const OBD_HOST = process.env.OBD_HOST || '192.168.0.10';
const OBD_PORT = Number(process.env.OBD_PORT || 35000);
const WEB_ROOT = path.resolve(
  process.env.WEB_ROOT || path.join(__dirname, '..', 'dist', 'obd-ia', 'browser'),
);
const TLS_CERT = process.env.TLS_CERT ? path.resolve(process.env.TLS_CERT) : '';
const TLS_KEY = process.env.TLS_KEY ? path.resolve(process.env.TLS_KEY) : '';
const USE_TLS = Boolean(TLS_CERT && TLS_KEY);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

async function serveStatic(req, res) {
  const method = req.method || 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    res.writeHead(405, { 'content-type': 'text/plain; charset=utf-8', allow: 'GET, HEAD' });
    res.end('Método no permitido');
    return;
  }

  let pathname = '/';
  try {
    pathname = decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname);
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('URL inválida');
    return;
  }

  if (pathname === '/health') {
    const body = JSON.stringify({ ok: true, obd: `${OBD_HOST}:${OBD_PORT}`, tls: USE_TLS });
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(method === 'HEAD' ? undefined : body);
    return;
  }

  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  let filePath = path.resolve(WEB_ROOT, rel);
  if (filePath !== WEB_ROOT && !filePath.startsWith(WEB_ROOT + path.sep)) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Prohibido');
    return;
  }

  let stat = null;
  try {
    stat = await fsp.stat(filePath);
    if (stat.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
      stat = await fsp.stat(filePath);
    }
  } catch {
    stat = null;
  }

  // SPA fallback: unknown route without a file extension -> index.html
  if (!stat) {
    if (!path.extname(rel)) {
      filePath = path.join(WEB_ROOT, 'index.html');
      try {
        stat = await fsp.stat(filePath);
      } catch {
        stat = null;
      }
    }
    if (!stat) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(
        'No se encontró la interfaz web.\n' +
          `WEB_ROOT: ${WEB_ROOT}\n` +
          'Compila la app con "pnpm build" en la raíz del proyecto y reinicia el bridge.\n',
      );
      return;
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  const hashed = /[-.][A-Za-z0-9_]{6,}\.(js|css)$/.test(path.basename(filePath));
  res.writeHead(200, {
    'content-type': MIME[ext] || 'application/octet-stream',
    'content-length': stat.size,
    'cache-control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  if (method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(filePath).pipe(res);
}

const requestHandler = (req, res) => {
  serveStatic(req, res).catch((err) => {
    console.error('[bridge] static error:', err);
    if (!res.headersSent) {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    }
    res.end('Error interno');
  });
};

const server = USE_TLS
  ? https.createServer({ cert: fs.readFileSync(TLS_CERT), key: fs.readFileSync(TLS_KEY) }, requestHandler)
  : http.createServer(requestHandler);

const wss = new WebSocketServer({ server });

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const iface of list || []) {
      if (iface.family === 'IPv4' && !iface.internal) out.push(iface.address);
    }
  }
  return out;
}

server.listen(BRIDGE_PORT, BRIDGE_HOST, () => {
  const scheme = USE_TLS ? 'https' : 'http';
  const wsScheme = USE_TLS ? 'wss' : 'ws';
  console.log(`[bridge] UI + WebSocket escuchando en ${BRIDGE_HOST}:${BRIDGE_PORT}`);
  console.log(`[bridge] Abre desde el teléfono: ${scheme}://<IP-de-este-equipo>:${BRIDGE_PORT}`);
  for (const ip of lanAddresses()) {
    console.log(`[bridge]   ${scheme}://${ip}:${BRIDGE_PORT}  (${wsScheme}://${ip}:${BRIDGE_PORT})`);
  }
  if (USE_TLS) {
    console.log('[bridge] TLS activo (wss). El certificado debe ser de confianza en el dispositivo.');
  } else {
    console.log('[bridge] Sin TLS: úsalo desde una página HTTP (no Vercel/HTTPS) para evitar mixed content.');
  }
  console.log(`[bridge] UI: ${WEB_ROOT}`);
  console.log(`[bridge] Reenviando comandos a OBD TCP ${OBD_HOST}:${OBD_PORT}`);
});

wss.on('connection', (ws, req) => {
  const peer = req.socket.remoteAddress;
  console.log(`[bridge] client connected: ${peer}`);
  let tcp = null;
  let buffer = '';
  let pendingResolve = null;
  let pendingTimer = null;
  let queue = Promise.resolve();

  function send(obj) {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
  }

  function clearPending(errMsg) {
    if (pendingTimer) clearTimeout(pendingTimer);
    pendingTimer = null;
    if (pendingResolve) {
      const resolveFn = pendingResolve;
      pendingResolve = null;
      resolveFn({ error: errMsg });
    }
  }

  function closeTcp() {
    clearPending('Conexión TCP cerrada');
    if (tcp) {
      tcp.destroy();
      tcp = null;
    }
    buffer = '';
  }

  function ensureTcp() {
    return new Promise((resolve, reject) => {
      if (tcp && !tcp.destroyed) return resolve(tcp);
      const socket = net.createConnection({ host: OBD_HOST, port: OBD_PORT }, () => {
        tcp = socket;
        buffer = '';
        console.log(`[bridge] TCP connected to ${OBD_HOST}:${OBD_PORT}`);
        send({ type: 'status', message: `TCP conectado a ${OBD_HOST}:${OBD_PORT}` });
        resolve(tcp);
      });
      socket.setEncoding('utf8');
      socket.setTimeout(0);
      socket.on('data', (chunk) => {
        buffer += chunk.toString();
        // ELM327 responses end with '>' prompt
        if (buffer.includes('>')) {
          const parts = buffer.split('>');
          // keep last partial (after last >) as buffer remainder
          const complete = parts.slice(0, -1).join('>').trim();
          buffer = parts[parts.length - 1];
          if (pendingResolve) {
            if (pendingTimer) clearTimeout(pendingTimer);
            pendingTimer = null;
            const resolveFn = pendingResolve;
            pendingResolve = null;
            resolveFn({ data: complete });
          }
          // if no pending, leftover prompt/data is kept drained (buffer already trimmed)
        }
      });
      socket.on('error', (err) => {
        console.error('[bridge] TCP error:', err.message);
        if (pendingResolve) {
          clearPending(err.message);
        } else {
          send({ type: 'error', message: err.message });
        }
        reject(err);
      });
      socket.on('close', () => {
        console.log('[bridge] TCP closed');
        const hadPending = !!pendingResolve;
        clearPending('Conexión TCP cerrada');
        if (tcp === socket) tcp = null;
        buffer = '';
        if (!hadPending) {
          // nothing
        }
      });
    });
  }

  async function handleCmd(cmd) {
    const socket = await ensureTcp();
    // If a stale pending exists (shouldn't with queue), clear it.
    if (pendingResolve) {
      clearPending('Comando anterior cancelado');
    }
    // Drain any stray buffered prompt before sending.
    buffer = buffer.replace(/>/g, '').trim();
    // Give the adapter a small breather for ATZ.
    const isReset = /^ATZ/i.test(cmd);
    const isProtocol = /^ATSP/i.test(cmd);
    const timeoutMs = isReset ? 6000 : isProtocol ? 6000 : 5000;

    const result = await new Promise((resolve) => {
      pendingResolve = resolve;
      pendingTimer = setTimeout(() => {
        pendingResolve = null;
        pendingTimer = null;
        resolve({ error: `Timeout esperando respuesta del OBD para "${cmd}"` });
      }, timeoutMs);
      console.log(`[bridge] -> ${cmd}`);
      socket.write(cmd + '\r');
    });

    // After ATZ the adapter resets; give it a moment and clear junk.
    if (isReset) {
      await new Promise((r) => setTimeout(r, 1200));
      buffer = '';
    }

    return result;
  }

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      send({ type: 'error', message: 'Mensaje no es JSON válido' });
      return;
    }
    if (msg.type !== 'cmd' || typeof msg.cmd !== 'string') {
      send({ type: 'error', message: 'Formato esperado: {type:"cmd", cmd:"010C"}' });
      return;
    }
    const cmd = msg.cmd.trim();
    if (!cmd) return;

    // Serialize commands to avoid "comando anterior en curso".
    queue = queue
      .then(async () => {
        try {
          const result = await handleCmd(cmd);
          if (result.error) {
            console.log(`[bridge] <- error: ${result.error}`);
            send({ type: 'error', message: result.error });
          } else {
            console.log(`[bridge] <- ${String(result.data).slice(0, 120)}`);
            send({ type: 'resp', data: result.data });
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          console.log(`[bridge] <- exception: ${message}`);
          send({ type: 'error', message });
        }
      })
      .catch((err) => {
        console.error('[bridge] queue error:', err);
      });
  });

  ws.on('close', () => {
    console.log(`[bridge] client disconnected: ${peer}`);
    closeTcp();
  });

  ws.on('error', (err) => {
    console.error('[bridge] ws error:', err.message);
    closeTcp();
  });
});
