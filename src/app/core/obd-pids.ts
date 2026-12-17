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
  if (
    !clean ||
    clean.includes('NO DATA') ||
    clean.includes('CAN ERROR') ||
    clean.includes('UNABLE TO CONNECT') ||
    clean.includes('BUS INIT') ||
    clean === '?'
  ) {
    return null;
  }

  const mode = pid.substring(0, 2); // "01"
  const code = pid.substring(2, 4).toUpperCase(); // "0C"
  const modeResp = 0x40 + parseInt(mode, 16); // 0x41
  const pidByte = parseInt(code, 16);

  const lines = clean
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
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
  if (
    !clean ||
    clean.includes('NO DATA') ||
    clean.includes('CAN ERROR') ||
    clean.includes('UNABLE TO CONNECT')
  ) {
    return [];
  }
  const base = parseInt(request.substring(2, 4), 16); // 0x00, 0x20, 0x40...
  const supported: string[] = [];
  const lines = clean
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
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
  if (
    !clean ||
    clean.includes('NO DATA') ||
    clean.includes('CAN ERROR') ||
    clean.includes('UNABLE TO CONNECT') ||
    clean.includes('BUS INIT') ||
    clean === '?'
  ) {
    return [];
  }
  const marker = mode.toUpperCase();
  const codes: string[] = [];
  const seenCodes = new Set<string>();
  const lines = clean
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines.length ? lines : [clean]) {
    for (const frame of splitPayloadFrames(line)) {
      // Negative response: 7F <requestMode> <err>
      if (frame.startsWith('7F')) continue;

      // find the service byte; normally at index 0 but be tolerant of stray framing
      let idx = frame.indexOf(marker);
      while (idx >= 0) {
        const rest = frame.substring(idx + 2);
        const bytes: number[] = [];
        for (let i = 0; i + 1 < rest.length; i += 2) {
          const b = parseInt(rest.substring(i, i + 2), 16);
          if (Number.isFinite(b)) bytes.push(b);
        }

        // Some ECUs include a count byte after 43/47/4A. Heuristic:
        // if bytes[0] looks like a count and matches the number of non-zero
        // DTC pairs in bytes[1..], skip it. Otherwise parse as raw DTC pairs.
        let start = 0;
        if (bytes.length >= 3 && bytes.length % 2 === 1) {
          const count = bytes[0];
          const tail = bytes.slice(1);
          const tailPairs: Array<[number, number]> = [];
          for (let i = 0; i + 1 < tail.length; i += 2) tailPairs.push([tail[i], tail[i + 1]]);
          const nonZeroTail = tailPairs.filter(
            ([a, b]) => !((a === 0 && b === 0) || (a === 0xff && b === 0xff)),
          );
          const rawPairs: Array<[number, number]> = [];
          for (let i = 0; i + 1 < bytes.length; i += 2) rawPairs.push([bytes[i], bytes[i + 1]]);
          const nonZeroRaw = rawPairs.filter(
            ([a, b]) => !((a === 0 && b === 0) || (a === 0xff && b === 0xff)),
          );
          // Prefer count-prefixed interpretation when the count matches.
          if (count === nonZeroTail.length && count !== nonZeroRaw.length) {
            start = 1;
          }
        }

        for (let i = start; i + 1 < bytes.length; i += 2) {
          const a = bytes[i];
          const b = bytes[i + 1];
          if (a === 0 && b === 0) continue;
          // Skip padding bytes (0xFF, often used by some ECUs)
          if (a === 0xff && b === 0xff) continue;
          const code = decodeDtcBytes(a, b);
          if (!code) continue;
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

/** Decode two DTC bytes into a SAE J2012 code like P0420. */
export function decodeDtcBytes(a: number, b: number): string | null {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  if (a < 0 || a > 255 || b < 0 || b > 255) return null;
  const type = ['P', 'C', 'B', 'U'][(a >> 6) & 0x3];
  const d2 = ((a >> 4) & 0x3).toString(16).toUpperCase();
  const d3 = (a & 0xf).toString(16).toUpperCase();
  const d4 = ((b >> 4) & 0xf).toString(16).toUpperCase();
  const d5 = (b & 0xf).toString(16).toUpperCase();
  return `${type}${d2}${d3}${d4}${d5}`;
}

export interface DtcInfo {
  code: string;
  system: string;
  standard: 'generic' | 'manufacturer';
  description: string;
  hint: string;
}

const DTC_DB: Record<string, { description: string; hint: string }> = {
  P0010: {
    description: 'Actuador de posición del árbol de levas "A" (Banco 1) — circuito',
    hint: 'Solenoide/actuador VVT, cableado, aceite sucio o nivel bajo.',
  },
  P0011: {
    description: 'Posición del árbol de levas "A" adelantada (Banco 1)',
    hint: 'VVT atascado/adelantado: aceite, solenoide VVT, cadena de tiempo.',
  },
  P0030: {
    description: 'Calentador del sensor O2 (Banco 1, Sensor 1) — circuito',
    hint: 'Calentador del sensor O2 upstream, fusible, cableado/conector.',
  },
  P0100: {
    description: 'Circuito del sensor de flujo de masa de aire (MAF)',
    hint: 'Sensor MAF sucio/dañado, entrada de aire, cableado o conector.',
  },
  P0101: {
    description: 'Rango/rendimiento del sensor MAF',
    hint: 'MAF sucio, fuga de aire tras el MAF, filtro de aire, sensor defectuoso.',
  },
  P0102: {
    description: 'Señal baja en circuito MAF',
    hint: 'MAF desconectado/dañado, cortocircuito a tierra, cableado.',
  },
  P0105: {
    description: 'Circuito sensor MAP/BARO',
    hint: 'Sensor MAP, manguera de vacío (si aplica), cableado.',
  },
  P0110: {
    description: 'Circuito sensor temperatura de aire de admisión (IAT)',
    hint: 'Sensor IAT, conector, cableado.',
  },
  P0113: {
    description: 'Señal alta en sensor IAT',
    hint: 'Sensor IAT desconectado, circuito abierto, conector.',
  },
  P0115: {
    description: 'Circuito sensor temperatura refrigerante (ECT)',
    hint: 'Sensor ECT, termostato, cableado/conector.',
  },
  P0128: {
    description: 'Termostato — temperatura de refrigerante por debajo del rango',
    hint: 'Termostato pegado abierto, sensor ECT, nivel de refrigerante bajo.',
  },
  P0130: {
    description: 'Sensor O2 (Banco 1, Sensor 1) — circuito',
    hint: 'Sensor de oxígeno upstream, cableado, mezcla aire/combustible.',
  },
  P0131: {
    description: 'Sensor O2 (B1S1) señal baja (mezcla pobre)',
    hint: 'Fuga de vacío, sensor O2, presión de combustible baja, MAF.',
  },
  P0132: {
    description: 'Sensor O2 (B1S1) señal alta (mezcla rica)',
    hint: 'Inyectores goteando, presión combustible alta, sensor O2, EVAP.',
  },
  P0133: {
    description: 'Sensor O2 (B1S1) respuesta lenta',
    hint: 'Sensor O2 envejecido/contaminado, fuga de escape, cableado.',
  },
  P0134: {
    description: 'Sensor O2 (B1S1) sin actividad detectada',
    hint: 'Sensor O2 o su calentador, fusible, cableado/conector.',
  },
  P0171: {
    description: 'Sistema demasiado pobre (Banco 1)',
    hint: 'Fuga de vacío/admisión, MAF sucio, bomba/filtro combustible, sensor O2.',
  },
  P0172: {
    description: 'Sistema demasiado rico (Banco 1)',
    hint: 'Inyector goteando, filtro aire sucio, presión combustible alta, MAF.',
  },
  P0300: {
    description: 'Fallo de encendido aleatorio/múltiple detectado',
    hint: 'Bujías/bobinas, inyectores, fuga de vacío, compresión, combustible.',
  },
  P0301: {
    description: 'Fallo de encendido en cilindro 1',
    hint: 'Bujía/bobina/injector del cilindro 1, compresión, cableado.',
  },
  P0302: {
    description: 'Fallo de encendido en cilindro 2',
    hint: 'Bujía/bobina/injector del cilindro 2, compresión, cableado.',
  },
  P0303: {
    description: 'Fallo de encendido en cilindro 3',
    hint: 'Bujía/bobina/injector del cilindro 3, compresión, cableado.',
  },
  P0304: {
    description: 'Fallo de encendido en cilindro 4',
    hint: 'Bujía/bobina/injector del cilindro 4, compresión, cableado.',
  },
  P0325: {
    description: 'Sensor de detonación (Banco 1) — circuito',
    hint: 'Sensor de knock, arnés, ECU; a veces vibración/soporte motor.',
  },
  P0335: {
    description: 'Sensor de posición del cigüeñal "A" — circuito',
    hint: 'Sensor CKP, reluctor/rueda fónica, cableado; puede causar no arranque.',
  },
  P0340: {
    description: 'Sensor de posición del árbol de levas "A" — circuito',
    hint: 'Sensor CMP, sincronización/tiempo, cableado/conector.',
  },
  P0420: {
    description: 'Eficiencia del catalizador por debajo del umbral (Banco 1)',
    hint: 'Catalizador degradado, fugas en escape, sensor O2 trasero/ delantero.',
  },
  P0440: {
    description: 'Sistema EVAP — mal funcionamiento',
    hint: 'Tapa de combustible floja/dañada, mangueras EVAP, purga/cánister.',
  },
  P0442: {
    description: 'Sistema EVAP — fuga pequeña detectada',
    hint: 'Tapa de gasolina, manguera agrietada, válvula de purga EVAP.',
  },
  P0455: {
    description: 'Sistema EVAP — fuga grande detectada',
    hint: 'Tapa de gasolina ausente/floja, manguera EVAP desconectada.',
  },
  P0500: {
    description: 'Sensor de velocidad del vehículo (VSS)',
    hint: 'Sensor VSS, cableado, engrane/ABS, cuadro de instrumentos.',
  },
  P0505: {
    description: 'Sistema control de ralentí (IAC) — mal funcionamiento',
    hint: 'Válvula IAC, cuerpo de aceleración sucio, fuga de vacío.',
  },
  P0562: {
    description: 'Voltaje del sistema bajo',
    hint: 'Batería débil, alternador, conexiones/cables de batería, tierra.',
  },
  P0563: {
    description: 'Voltaje del sistema alto',
    hint: 'Regulador/alternador sobrecargando, conexión de batería.',
  },
  P0606: {
    description: 'PCM/ECM — error de procesador',
    hint: 'Fallo interno de ECU, voltaje inestable, conectores/tierras; raro.',
  },
  P0700: {
    description: 'Sistema de control de transmisión — falla (solicita DTCs de TCM)',
    hint: 'La ECU de motor detecta falla en transmisión; leer códigos de TCM.',
  },
  P0715: {
    description: 'Sensor de velocidad de entrada/turbina — circuito',
    hint: 'Sensor de velocidad de entrada, cableado, TCM.',
  },
  P0720: {
    description: 'Sensor de velocidad de salida — circuito',
    hint: 'Sensor de velocidad de salida, cableado, TCM.',
  },
  P0730: {
    description: 'Relación de marcha incorrecta',
    hint: 'Nivel/estado de ATF, solenoides, desgaste interno de transmisión.',
  },
  P0740: {
    description: 'Solenoide de embrague convertidor de par (TCC) — circuito',
    hint: 'Solenoide TCC, ATF, cableado, cuerpo de válvulas.',
  },
};

function systemForCode(code: string): string {
  const c = code.charAt(0).toUpperCase();
  if (c === 'P') return 'Tren motriz (motor/transmisión)';
  if (c === 'C') return 'Chasis (ABS/frenos/suspensión)';
  if (c === 'B') return 'Carrocería (airbag, A/C, confort)';
  if (c === 'U') return 'Red/comunicación entre módulos';
  return 'Sistema desconocido';
}

function genericHintForCode(code: string): { description: string; hint: string } {
  const c = code.toUpperCase();
  const isGeneric = c.length >= 2 && (c[1] === '0' || c[1] === '2');
  const prefix = c.substring(0, 3);

  if (c.startsWith('P01'))
    return {
      description: 'Falla en medición de aire/combustible (sensores)',
      hint: 'Revisar sensores MAF/MAP/IAT/O2, admisión y cableado.',
    };
  if (c.startsWith('P02'))
    return {
      description: 'Falla en circuito de inyectores/combustible',
      hint: 'Revisar inyectores, presión de combustible y cableado.',
    };
  if (c.startsWith('P03'))
    return {
      description: 'Falla de encendido o misfire',
      hint: 'Revisar bujías, bobinas, inyectores y compresión.',
    };
  if (c.startsWith('P04'))
    return {
      description: 'Falla en control de emisiones auxiliares/EVAP/EGR',
      hint: 'Revisar EVAP, EGR, válvulas y mangueras.',
    };
  if (c.startsWith('P05'))
    return {
      description: 'Falla en velocidad/ralentí/controles auxiliares',
      hint: 'Revisar sensores de velocidad, IAC/cuerpo de aceleración.',
    };
  if (c.startsWith('P06'))
    return {
      description: 'Falla en ECU/computadora o circuito interno',
      hint: 'Revisar voltaje, tierras y conectores; posible ECU.',
    };
  if (c.startsWith('P07'))
    return {
      description: 'Falla en transmisión',
      hint: 'Revisar ATF, sensores/solenoides de transmisión y TCM.',
    };
  if (c.startsWith('U0'))
    return {
      description: 'Falla de comunicación entre módulos (CAN/bus)',
      hint: 'Revisar red CAN, conectores, alimentación de módulos.',
    };
  if (c.startsWith('C0'))
    return {
      description: 'Falla en chasis/frenos/ABS',
      hint: 'Revisar sensores ABS, frenos, cableado del chasis.',
    };
  if (c.startsWith('B0'))
    return {
      description: 'Falla en carrocería/confort/airbag',
      hint: 'Revisar módulo de carrocería, sensores, cableado.',
    };

  return {
    description: isGeneric
      ? `Código OBD-II genérico ${prefix}x (ver definición específica)`
      : `Código específico del fabricante ${c} (requiere datos del fabricante)`,
    hint: isGeneric
      ? 'Código genérico SAE: el significado exacto depende del subcódigo y del vehículo.'
      : 'Código del fabricante: usa manual/servicio del vehículo para la definición exacta.',
  };
}

export function describeDtc(code: string): DtcInfo {
  const normalized = code.trim().toUpperCase();
  const db = DTC_DB[normalized];
  const generic = genericHintForCode(normalized);
  const isGeneric =
    normalized.length >= 2 &&
    (normalized[1] === '0' ||
      normalized[1] === '2' ||
      normalized[1] === '1' ||
      normalized[1] === '3');
  return {
    code: normalized,
    system: systemForCode(normalized),
    standard: isGeneric ? 'generic' : 'manufacturer',
    description: db?.description ?? generic.description,
    hint: db?.hint ?? generic.hint,
  };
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
