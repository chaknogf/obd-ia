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
  {
    pid: '0106',
    name: 'Ajuste combustible corto B1',
    shortName: 'STFT B1',
    unit: '%',
    min: -100,
    max: 100,
    bytes: 1,
    parse: ([a]) => ((a - 128) * 100) / 128,
  },
  {
    pid: '0107',
    name: 'Ajuste combustible largo B1',
    shortName: 'LTFT B1',
    unit: '%',
    min: -100,
    max: 100,
    bytes: 1,
    parse: ([a]) => ((a - 128) * 100) / 128,
  },
  {
    pid: '010B',
    name: 'Presión manifold',
    shortName: 'MAP',
    unit: 'kPa',
    min: 0,
    max: 255,
    bytes: 1,
    parse: ([a]) => a,
  },
  {
    pid: '010E',
    name: 'Avance de encendido',
    shortName: 'Avance',
    unit: '°',
    min: -64,
    max: 64,
    bytes: 1,
    parse: ([a]) => a / 2 - 64,
  },
  {
    pid: '011F',
    name: 'Tiempo motor encendido',
    shortName: 'Tiempo',
    unit: 's',
    min: 0,
    max: 65535,
    bytes: 2,
    parse: ([a, b]) => a * 256 + b,
  },
  {
    pid: '0142',
    name: 'Voltaje módulo control',
    shortName: 'Voltaje ECU',
    unit: 'V',
    min: 0,
    max: 16,
    bytes: 2,
    parse: ([a, b]) => (a * 256 + b) / 1000,
  },
  {
    pid: '015C',
    name: 'Temp. aceite motor',
    shortName: 'Aceite',
    unit: '°C',
    min: -40,
    max: 210,
    bytes: 1,
    parse: ([a]) => a - 40,
  },
  // Transmission / drivetrain related (standard where supported)
  {
    pid: '01A4',
    name: 'Marcha actual (transmisión)',
    shortName: 'Marcha',
    unit: '',
    min: 0,
    max: 16,
    bytes: 4,
    parse: (bytes) => {
      // Per SAE J1979-DA: payload is ratio/support + gear. Many cars return 1 data byte in simplified form.
      // Common ELM layout: A=support/ratio hi, B=ratio lo, C=gear. But varies.
      // If 4 bytes: D (last) often gear; if 1 byte: A is gear.
      const b = bytes.length >= 4 ? bytes[3] : bytes[bytes.length - 1];
      return b;
    },
  },
  {
    pid: '010C', // keep unique by pid in map; will be deduped below
    name: 'RPM del motor',
    shortName: 'RPM',
    unit: 'rpm',
    min: 0,
    max: 8000,
    bytes: 2,
    parse: ([a, b]) => (a * 256 + b) / 4,
  },
];

// Deduplicate by pid while preserving first occurrence
const seen = new Set<string>();
export const OBD_PIDS_UNIQUE: ObdPidDef[] = [];
for (const p of OBD_PIDS) {
  if (seen.has(p.pid)) continue;
  seen.add(p.pid);
  OBD_PIDS_UNIQUE.push(p);
}

export const PID_BY_CODE = new Map(OBD_PIDS_UNIQUE.map((p) => [p.pid, p]));

/** PIDs shown on the main dashboard (in order). */
export const DASHBOARD_PIDS = [
  '010C', // RPM
  '010D', // speed
  '0105', // coolant
  '0110', // MAF
  '0104', // load
  '0111', // throttle
  '010B', // MAP
  '010F', // intake temp
  '015C', // oil temp
  '0142', // module voltage
  '012F', // fuel
  '0106', // STFT
  '0107', // LTFT
  '010E', // timing
  '011F', // run time
  '01A4', // gear
];

function normalize(raw: string): string {
  return raw
    .replace(/SEARCHING\.{0,3}/gi, '')
    .replace(/STOPPED/gi, '')
    .replace(/\r/g, '\n')
    .replace(/>/g, ' ')
    .trim()
    .toUpperCase();
}

function hexBytes(text: string): number[] {
  return text
    .trim()
    .split(/\s+/)
    .filter((t) => /^[0-9A-F]{2}$/.test(t))
    .map((t) => parseInt(t, 16));
}

/**
 * Convert a CAN response line to a list of byte values.
 * Handles both spaced ("7E8 06 41 0C 0B B8") and compact ("7E806410C0BB8") forms.
 * For compact CAN frames with 3-char header (7E8/7E9/7EA/7EB/7DF), strips header first.
 */
function lineToBytes(line: string): number[] {
  const spaced = hexBytes(line);
  if (spaced.length >= 3) return spaced;

  const compact = line.replace(/\s+/g, '');
  if (!/^[0-9A-F]+$/.test(compact)) return [];
  // CAN header is 3 hex chars (e.g. 7E8). If length is odd, likely header+bytes.
  let hex = compact;
  if (hex.length % 2 !== 0) {
    // try strip 3-char CAN header
    if (/^(7E[0-9A-F]|7DF)/.test(hex)) {
      hex = hex.substring(3);
    } else {
      hex = hex.substring(1); // fallback
    }
  } else {
    // even length: could be "7E806410C0BB8" (12 chars, even) but first 3 are header => misaligned.
    // Detect CAN header: starts with 7E/7DF and treating as header+payload makes sense.
    if (/^(7E[0-9A-F]|7DF)/.test(hex)) {
      const maybe = hex.substring(3); // drop 3-char header
      if (maybe.length % 2 === 0 && maybe.length >= 4) {
        hex = maybe;
      }
    }
  }
  const out: number[] = [];
  for (let i = 0; i + 1 < hex.length; i += 2) {
    const n = parseInt(hex.substring(i, i + 2), 16);
    if (Number.isFinite(n)) out.push(n);
  }
  return out;
}

/**
 * Extract payload bytes for a Mode 01 PID response.
 * Handles:
 *  - "41 0C 1A F8" (space separated)
 *  - "7E8 06 41 0C 1A F8" (CAN with header + length)
 *  - "7E804410C1AF8" (compact/no spaces)
 *  - multi-line/multi-ECU responses (returns first valid)
 */
export function parsePidResponse(pid: string, raw: string): number | null {
  const def = PID_BY_CODE.get(pid.toUpperCase());
  if (!def) return null;
  const clean = normalize(raw);
  if (!clean || clean.includes('NO DATA') || clean.includes('CAN ERROR') || clean.includes('UNABLE TO CONNECT') || clean.includes('BUS INIT') || clean === '?') {
    return null;
  }

  const mode = pid.substring(0, 2); // "01"
  const code = pid.substring(2, 4).toUpperCase(); // "0C"
  const modeResp = 0x40 + parseInt(mode, 16); // 0x41
  const pidByte = parseInt(code, 16);

  const lines = clean.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    const bytes = lineToBytes(line);
    if (bytes.length < 2) continue;

    // Find "41 XX" sequence within bytes (skips CAN header/length bytes)
    for (let i = 0; i < bytes.length - 1; i++) {
      if (bytes[i] === modeResp && bytes[i + 1] === pidByte) {
        const payload = bytes.slice(i + 2, i + 2 + def.bytes);
        if (payload.length >= def.bytes) {
          const value = def.parse(payload);
          if (Number.isFinite(value)) return round2(value);
        }
      }
    }

    // Fallback: some adapters return just payload after echo in odd formats
    const compact = line.replace(/\s+/g, '');
    const expectedResp = `4${mode.charAt(1)}${code}`;
    const idx = compact.indexOf(expectedResp);
    if (idx >= 0) {
      const rest = compact.substring(idx + 4);
      const needed = def.bytes * 2;
      if (rest.length >= needed) {
        const payload: number[] = [];
        for (let i = 0; i + 1 < Math.min(rest.length, needed + 2); i += 2) {
          const n = parseInt(rest.substring(i, i + 2), 16);
          if (Number.isFinite(n)) payload.push(n);
        }
        if (payload.length >= def.bytes) {
          const value = def.parse(payload.slice(0, def.bytes));
          if (Number.isFinite(value)) return round2(value);
        }
      }
    }
  }

  return null;
}

/**
 * Split a raw response line into per-frame payloads.
 * Handles spaced ("7E8 06 41 0C 0A 5C") and compact ("7E806410C0A5C")
 * forms, plus multiple concatenated CAN frames ("7E90243007E8024300").
 * For CAN frames the 3-char header and the length byte are stripped, so each
 * returned string starts with the OBD service byte (41/43/47/4A).
 */
function splitPayloadFrames(line: string): string[] {
  const compact = line.replace(/\s+/g, '').toUpperCase();
  if (!/^[0-9A-F]+$/.test(compact)) return [];
  const out: string[] = [];
  let i = 0;
  while (i < compact.length) {
    const rest = compact.substring(i);
    const header = /^(7E[0-9A-F]|7DF)/.exec(rest);
    if (header && rest.length >= 5) {
      const len = parseInt(rest.substring(3, 5), 16);
      // Single-frame ISO-TP responses carry a length <= 7. First frames (len > 7) are ignored here.
      if (Number.isFinite(len) && len <= 7) {
        const frameLen = 3 + 2 + len * 2;
        if (rest.length >= frameLen) {
          out.push(rest.substring(5, frameLen));
          i += frameLen;
          continue;
        }
        out.push(rest.substring(5));
        break;
      }
    }
    out.push(rest);
    break;
  }
  return out;
}

/** Parse a supported-PID bitmap response (0100/0120/0140/0160/01A0). */
export function parseSupportedBitmap(request: string, raw: string): string[] {
  const clean = normalize(raw);
  if (!clean || clean.includes('NO DATA') || clean.includes('CAN ERROR') || clean.includes('UNABLE TO CONNECT')) {
    return [];
  }
  const base = parseInt(request.substring(2, 4), 16); // 0x00, 0x20, 0x40...
  const supported: string[] = [];
  const lines = clean.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    for (const frame of splitPayloadFrames(line)) {
      // locate "41 xx" inside the payload
      const needle = `41${base.toString(16).toUpperCase().padStart(2, '0')}`;
      let idx = frame.indexOf(needle);
      while (idx >= 0) {
        const rest = frame.substring(idx + 4);
        if (rest.length >= 8) {
          const bitmap = [
            parseInt(rest.substring(0, 2), 16),
            parseInt(rest.substring(2, 4), 16),
            parseInt(rest.substring(4, 6), 16),
            parseInt(rest.substring(6, 8), 16),
          ];
          if (bitmap.every((n) => Number.isFinite(n))) {
            for (let bit = 0; bit < 32; bit++) {
              const byteIdx = Math.floor(bit / 8);
              const mask = 1 << (7 - (bit % 8));
              if (bitmap[byteIdx] & mask) {
                const pidNum = base + 1 + bit;
                supported.push(`01${pidNum.toString(16).toUpperCase().padStart(2, '0')}`);
              }
            }
          }
        }
        idx = frame.indexOf(needle, idx + 2);
      }
    }
  }
  return [...new Set(supported)];
}

/**
 * Parse a Mode 03/07/0A DTC response.
 * @param mode response service byte: '43' stored, '47' pending, '4A' permanent.
 */
export function parseDtcResponse(raw: string, mode = '43'): string[] {
  const clean = normalize(raw);
  if (!clean || clean.includes('NO DATA') || clean.includes('CAN ERROR') || clean.includes('UNABLE TO CONNECT')) {
    return [];
  }
  const marker = mode.toUpperCase();
  const codes: string[] = [];
  const seenCodes = new Set<string>();
  const lines = clean.split(/\n+/).map((l) => l.trim()).filter(Boolean);

  for (const line of lines.length ? lines : [clean]) {
    for (const frame of splitPayloadFrames(line)) {
      // find the service byte; normally at index 0 but be tolerant of stray framing
      let idx = frame.indexOf(marker);
      while (idx >= 0) {
        const rest = frame.substring(idx + 2);
        const bytes: number[] = [];
        for (let i = 0; i + 1 < rest.length; i += 2) {
          const b = parseInt(rest.substring(i, i + 2), 16);
          if (Number.isFinite(b)) bytes.push(b);
        }
        for (let i = 0; i + 1 < bytes.length; i += 2) {
          const a = bytes[i];
          const b = bytes[i + 1];
          if (a === 0 && b === 0) continue;
          const type = ['P', 'C', 'B', 'U'][(a >> 6) & 0x3];
          const d2 = ((a >> 4) & 0x3).toString(16).toUpperCase();
          const d3 = (a & 0xf).toString(16).toUpperCase();
          const d4 = ((b >> 4) & 0xf).toString(16).toUpperCase();
          const d5 = (b & 0xf).toString(16).toUpperCase();
          const code = `${type}${d2}${d3}${d4}${d5}`;
          if (!seenCodes.has(code)) {
            seenCodes.add(code);
            codes.push(code);
          }
        }
        idx = frame.indexOf(marker, idx + 2);
      }
    }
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

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
