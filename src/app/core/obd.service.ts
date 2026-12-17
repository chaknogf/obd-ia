import { Injectable, computed, signal } from '@angular/core';
import { ConnectionConfig, ConnectionState, DtcCode, PidReading, Transport } from './obd.models';
import {
  DASHBOARD_PIDS,
  describeDtc,
  parseDtcResponse,
  parsePidResponse,
  parseSupportedBitmap,
  parseVoltage,
  PID_BY_CODE,
} from './obd-pids';
import { createTransport } from './transport';

/** PIDs polled every cycle (fast-changing values shown on the main screen). */
const CORE_PIDS = ['010C', '010D', '0105', '0104', '0111', '010B', '0142'];

const DEFAULT_CONFIG: ConnectionConfig = {
  transport: 'websocket',
  wsUrl: defaultWsUrl(),
  obdHost: '192.168.0.10',
  obdPort: 35000,
  pollIntervalMs: 800,
};

function isPrivateHost(hostname: string): boolean {
  if (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname === '[::1]'
  ) {
    return true;
  }
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname)) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname)) return true;
  const m = /^172\.(\d{1,3})\./.exec(hostname);
  return !!m && Number(m[1]) >= 16 && Number(m[1]) <= 31;
}

/**
 * When the bridge serves this app (private IP, not the Angular dev server on
 * :4200), the WebSocket lives on the same origin. That keeps the page on HTTP,
 * so ws:// is allowed and there is no mixed content.
 */
function defaultWsUrl(): string {
  if (typeof location === 'undefined') return 'ws://localhost:8080';
  const { protocol, hostname, port, host } = location;
  const isHttp = protocol === 'http:' || protocol === 'https:';
  if (isHttp && port !== '4200' && isPrivateHost(hostname)) {
    return `${protocol === 'https:' ? 'wss:' : 'ws:'}//${host}`;
  }
  return 'ws://localhost:8080';
}

@Injectable({ providedIn: 'root' })
export class ObdService {
  readonly state = signal<ConnectionState>('disconnected');
  readonly error = signal<string | null>(null);
  readonly readings = signal<Record<string, PidReading>>({});
  readonly dtcs = signal<DtcCode[]>([]);
  readonly voltage = signal<number | null>(null);
  readonly log = signal<string[]>([]);
  readonly config = signal<ConnectionConfig>(this.loadConfig());
  readonly lastUpdate = signal<number | null>(null);
  /** PIDs the ECU reported as supported via the 0100/0120/0140... bitmaps. */
  readonly supportedPids = signal<string[]>([]);

  readonly isConnected = computed(() => this.state() === 'connected');
  readonly isConnecting = computed(() => this.state() === 'connecting');

  readonly dashboardReadings = computed(() => {
    const r = this.readings();
    return DASHBOARD_PIDS.map((pid) => r[pid]).filter((x): x is PidReading => !!x);
  });

  readonly hasRealData = computed(() => Object.keys(this.readings()).length > 0);

  private transport: Transport | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private polling = false;
  private pollTick = 0;

  private bridgeCandidates(): string[] {
    const cfgUrl = this.config().wsUrl?.trim();
    const list: string[] = [];
    const add = (u: string | null | undefined) => {
      if (!u) return;
      const v = u.trim().replace(/\/+$/, '');
      if (!v) return;
      // Browsers block ws:// from https pages (mixed content).
      if (
        typeof location !== 'undefined' &&
        location.protocol === 'https:' &&
        v.startsWith('ws://')
      ) {
        return;
      }
      if (!list.includes(v)) list.push(v);
    };

    const isLocalPage =
      typeof location !== 'undefined' &&
      (location.hostname === 'localhost' || location.hostname === '127.0.0.1');

    // Prefer same-origin/default first (works when the bridge serves the app),
    // then localhost fallbacks (common when developing with ng serve), then the
    // manually configured URL.
    add(defaultWsUrl());
    if (isLocalPage) {
      add('ws://localhost:8080');
      add('ws://127.0.0.1:8080');
    }
    add(cfgUrl);

    if (typeof location !== 'undefined') {
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const host = location.hostname;
      if (host && !isLocalPage) {
        add(`${proto}//${host}:8080`);
      }
    }

    // Last-resort local fallbacks even on non-local pages (safe no-ops if unreachable).
    if (!isLocalPage && typeof location !== 'undefined' && location.protocol !== 'https:') {
      add('ws://localhost:8080');
      add('ws://127.0.0.1:8080');
    }

    return list.length > 0 ? list : ['ws://localhost:8080'];
  }

  async connect(): Promise<void> {
    if (this.state() === 'connecting' || this.state() === 'connected') return;
    this.error.set(null);
    this.state.set('connecting');

    const candidates = this.bridgeCandidates();
    let lastErr: unknown = null;

    for (let i = 0; i < candidates.length; i++) {
      const url = candidates[i];
      this.appendLog(
        candidates.length > 1
          ? `Conectando al bridge (${i + 1}/${candidates.length}) ${url}...`
          : `Conectando al bridge ${url}...`,
      );

      const transport = createTransport();
      this.transport = transport;
      try {
        await transport.connect(url);
        if (url !== this.config().wsUrl) {
          this.updateConfig({ wsUrl: url });
          this.appendLog(`Bridge detectado en ${url}`);
        }
        this.appendLog('Enlace establecido. Inicializando ELM327...');
        await this.initializeElm();
        this.state.set('connected');
        this.appendLog('Conectado y listo.');
        this.startPolling();
        // initial DTC read
        void this.readDtcs();
        return;
      } catch (e) {
        lastErr = e;
        const msg = e instanceof Error ? e.message : 'Error de conexión';
        this.appendLog(`No se pudo conectar a ${url}: ${msg}`);
        try {
          await transport.disconnect();
        } catch {
          /* ignore */
        }
        this.transport = null;
        // Mixed-content is a hard browser restriction; other ws:// candidates
        // will fail the same way.
        if (msg.toLowerCase().includes('mixed content')) break;
      }
    }

    const msg = lastErr instanceof Error ? lastErr.message : 'No se pudo conectar al bridge';
    this.error.set(msg);
    this.state.set('error');
  }

  async disconnect(): Promise<void> {
    this.stopPolling();
    const t = this.transport;
    this.transport = null;
    if (t) {
      try {
        await t.disconnect();
      } catch {
        /* ignore */
      }
    }
    this.state.set('disconnected');
    this.appendLog('Desconectado.');
  }

  async readDtcs(): Promise<void> {
    if (!this.transport || !this.isConnected()) return;
    const services: { mode: string; status: DtcCode['status']; label: string }[] = [
      { mode: '03', status: 'stored', label: 'almacenados' },
      { mode: '07', status: 'pending', label: 'pendientes' },
      { mode: '0A', status: 'permanent', label: 'permanentes' },
    ];
    const priority: Record<DtcCode['status'], number> = { stored: 0, pending: 1, permanent: 2 };
    const found = new Map<string, DtcCode>();

    for (const svc of services) {
      if (!this.transport?.isConnected()) break;
      try {
        const raw = await this.transport.send(svc.mode);
        this.appendLog(`DTCs ${svc.label} (${svc.mode}) <- ${raw}`);
        const modeByte = (0x40 + parseInt(svc.mode, 16))
          .toString(16)
          .toUpperCase()
          .padStart(2, '0');
        for (const code of parseDtcResponse(raw, modeByte)) {
          const prev = found.get(code);
          if (!prev || priority[svc.status] < priority[prev.status]) {
            const info = describeDtc(code);
            found.set(code, {
              code,
              status: svc.status,
              description: info.description,
              hint: info.hint,
            });
          }
        }
      } catch (e) {
        this.appendLog(`Error leyendo DTCs ${svc.label}: ${toMsg(e)}`);
      }
    }

    const list = [...found.values()];
    this.dtcs.set(list);
    if (list.length === 0) this.appendLog('Sin códigos de falla en la ECU.');
  }

  async clearDtcs(): Promise<void> {
    if (!this.transport || !this.isConnected()) return;
    try {
      const raw = await this.transport.send('04');
      this.appendLog(`Clear DTCs <- ${raw}`);
      this.dtcs.set([]);
    } catch (e) {
      this.appendLog(`Error borrando DTCs: ${toMsg(e)}`);
    }
  }

  updateConfig(patch: Partial<ConnectionConfig>): void {
    const next = { ...this.config(), ...patch };
    this.config.set(next);
    this.saveConfig(next);
  }

  private async initializeElm(): Promise<void> {
    const t = this.transport!;
    // Kia Soul 2010 (US) is typically ISO 9141-2 / KWP; some are CAN.
    // We try protocol auto first, then KWP fast, then ISO 9141-2.
    const base = ['ATZ', 'ATE0', 'ATL0', 'ATS0', 'ATH1', 'ATST64', 'ATAL'];
    for (const cmd of base) {
      try {
        const res = await t.send(cmd);
        this.appendLog(`${cmd} -> ${res}`);
      } catch (e) {
        this.appendLog(`${cmd} (aviso): ${toMsg(e)}`);
      }
    }

    // Kia Soul 2010: US models usually CAN 11/500 (SP6). Some markets use KWP2000 fast (SP5) or ISO 9141-2 (SP3).
    const protocolAttempts: { name: string; cmds: string[] }[] = [
      { name: 'AUTO', cmds: ['ATSP0'] },
      { name: 'CAN 11/500 (ISO 15765-4, común US 2008+)', cmds: ['ATSP6', 'ATH1', 'ATCAF1'] },
      { name: 'KWP2000 fast init (ISO 14230-4)', cmds: ['ATSP5'] },
      { name: 'ISO 9141-2', cmds: ['ATSP3'] },
      { name: 'KWP2000 5-baud init', cmds: ['ATSP4'] },
    ];

    let connectedProto = false;
    for (const attempt of protocolAttempts) {
      for (const cmd of attempt.cmds) {
        try {
          const res = await t.send(cmd);
          this.appendLog(`${cmd} -> ${res}`);
        } catch (e) {
          this.appendLog(`${cmd} (aviso): ${toMsg(e)}`);
        }
      }
      try {
        const r = await t.send('0100');
        this.appendLog(`0100 (${attempt.name}) -> ${r}`);
        const upper = r.toUpperCase();
        if (upper.includes('41 00') || upper.includes('4100')) {
          connectedProto = true;
          break;
        }
        if (
          upper.includes('CAN ERROR') ||
          upper.includes('UNABLE TO CONNECT') ||
          upper.includes('BUS INIT')
        ) {
          this.appendLog(`Protocolo ${attempt.name} no respondió, probando siguiente...`);
          continue;
        }
        // Got some other response (NO DATA etc) - still consider link alive but try next if clearly bad
        if (upper.includes('NO DATA')) {
          this.appendLog(`Protocolo ${attempt.name} sin datos, probando siguiente...`);
          continue;
        }
        connectedProto = true;
        break;
      } catch (e) {
        this.appendLog(`0100 (${attempt.name}) error: ${toMsg(e)}`);
      }
    }

    // show detected protocol
    try {
      const dp = await t.send('ATDPN');
      this.appendLog(`ATDPN -> ${dp}`);
    } catch (e) {
      this.appendLog(`ATDPN (aviso): ${toMsg(e)}`);
    }

    if (!connectedProto) {
      this.appendLog(
        'Aviso: no se confirmó protocolo OBD. Verifica contacto ON, adaptador y puerto.',
      );
    }

    await this.loadSupportedPids();
  }

  /**
   * Query the supported-PID bitmaps so we only poll PIDs this ECU actually
   * answers. Avoids wasting a cycle on NO DATA responses (MAF, oil temp, gear).
   */
  private async loadSupportedPids(): Promise<void> {
    const t = this.transport!;
    const ranges = ['0100', '0120', '0140', '0160', '01A0'];
    const supported = new Set<string>();
    let previous: string[] = [];

    for (let i = 0; i < ranges.length; i++) {
      // The next range is only valid when the previous bitmap advertises it.
      if (i > 0 && !previous.includes(ranges[i])) break;
      try {
        const raw = await t.send(ranges[i]);
        const pids = parseSupportedBitmap(ranges[i], raw);
        previous = pids;
        for (const p of pids) supported.add(p);
        this.appendLog(`${ranges[i]} soportados -> ${pids.length ? pids.join(' ') : 'ninguno'}`);
      } catch (e) {
        this.appendLog(`${ranges[i]} (aviso): ${toMsg(e)}`);
        break;
      }
    }

    this.supportedPids.set([...supported]);
  }

  private startPolling(): void {
    this.stopPolling();
    const ms = this.config().pollIntervalMs;
    // kick off immediately
    void this.pollOnce();
    this.pollTimer = setInterval(() => void this.pollOnce(), ms);
  }

  private stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.polling = false;
  }

  private async pollOnce(): Promise<void> {
    const t = this.transport;
    if (!t || !t.isConnected() || this.polling) return;
    this.polling = true;
    try {
      // Read voltage (best-effort)
      try {
        const vraw = await t.send('ATRV');
        const v = parseVoltage(vraw);
        if (v !== null) this.voltage.set(v);
      } catch {
        /* ignore */
      }

      const supported = this.supportedPids();
      // If the bitmap could not be read, fall back to trying every known PID.
      const allowed = supported.length ? new Set(supported) : new Set(DASHBOARD_PIDS);
      // Every third cycle also refresh the slower/secondary PIDs.
      const fullCycle = this.pollTick % 3 === 0;
      const pids = (fullCycle ? DASHBOARD_PIDS : CORE_PIDS).filter((pid) => allowed.has(pid));
      this.pollTick++;

      for (const pid of pids) {
        if (!this.transport?.isConnected()) break;
        const def = PID_BY_CODE.get(pid);
        if (!def) continue;
        try {
          const raw = await t.send(pid);
          const value = parsePidResponse(pid, raw);
          if (value !== null) {
            this.readings.update((cur) => ({
              ...cur,
              [pid]: {
                pid,
                name: def.name,
                shortName: def.shortName,
                value,
                unit: def.unit,
                min: def.min,
                max: def.max,
                time: Date.now(),
              },
            }));
          }
        } catch {
          // individual PID failure: keep last value
        }
      }
      this.lastUpdate.set(Date.now());
    } finally {
      this.polling = false;
    }
  }

  private appendLog(entry: string): void {
    const stamp = new Date().toLocaleTimeString();
    this.log.update((l) => [`[${stamp}] ${entry}`, ...l].slice(0, 80));
  }

  private loadConfig(): ConnectionConfig {
    try {
      const raw = localStorage.getItem('obd-config');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ConnectionConfig>;
        const merged = { ...DEFAULT_CONFIG, ...parsed, transport: 'websocket' as const };
        // If running locally and config still points to the old non-bridge OBD IP, prefer localhost bridge.
        const isLocal =
          typeof location !== 'undefined' &&
          (location.hostname === 'localhost' || location.hostname === '127.0.0.1');
        const sameOrigin = defaultWsUrl();
        const servedByBridge =
          typeof location !== 'undefined' &&
          sameOrigin !== 'ws://localhost:8080' &&
          location.port !== '4200';
        if (isLocal && (!merged.wsUrl || merged.wsUrl === 'ws://192.168.0.10:8080')) {
          merged.wsUrl = DEFAULT_CONFIG.wsUrl;
        } else if (servedByBridge && (!merged.wsUrl || merged.wsUrl === 'ws://192.168.0.10:8080')) {
          // The bridge serves the UI too: default to the same-origin WebSocket.
          merged.wsUrl = sameOrigin;
        }
        return merged;
      }
    } catch {
      /* ignore */
    }
    return { ...DEFAULT_CONFIG };
  }

  private saveConfig(cfg: ConnectionConfig): void {
    try {
      localStorage.setItem('obd-config', JSON.stringify(cfg));
    } catch {
      /* ignore */
    }
  }
}

function toMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
