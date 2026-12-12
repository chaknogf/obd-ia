/**
 * OBD-IA local bridge
 *
 * Problem: browsers cannot open raw TCP sockets. Kingbolen/ELM327 WiFi adapters
 * expose a TCP socket (default 192.168.0.10:35000). This tiny bridge runs on a
 * device in the SAME network as the OBD adapter and translates:
 *
 *   Browser (WebSocket JSON) <-> Bridge (this) <-> OBD (TCP raw)
 *
 * Usage:
 *   cd bridge
 *   pnpm install
 *   pnpm start
 *
 * Env vars:
 *   BRIDGE_PORT  (default 8080)   - WebSocket port the web app connects to
 *   OBD_HOST     (default 192.168.0.10)
 *   OBD_PORT     (default 35000)
 *
 * WebSocket protocol (JSON):
 *   -> { "type": "cmd", "cmd": "010C" }
 *   <- { "type": "resp", "data": "41 0C 1A F8" }
 *   <- { "type": "error", "message": "..." }
 *   <- { "type": "status", "message": "..." }
 */
import net from 'node:net';
import { WebSocketServer } from 'ws';

const BRIDGE_PORT = Number(process.env.BRIDGE_PORT || 8080);
const OBD_HOST = process.env.OBD_HOST || '192.168.0.10';
const OBD_PORT = Number(process.env.OBD_PORT || 35000);

const wss = new WebSocketServer({ port: BRIDGE_PORT, host: '0.0.0.0' });
console.log(`[bridge] WebSocket listening on ws://0.0.0.0:${BRIDGE_PORT}`);
console.log(`[bridge] Will forward to OBD TCP ${OBD_HOST}:${OBD_PORT}`);

wss.on('connection', (ws, req) => {
  const peer = req.socket.remoteAddress;
  console.log(`[bridge] client connected: ${peer}`);
  let tcp = null;
  let buffer = '';
  let pendingResolve = null;
  let pendingTimer = null;
  let queue = Promise.resolve();

  function send(obj) {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(obj));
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
