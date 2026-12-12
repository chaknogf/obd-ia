import { Transport } from './obd.models';

/**
 * WebSocket transport: talks to a local bridge that forwards to the OBD TCP socket.
 * Protocol (simple JSON lines):
 *   client -> { type: 'cmd', cmd: '010C' }
 *   server -> { type: 'resp', data: '41 0C 1A F8' } | { type: 'error', message: '...' }
 */
export class WebSocketTransport implements Transport {
  readonly kind = 'websocket' as const;
  private ws: WebSocket | null = null;
  private pending: {
    resolve: (v: string) => void;
    reject: (e: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  connect(url: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const isSecurePage = typeof location !== 'undefined' && location.protocol === 'https:';
      const isInsecureWs = url.startsWith('ws://');
      if (isSecurePage && isInsecureWs) {
        const origin = typeof location !== 'undefined' ? location.origin : 'HTTPS';
        reject(
          new Error(
            `Página HTTPS (${origin}) + bridge ws:// = bloqueado por mixed content. ` +
              `Abre la app servida por el propio bridge por HTTP (http://<IP-del-equipo>:8080) ` +
              `o usa wss:// con un certificado de confianza. URL: ${url}`,
          ),
        );
        return;
      }
      try {
        const ws = new WebSocket(url);
        this.ws = ws;
        const to = setTimeout(() => {
          try { ws.close(); } catch { /* ignore */ }
          reject(new Error(`Tiempo de espera al conectar con el bridge (${url}). Verifica que el bridge esté encendido y la IP/puerto sean correctos.`));
        }, 5000);
        ws.onopen = () => {
          clearTimeout(to);
          resolve();
        };
        ws.onerror = () => {
          clearTimeout(to);
          reject(new Error(`No se pudo conectar al bridge WebSocket (${url}). Verifica que el bridge esté corriendo, que la URL sea correcta y que el dispositivo esté en la misma red.`));
        };
        ws.onclose = () => {
          this.failPending(new Error('Conexión cerrada'));
          this.ws = null;
        };
        ws.onmessage = (ev) => this.handleMessage(String(ev.data));
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Error al crear WebSocket';
        reject(new Error(`${msg} (${url})`));
      }
    });
  }

  async disconnect(): Promise<void> {
    this.failPending(new Error('Desconectado'));
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  send(command: string): Promise<string> {
    const run = () => this.sendNow(command);
    const p = this.queue.then(run, run);
    // keep queue chain alive even after errors
    this.queue = p.then(() => undefined, () => undefined);
    return p;
  }

  private sendNow(command: string): Promise<string> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('Bridge no conectado'));
    }
    // Clear any stale pending (should not happen because of queue)
    if (this.pending) {
      this.failPending(new Error('Comando anterior cancelado'));
    }
    const cmd = command.trim().toUpperCase();
    const isReset = cmd === 'ATZ';
    const isProto = cmd.startsWith('ATSP') || cmd === '0100' || cmd.startsWith('AT');
    const timeoutMs = isReset ? 10000 : isProto ? 8000 : 6000;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending) {
          this.pending = null;
          reject(new Error(`Tiempo de espera de respuesta OBD (${cmd})`));
        }
      }, timeoutMs);
      this.pending = { resolve, reject, timer };
      this.ws!.send(JSON.stringify({ type: 'cmd', cmd: command }));
    });
  }

  isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  private handleMessage(raw: string) {
    // Support both JSON protocol and plain-text lines
    let data: string | null = null;
    let err: string | null = null;
    try {
      const msg = JSON.parse(raw) as { type?: string; data?: string; message?: string };
      if (msg.type === 'error') err = msg.message ?? 'Error del bridge';
      else if (msg.type === 'resp') data = msg.data ?? '';
      else if (typeof msg.data === 'string') data = msg.data;
    } catch {
      // plain text response
      data = raw;
    }
    if (!this.pending) return;
    const { resolve, reject, timer } = this.pending;
    this.pending = null;
    clearTimeout(timer);
    if (err) reject(new Error(err));
    else resolve(data ?? '');
  }

  private failPending(err: Error) {
    if (!this.pending) return;
    const { reject, timer } = this.pending;
    this.pending = null;
    clearTimeout(timer);
    reject(err);
  }
}

export function createTransport(): Transport {
  return new WebSocketTransport();
}
