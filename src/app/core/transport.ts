import { Transport, TransportKind } from './obd.models';

/**
 * WebSocket transport: talks to a local bridge that forwards to the OBD TCP socket.
 * Protocol (simple JSON lines):
 *   client -> { type: 'cmd', cmd: '010C' }
 *   server -> { type: 'resp', data: '41 0C 1A F8' } | { type: 'error', message: '...' }
 */
export class WebSocketTransport implements Transport {
  readonly kind: TransportKind = 'websocket';
  private ws: WebSocket | null = null;
  private pending: {
    resolve: (v: string) => void;
    reject: (e: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;
  private buffer = '';

  connect(url: string): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        const ws = new WebSocket(url);
        this.ws = ws;
        const to = setTimeout(() => {
          ws.close();
          reject(new Error('Tiempo de espera al conectar con el bridge'));
        }, 5000);
        ws.onopen = () => {
          clearTimeout(to);
          resolve();
        };
        ws.onerror = () => {
          clearTimeout(to);
          reject(new Error('No se pudo conectar al bridge WebSocket'));
        };
        ws.onclose = () => {
          this.failPending(new Error('Conexión cerrada'));
          this.ws = null;
        };
        ws.onmessage = (ev) => this.handleMessage(String(ev.data));
      } catch (e) {
        reject(e instanceof Error ? e : new Error('Error al crear WebSocket'));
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
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('Bridge no conectado'));
    }
    if (this.pending) {
      return Promise.reject(new Error('Comando en curso'));
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending = null;
        reject(new Error('Tiempo de espera de respuesta OBD'));
      }, 4000);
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

/**
 * Demo transport: simulates a running vehicle with realistic-ish values.
 * Lets the UI be used/deployed on Vercel with no hardware.
 */
export class DemoTransport implements Transport {
  readonly kind: TransportKind = 'demo';
  private connected = false;
  private tick = 0;
  private demoDtcPresent = true;

  async connect(_target: string): Promise<void> {
    await delay(600);
    this.connected = true;
    this.tick = 0;
  }

  async disconnect(): Promise<void> {
    this.connected = false;
  }

  async send(command: string): Promise<string> {
    if (!this.connected) throw new Error('No conectado');
    await delay(60 + Math.random() * 60);
    this.tick++;
    const cmd = command.trim().toUpperCase();

    if (cmd === 'ATZ' || cmd === 'ATE0' || cmd === 'ATL0' || cmd === 'ATS0' || cmd === 'ATH0' || cmd === 'ATSP0') {
      return cmd === 'ATZ' ? 'ELM327 v2.1' : 'OK';
    }
    if (cmd === 'ATRV') {
      const v = 13.8 + Math.sin(this.tick / 8) * 0.4;
      return `${v.toFixed(1)}V`;
    }
    if (cmd === '0100') return '41 00 BE 3F A8 13'; // supported PIDs
    if (cmd === '03') {
      // demo: one stored DTC unless cleared
      return this.demoDtcPresent ? '43 01 33 00 00 00 00' : '43 00';
    }
    if (cmd === '04') {
      this.demoDtcPresent = false;
      return '44';
    }

    // Mode 01 PID responses
    const m = cmd.match(/^01([0-9A-F]{2})$/);
    if (m) {
      const pid = m[1];
      const b = this.demoBytes(pid);
      if (b) return `41 ${pid} ${b.map((n) => toHex(n)).join(' ')}`;
      return 'NO DATA';
    }
    return 'OK';
  }

  isConnected(): boolean {
    return this.connected;
  }

  private demoBytes(pid: string): number[] | null {
    const t = this.tick;
    const wave = Math.sin(t / 6);
    const wave2 = Math.sin(t / 10 + 1);
    switch (pid) {
      case '0C': { // RPM 0-8000 -> (A*256+B)/4
        const rpm = 850 + Math.max(0, wave) * 2200 + Math.random() * 80;
        const v = Math.round(rpm * 4);
        return [(v >> 8) & 0xff, v & 0xff];
      }
      case '0D': // speed 0-255
        return [Math.round(Math.max(0, wave) * 90 + Math.random() * 3)];
      case '05': // coolant temp A-40
        return [Math.round(88 + wave2 * 6)];
      case '0F': // intake temp A-40
        return [Math.round(35 + wave2 * 4)];
      case '11': // throttle 0-100%
        return [Math.round(((Math.max(0, wave) * 45 + 8) * 255) / 100)];
      case '04': // engine load
        return [Math.round(((Math.max(0, wave) * 55 + 15) * 255) / 100)];
      case '2F': // fuel level
        return [Math.round((62 * 255) / 100)];
      case '10': { // MAF (A*256+B)/100
        const maf = 2.5 + Math.max(0, wave) * 18;
        const v = Math.round(maf * 100);
        return [(v >> 8) & 0xff, v & 0xff];
      }
      default:
        return null;
    }
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function toHex(n: number): string {
  return n.toString(16).toUpperCase().padStart(2, '0');
}

export function createTransport(kind: TransportKind): Transport {
  return kind === 'websocket' ? new WebSocketTransport() : new DemoTransport();
}
