export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error';

export type TransportKind = 'websocket';

export interface ObdPidDef {
  pid: string; // e.g. '010C'
  name: string;
  shortName: string;
  unit: string;
  min: number;
  max: number;
  bytes: number;
  parse: (bytes: number[]) => number;
}

export interface PidReading {
  pid: string;
  name: string;
  shortName: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  time: number;
}

export interface DtcCode {
  code: string;
  status: 'stored' | 'pending' | 'permanent';
  description?: string;
  /** Generic system/part hint (OBD-II generic, may vary by vehicle). */
  hint?: string;
}

export interface ObdSnapshot {
  rpm: number | null;
  speed: number | null;
  coolantTemp: number | null;
  intakeTemp: number | null;
  throttle: number | null;
  engineLoad: number | null;
  fuelLevel: number | null;
  maf: number | null;
  voltage: number | null;
}

export interface Transport {
  readonly kind: TransportKind;
  connect(target: string): Promise<void>;
  disconnect(): Promise<void>;
  send(command: string): Promise<string>;
  onData?(cb: (data: string) => void): void;
  isConnected(): boolean;
}

export interface ConnectionConfig {
  transport: TransportKind;
  /** WebSocket URL of the bridge, e.g. ws://192.168.0.10:8080 */
  wsUrl: string;
  /** For display/docs: the OBD wifi target the bridge will use */
  obdHost: string;
  obdPort: number;
  pollIntervalMs: number;
}
