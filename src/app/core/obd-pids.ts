import { ObdPidDef } from './obd.models';

/**
 * Standard OBD-II Mode 01 PIDs.
 * Parse functions receive the data bytes (A, B, C, D...) after the mode+pid echo.
 */
export const OBD_PIDS: ObdPidDef[] = [
  {
    pid: '010C',
    name: 'RPM del motor',
    shortName: 'RPM',
    unit: 'rpm',
    min: 0,
    max: 8000,
    bytes: 2,
    parse: ([a, b]) => (a * 256 + b) / 4,
  },
  {
    pid: '010D',
    name: 'Velocidad',
    shortName: 'Velocidad',
    unit: 'km/h',
    min: 0,
    max: 240,
    bytes: 1,
    parse: ([a]) => a,
  },
  {
    pid: '0105',
    name: 'Temp. refrigerante',
    shortName: 'Refrigerante',
    unit: '°C',
    min: -40,
    max: 215,
    bytes: 1,
    parse: ([a]) => a - 40,
  },
  {
    pid: '010F',
    name: 'Temp. admisión',
    shortName: 'Admisión',
    unit: '°C',
    min: -40,
    max: 215,
    bytes: 1,
    parse: ([a]) => a - 40,
  },
  {
    pid: '0111',
    name: 'Acelerador',
    shortName: 'Acelerador',
    unit: '%',
    min: 0,
    max: 100,
    bytes: 1,
    parse: ([a]) => (a * 100) / 255,
  },
  {
    pid: '0104',
    name: 'Carga del motor',
    shortName: 'Carga',
    unit: '%',
    min: 0,
    max: 100,
    bytes: 1,
    parse: ([a]) => (a * 100) / 255,
  },
  {
    pid: '012F',
    name: 'Nivel de combustible',
    shortName: 'Combustible',
    unit: '%',
    min: 0,
    max: 100,
    bytes: 1,
    parse: ([a]) => (a * 100) / 255,
  },
  {
    pid: '0110',
    name: 'Flujo de aire (MAF)',
    shortName: 'MAF',
    unit: 'g/s',
    min: 0,
    max: 655,
    bytes: 2,
    parse: ([a, b]) => (a * 256 + b) / 100,
  },
];

export const PID_BY_CODE = new Map(OBD_PIDS.map((p) => [p.pid, p]));

/** PIDs shown on the main dashboard gauges (in order). */
export const DASHBOARD_PIDS = ['010C', '010D', '0105', '0104', '0111', '012F'];

export function parsePidResponse(pid: string, raw: string): number | null {
  const def = PID_BY_CODE.get(pid.toUpperCase());
  if (!def) return null;
  // Normalize: remove spaces, line breaks, '>' prompt, 'SEARCHING...', etc.
  const clean = raw
    .replace(/SEARCHING\.{0,3}/gi, '')
    .replace(/>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();

  // Expect response like "41 0C 1A F8" for request "010C"
  const mode = pid.substring(0, 2);
  const code = pid.substring(2, 4);
  const expected = `4${mode.charAt(1)} ${code}`.toUpperCase(); // 41 0C
  const idx = clean.indexOf(expected);
  if (idx === -1) return null;
  const payload = clean
    .substring(idx + expected.length)
    .trim()
    .split(' ')
    .filter((t) => /^[0-9A-F]{1,2}$/.test(t))
    .map((t) => parseInt(t, 16));
  if (payload.length < def.bytes) return null;
  const value = def.parse(payload);
  if (!Number.isFinite(value)) return null;
  return Math.round(value * 100) / 100;
}

export function parseDtcResponse(raw: string): string[] {
  const clean = raw
    .replace(/SEARCHING\.{0,3}/gi, '')
    .replace(/>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
  // "43 01 33 00 00 00 00" -> P0133
  const idx = clean.indexOf('43 ');
  if (idx === -1) return [];
  const bytes = clean
    .substring(idx + 3)
    .trim()
    .split(' ')
    .filter((t) => /^[0-9A-F]{2}$/.test(t))
    .map((t) => parseInt(t, 16));
  const codes: string[] = [];
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const a = bytes[i];
    const b = bytes[i + 1];
    if (a === 0 && b === 0) continue;
    const type = ['P', 'C', 'B', 'U'][(a >> 6) & 0x3];
    const d2 = ((a >> 4) & 0x3).toString(16).toUpperCase();
    const d3 = (a & 0xf).toString(16).toUpperCase();
    const d4 = ((b >> 4) & 0xf).toString(16).toUpperCase();
    const d5 = (b & 0xf).toString(16).toUpperCase();
    codes.push(`${type}${d2}${d3}${d4}${d5}`);
  }
  return codes;
}

export function parseVoltage(raw: string): number | null {
  // ATRV response like "12.6V"
  const m = raw.match(/([0-9]+(?:\.[0-9]+)?)\s*V/i);
  if (!m) return null;
  const v = parseFloat(m[1]);
  return Number.isFinite(v) ? Math.round(v * 10) / 10 : null;
}
