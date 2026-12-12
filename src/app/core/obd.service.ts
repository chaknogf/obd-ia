import { Injectable, computed, signal } from '@angular/core';
import {
  ConnectionConfig,
  ConnectionState,
  DtcCode,
  PidReading,
  Transport,
} from './obd.models';
import { DASHBOARD_PIDS, OBD_PIDS, parseDtcResponse, parsePidResponse, parseVoltage, PID_BY_CODE } from './obd-pids';
import { createTransport } from './transport';

const DEFAULT_CONFIG: ConnectionConfig = {
  transport: 'websocket',
  wsUrl: 'ws://localhost:8080',
  obdHost: '192.168.0.10',
  obdPort: 35000,
  pollIntervalMs: 800,
};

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

  readonly isConnected = computed(() => this.state() === 'connected');
  readonly isConnecting = computed(() => this.state() === 'connecting');

  readonly dashboardReadings = computed(() => {
    const r = this.readings();
    return DASHBOARD_PIDS.map((pid) => r[pid]).filter((x): x is PidReading => !!x);
  });

  private transport: Transport | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private polling = false;

  async connect(): Promise<void> {
    if (this.state() === 'connecting' || this.state() === 'connected') return;
    const cfg = this.config();
    this.error.set(null);
    this.state.set('connecting');
    this.appendLog(`Conectando al bridge ${cfg.wsUrl}...`);

    const transport = createTransport();
    this.transport = transport;
    try {
      await transport.connect(cfg.wsUrl);
      this.appendLog('Enlace establecido. Inicializando ELM327...');
      await this.initializeElm();
      this.state.set('connected');
      this.appendLog('Conectado y listo.');
      this.startPolling();
      // initial DTC read
      void this.readDtcs();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Error de conexión';
      this.error.set(msg);
      this.state.set('error');
      this.appendLog(`Error: ${msg}`);
      try {
        await transport.disconnect();
      } catch {
        /* ignore */
      }
      this.transport = null;
    }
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
    try {
      const raw = await this.transport.send('03');
      this.appendLog(`DTCs <- ${raw}`);
      const codes = parseDtcResponse(raw);
      this.dtcs.set(
        codes.map((code) => ({ code, status: 'stored' as const, description: describeDtc(code) })),
      );
      if (codes.length === 0) this.appendLog('Sin códigos de falla almacenados.');
    } catch (e) {
      this.appendLog(`Error leyendo DTCs: ${toMsg(e)}`);
    }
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
    // Basic ELM327 init sequence. Errors are non-fatal individually.
    const initCmds = ['ATZ', 'ATE0', 'ATL0', 'ATS0', 'ATH0', 'ATSP0'];
    for (const cmd of initCmds) {
      try {
        const res = await t.send(cmd);
        this.appendLog(`${cmd} -> ${res}`);
      } catch (e) {
        this.appendLog(`${cmd} (aviso): ${toMsg(e)}`);
      }
    }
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

      for (const pid of DASHBOARD_PIDS) {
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
        const isLocal = typeof location !== 'undefined' && (location.hostname === 'localhost' || location.hostname === '127.0.0.1');
        if (isLocal && (!merged.wsUrl || merged.wsUrl === 'ws://192.168.0.10:8080')) {
          merged.wsUrl = DEFAULT_CONFIG.wsUrl;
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

function describeDtc(code: string): string {
  const map: Record<string, string> = {
    P0100: 'Fallo circuito MAF',
    P0133: 'Respuesta lenta sensor O2 (Banco 1, Sensor 1)',
    P0171: 'Mezcla pobre (Banco 1)',
    P0300: 'Fallo de encendido aleatorio/múltiple',
    P0420: 'Eficiencia catalizador bajo umbral (Banco 1)',
    P0442: 'Fuga pequeña sistema EVAP',
    P0500: 'Fallo sensor velocidad vehículo',
    P0606: 'Fallo PCM/ECM',
    P0700: 'Fallo sistema control transmisión',
  };
  return map[code] ?? 'Código de diagnóstico (ver manual)';
}
