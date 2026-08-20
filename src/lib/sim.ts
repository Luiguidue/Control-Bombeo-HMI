/* ============================================================
 * Motor de simulación — Bombeo solar INVT GD100-011G-4-PV (11 kW)
 * Bomba sumergible 10 HP · 20 000 L/h @ 50 Hz
 * Nodo tanque ESP32 (HC-SR04) ⇄ LoRa ⇄ HMI local Waveshare
 * ESP32-S3-Touch-LCD-5 (maestro Modbus RS485) → INVT GD100
 * ============================================================ */

export type Mode = "auto" | "manual";
export type HmiMode = "remoto" | "local";

export type LogLevel = "sys" | "info" | "ok" | "warn" | "err" | "tx" | "rx";

export interface LogLine {
  id: number;
  time: string;
  text: string;
  level: LogLevel;
}

export interface Telemetry {
  levelPct: number; // nivel filtrado (mediana sensor)
  trueLevel: number;
  volumeKL: number;
  flowKLH: number;
  batteryV: number;
  distanceCm: number;
  vdc: number;
  sunPct: number;
  freqHz: number;
  vacV: number;
  currentA: number;
  powerKW: number;
  powerPct: number; // % sobre motor 7.5 kW
  driveLoadPct: number; // % sobre variador 11 kW
  rpm: number;
  pumpRunning: boolean;
  modbusOk: boolean;
  energyKWh: number;
  rssi: number;
  snr: number;
  txCount: number;
  rxCount: number;
  uptimeS: number;
  nodeOffline: boolean;
  hmiMode: HmiMode;
  sampling: boolean;
  sensorNextIn: number;
  sensorAgeS: number;
  outlierLast: boolean;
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
  level: number; // nivel real del tanque
  sensorLevel: number; // nivel medido (filtro de mediana)
  vdc: number;
  sun: number;
  freq: number;
  freqSet: number; // referencia estación remota
  freqSetLocal: number; // referencia HMI local
  running: boolean;
  mode: Mode;
  hmiMode: HmiMode;
  nodeOffline: boolean;
  failLeft: number;
  modbusOk: boolean;
  cloudLeft: number;
  energy: number;
  battery: number;
  tx: number;
  rx: number;
  flow: number; // KL/h
  rssi: number;
  snr: number;
  sensorCooldown: number;
  sensorAge: number;
  sampling: boolean;
  outlierLast: boolean;
}

/* ---------- constantes de planta ---------- */
export const TANK_KL = 200;
export const FW_VERSION = "3.7.0";
export const BUILD_DATE = "29/01/2026 14:30";
export const DEVICE_IP = "192.168.4.100";

export const DRIVE_KW = 11; // INVT GD100-011G-4-PV
export const DRIVE_A = 25; // corriente nominal del variador
export const MOTOR_KW = 7.5; // bomba sumergible 10 HP
export const MOTOR_RPM = 1455;
export const FLOW_50_KLH = 20; // 20 000 L/h @ 50 Hz
export const DRAW_KLH = 7.5; // consumo de la red

export const SENSOR_INTERVAL_S = 8; // intervalo de muestreo (lecturas erráticas)
export const SENSOR_SAMPLES = 5; // mediana de 5 disparos
export const HYDRA_SCALE = 360; // compresión temporal hidráulica (1 s real = 6 min campo)

const TANK_H_CM = 320;
const SENSOR_CM = 25;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.15;

export function createSim(): SimState {
  return {
    t: 0,
    level: 36.6,
    sensorLevel: 36.6,
    vdc: 592,
    sun: 0.92,
    freq: 0,
    freqSet: 50,
    freqSetLocal: 50,
    running: false,
    mode: "auto",
    hmiMode: "remoto",
    nodeOffline: false,
    failLeft: 0,
    modbusOk: true,
    cloudLeft: 0,
    energy: 3.2,
    battery: 13.2,
    tx: 1284,
    rx: 1281,
    flow: 0,
    rssi: -86,
    snr: 9.4,
    sensorCooldown: 2,
    sensorAge: 0,
    sampling: false,
    outlierLast: false,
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

/* ---------- paso de simulación (dt en segundos reales) ---------- */

export function stepSim(
  s: SimState,
  cfg: SimConfig,
  dtS: number
): { events: SimEvent[] } {
  const events: SimEvent[] = [];
  const dtFieldH = (dtS * HYDRA_SCALE) / 3600; // horas de campo transcurridas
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
    s.sun = clamp(0.82 + 0.18 * Math.sin(s.t / 90) + (Math.random() - 0.5) * 0.03, 0.58, 1);
  }
  s.vdc += (655 * Math.sqrt(s.sun) - s.vdc) * 0.35;

  /* --- rampa de frecuencia del variador (2.5 Hz/s) --- */
  const ref = s.hmiMode === "local" ? s.freqSetLocal : s.freqSet;
  const fTarget = s.running ? ref : 0;
  const maxStep = 2.5 * dtS;
  s.freq += clamp(fTarget - s.freq, -maxStep, maxStep);
  if (s.freq < 0.05) s.freq = 0;

  /* --- hidráulica: caudal real 20 000 L/h @ 50 Hz (ley de afinidad) --- */
  s.flow = s.running
    ? FLOW_50_KLH * (s.freq / 50) * (0.97 + Math.random() * 0.06)
    : 0;
  s.level = clamp(s.level + (((s.flow - DRAW_KLH) * dtFieldH) / TANK_KL) * 100, 0, 100);

  /* --- sensor ultrasónico: mediana de 5 disparos cada 8 s --- */
  if (!s.nodeOffline) {
    s.sensorAge += dtS;
    s.sensorCooldown -= dtS;
    if (s.sensorCooldown <= 0) {
      const samples = Array.from(
        { length: SENSOR_SAMPLES },
        () => s.level + gauss() * 0.65
      );
      let outlier = false;
      if (Math.random() < 0.18) {
        samples[Math.floor(Math.random() * SENSOR_SAMPLES)] +=
          (Math.random() < 0.5 ? -1 : 1) * (10 + Math.random() * 8);
        outlier = true;
      }
      samples.sort((a, b) => a - b);
      const median = clamp(samples[2], 0, 100);
      s.sensorLevel = median;
      s.outlierLast = outlier;
      s.sensorCooldown = SENSOR_INTERVAL_S;
      s.sensorAge = 0;
      if (outlier)
        events.push({
          text: `Sensor: lectura errática descartada — filtro de mediana (${SENSOR_SAMPLES} disparos)`,
          level: "warn",
        });
      else if (Math.random() < 0.22)
        events.push({
          text: `Medición ultrasónica: ${median.toFixed(1)}% · distancia ${(
            SENSOR_CM + TANK_H_CM * (1 - median / 100)
          ).toFixed(0)} cm (mediana de ${SENSOR_SAMPLES})`,
          level: "info",
        });
    }
    s.sampling = s.sensorCooldown > SENSOR_INTERVAL_S - 1.6;
    s.battery = 12.35 + s.sun * 1.45 + (Math.random() - 0.5) * 0.06;
    s.rssi = Math.round(-84 - Math.random() * 9);
    s.snr = +(8 + Math.random() * 3).toFixed(1);
  } else {
    s.sampling = false;
    s.sensorAge += dtS; // dato cada vez más viejo
  }

  /* --- enlace Modbus RS485 (HMI ⇄ INVT, cableado) --- */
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

  /* --- lógica automática (solo con sensor fresco, mando remoto y Modbus OK) --- */
  if (s.mode === "auto" && s.hmiMode === "remoto" && !s.nodeOffline && s.modbusOk) {
    if (!s.running && s.sensorLevel <= cfg.startLevel && s.vdc > 380) {
      s.running = true;
      events.push({
        text: `AUTO ▸ bomba ARRANCADA — nivel ${s.sensorLevel.toFixed(1)}% ≤ ${cfg.startLevel}% · Vdc ${s.vdc.toFixed(0)} V`,
        level: "ok",
      });
    } else if (s.running) {
      if (s.sensorLevel >= cfg.stopLevel) {
        s.running = false;
        events.push({
          text: `AUTO ▸ bomba DETENIDA — tanque al ${s.sensorLevel.toFixed(1)}% (≥ ${cfg.stopLevel}%)`,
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

  /* --- energía (integrada en tiempo de campo) --- */
  const p = s.running ? MOTOR_KW * Math.pow(s.freq / 50, 3) : 0;
  s.energy += p * dtFieldH;

  return { events };
}

export function snapshot(s: SimState): Telemetry {
  const vac = s.running ? 380 * (s.freq / 50) : 0;
  const p = s.running ? MOTOR_KW * Math.pow(s.freq / 50, 3) : 0;
  const cur = vac > 10 ? (p * 1000) / (Math.sqrt(3) * vac * 0.85 * 0.87) : 0;
  return {
    levelPct: s.sensorLevel,
    trueLevel: s.level,
    volumeKL: (s.sensorLevel / 100) * TANK_KL,
    flowKLH: s.flow,
    batteryV: s.battery,
    distanceCm: SENSOR_CM + TANK_H_CM * (1 - s.sensorLevel / 100),
    vdc: s.vdc,
    sunPct: s.sun * 100,
    freqHz: s.freq,
    vacV: vac,
    currentA: cur,
    powerKW: p,
    powerPct: (p / MOTOR_KW) * 100,
    driveLoadPct: (p / DRIVE_KW) * 100,
    rpm: s.running ? (s.freq / 50) * MOTOR_RPM : 0,
    pumpRunning: s.running,
    modbusOk: s.modbusOk,
    energyKWh: s.energy,
    rssi: s.rssi,
    snr: s.snr,
    txCount: s.tx,
    rxCount: s.rx,
    uptimeS: s.t,
    nodeOffline: s.nodeOffline,
    hmiMode: s.hmiMode,
    sampling: s.sampling,
    sensorNextIn: Math.max(0, s.sensorCooldown),
    sensorAgeS: s.sensorAge,
    outlierLast: s.outlierLast,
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
