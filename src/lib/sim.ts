/* ============================================================
 * Motor de simulación — Bombeo solar INVT GD100 + Tanque 200 KL
 * Estación remota ESP32 (ultrasónico + batería) ↔ LoRa ↔ RS485
 * ============================================================ */

export type Mode = "auto" | "manual";

export type LogLevel = "sys" | "info" | "ok" | "warn" | "err" | "tx" | "rx";

export interface LogLine {
  id: number;
  time: string;
  text: string;
  level: LogLevel;
}

export interface Telemetry {
  levelPct: number;
  volumeKL: number;
  flowKLMin: number;
  batteryV: number;
  distanceCm: number;
  vdc: number;
  sunPct: number;
  freqHz: number;
  vacV: number;
  currentA: number;
  powerKW: number;
  powerPct: number;
  rpm: number;
  pumpRunning: boolean;
  modbusOk: boolean;
  energyKWh: number;
  rssi: number;
  snr: number;
  txCount: number;
  rxCount: number;
  uptimeS: number;
}

export interface SimConfig {
  startLevel: number;
  stopLevel: number;
}

export interface SimEvent {
  text: string;
  level: LogLevel;
}

export interface SimState {
  t: number;
  level: number;
  vdc: number;
  freq: number;
  freqSet: number;
  running: boolean;
  mode: Mode;
  failLeft: number;
  modbusOk: boolean;
  cloudLeft: number;
  energy: number;
  battery: number;
  tx: number;
  rx: number;
  flow: number;
  sun: number;
  rssi: number;
  snr: number;
}

export const TANK_KL = 200;
export const FW_VERSION = "3.7.0";
export const BUILD_DATE = "29/01/2026 14:30";
export const DEVICE_IP = "192.168.4.100";

const TANK_H_CM = 320;
const SENSOR_CM = 25;
const NOM_KW = 132; // potencia nominal del motor a 50 Hz
const BASE_FLOW = 118; // KL/min a 50 Hz (ley de afinidad)
const DRAW_KL_MIN = 22; // consumo de la red

export function createSim(): SimState {
  return {
    t: 0,
    level: 36.6,
    vdc: 592,
    freq: 0,
    freqSet: 50,
    running: false,
    mode: "auto",
    failLeft: 0,
    modbusOk: true,
    cloudLeft: 0,
    energy: 812.6,
    battery: 13.2,
    tx: 1284,
    rx: 1281,
    flow: 0,
    sun: 0.92,
    rssi: -86,
    snr: 9.4,
  };
}

/* ---------- utilidades Modbus RTU (tramas hex) ---------- */

const hex = (n: number, len = 2) =>
  n.toString(16).toUpperCase().padStart(len, "0");
const randByte = () => hex(Math.floor(Math.random() * 256));

export const readFrame = () => "01 03 30 00 00 09 C5 D4";

export function rxFrame(): string {
  const body = Array.from({ length: 8 }, randByte).join(" ");
  return `01 03 12 13 88 ${body} ${randByte()} ${randByte()}`;
}

export const writeFreqFrame = (f: number) =>
  `01 06 20 01 ${hex(Math.round(f * 100), 4)} ${randByte()} ${randByte()}`;

export const pumpCmdFrame = (on: boolean) =>
  `01 06 20 00 00 ${on ? "01" : "00"} ${randByte()} ${randByte()}`;

/* ---------- paso de simulación (dt en segundos) ---------- */

export function stepSim(
  s: SimState,
  cfg: SimConfig,
  dtS: number
): { events: SimEvent[] } {
  const events: SimEvent[] = [];
  const dtMin = dtS / 60;
  s.t += dtS;

  /* --- recurso solar / bus DC --- */
  if (s.cloudLeft <= 0 && Math.random() < 0.014) {
    s.cloudLeft = 3 + Math.floor(Math.random() * 3);
    events.push({ text: "Nubosidad repentina — Vdc en caída", level: "warn" });
  }
  if (s.cloudLeft > 0) {
    s.cloudLeft--;
    s.sun = Math.max(0.26, s.sun - 0.24);
    if (s.cloudLeft === 0)
      events.push({ text: "Cielo despejado — recuperación del bus DC", level: "info" });
  } else {
    s.sun = Math.min(
      1,
      Math.max(0.58, 0.82 + 0.18 * Math.sin(s.t / 90) + (Math.random() - 0.5) * 0.03)
    );
  }
  const vdcTarget = 655 * Math.sqrt(s.sun);
  s.vdc += (vdcTarget - s.vdc) * 0.35;

  /* --- rampa de frecuencia del variador (2.5 Hz/s) --- */
  const fTarget = s.running ? s.freqSet : 0;
  const maxStep = 2.5 * dtS;
  s.freq += Math.max(-maxStep, Math.min(maxStep, fTarget - s.freq));
  if (s.freq < 0.05) s.freq = 0;

  /* --- hidráulica del tanque --- */
  s.flow = s.running
    ? BASE_FLOW * Math.pow(s.freq / 50, 1.8) * (0.96 + Math.random() * 0.08)
    : 0;
  s.level += (((s.flow - DRAW_KL_MIN) * dtMin) / TANK_KL) * 100;
  s.level = Math.min(100, Math.max(0, s.level));

  /* --- enlace RS485 / Modbus --- */
  if (s.modbusOk && Math.random() < 0.011) {
    s.failLeft = 1 + Math.floor(Math.random() * 2);
    s.modbusOk = false;
    events.push({
      text: "Timeout RS485 — sin respuesta del variador (reintentando)",
      level: "err",
    });
  }
  if (!s.modbusOk) {
    s.failLeft--;
    if (s.failLeft <= 0) {
      s.modbusOk = true;
      events.push({ text: "Enlace Modbus restablecido — ID 01 @ 9600 bps", level: "ok" });
    }
  }
  s.tx++;
  if (s.modbusOk) s.rx++;

  /* --- lógica automática (histéresis de nivel) --- */
  if (s.mode === "auto" && s.modbusOk) {
    if (!s.running && s.level <= cfg.startLevel && s.vdc > 380) {
      s.running = true;
      events.push({
        text: `AUTO ▸ bomba ARRANCADA — nivel ${s.level.toFixed(1)}% ≤ ${cfg.startLevel}% · Vdc ${s.vdc.toFixed(0)} V`,
        level: "ok",
      });
    } else if (s.running) {
      if (s.level >= cfg.stopLevel) {
        s.running = false;
        events.push({
          text: `AUTO ▸ bomba DETENIDA — tanque al ${s.level.toFixed(1)}% (≥ ${cfg.stopLevel}%)`,
          level: "ok",
        });
      } else if (s.vdc < 340) {
        s.running = false;
        events.push({
          text: `AUTO ▸ bomba DETENIDA — Vdc bajo (${s.vdc.toFixed(0)} V < 340 V)`,
          level: "warn",
        });
      }
    }
  }
  if (s.running && s.vdc < 320)
    events.push({ text: "Vdc bajo el umbral MPPT — par reducido", level: "warn" });

  /* --- derivados --- */
  const p = s.running ? NOM_KW * Math.pow(s.freq / 50, 3) * (0.97 + Math.random() * 0.03) : 0;
  s.energy += p * (dtS / 3600);
  s.battery = 12.35 + s.sun * 1.45 + (Math.random() - 0.5) * 0.06;
  s.rssi = Math.round(-84 - Math.random() * 9);
  s.snr = +(8 + Math.random() * 3).toFixed(1);

  return { events };
}

export function snapshot(s: SimState): Telemetry {
  const p = s.running ? NOM_KW * Math.pow(s.freq / 50, 3) : 0;
  const vac = s.running ? 380 * (s.freq / 50) : 0;
  const cur = s.running ? (p * 1000) / (Math.sqrt(3) * 380 * 0.88) : 0;
  return {
    levelPct: s.level,
    volumeKL: (s.level / 100) * TANK_KL,
    flowKLMin: s.flow,
    batteryV: s.battery,
    distanceCm: SENSOR_CM + TANK_H_CM * (1 - s.level / 100),
    vdc: s.vdc,
    sunPct: s.sun * 100,
    freqHz: s.freq,
    vacV: vac,
    currentA: cur,
    powerKW: p,
    powerPct: (p / NOM_KW) * 100,
    rpm: s.running ? (s.freq / 50) * 1455 : 0,
    pumpRunning: s.running,
    modbusOk: s.modbusOk,
    energyKWh: s.energy,
    rssi: s.rssi,
    snr: s.snr,
    txCount: s.tx,
    rxCount: s.rx,
    uptimeS: s.t,
  };
}

export const nowTime = () =>
  new Date().toLocaleTimeString("es-ES", { hour12: false });

export const fmt = (n: number, d = 1) => n.toFixed(d);

export const fmtUptime = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = Math.floor(s % 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(
    ss
  ).padStart(2, "0")}`;
};
