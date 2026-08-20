import { useCallback, useEffect, useRef, useState } from "react";
import {
  BUILD_DATE, DEVICE_IP, DRIVE_A, FW_VERSION, MOTOR_KW, SENSOR_INTERVAL_S, SENSOR_SAMPLES, TANK_KL,
  createSim, fmt, fmtUptime, nowTime, pumpCmdFrame, readFrame, rxFrame,
  snapshot, stepSim, writeFreqFrame,
  type HmiMode, type LogLine, type LogLevel, type Mode, type SimConfig, type SimState, type Telemetry,
} from "./lib/sim";
import Panel, { Led } from "./components/Panel";
import TankVisual from "./components/TankVisual";
import SignalChain from "./components/SignalChain";
import TerminalPanel from "./components/TerminalPanel";
import ControlPanel from "./components/ControlPanel";
import LocalHMI from "./components/LocalHMI";
import LoRaPanel from "./components/LoRaPanel";
import { ReadoutCard, Sparkline } from "./components/Readouts";
import FirmwareView from "./firmware/FirmwareView";
import {
  IconAlert, IconBattery, IconBolt, IconChip, IconClock, IconDrop, IconGauge,
  IconPanel, IconPump, IconRadio, IconRuler, IconSignal, IconSun, IconWaves,
} from "./components/Icons";

const TICK_S = 2;
const LS = { mode: "invt.mode", freq: "invt.freq", cfg: "invt.cfg", hmi: "invt.hmi" };

const load = <T,>(key: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(key);
    return v !== null ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
};

export default function App() {
  /* ---------- estado inicial (persistido) ---------- */
  const [mode, setMode] = useState<Mode>(() => (load<Mode>(LS.mode, "auto") === "manual" ? "manual" : "auto"));
  const [cfg, setCfg] = useState<SimConfig>(() => {
    const c = load(LS.cfg, { startLevel: 32, stopLevel: 92 });
    return { startLevel: Math.min(70, Math.max(15, c.startLevel)), stopLevel: Math.min(99, Math.max(50, c.stopLevel)) };
  });
  const [freqSet, setFreqSet] = useState<number>(() => Math.min(50, Math.max(10, load(LS.freq, 50))));
  const [hmiMode, setHmiModeState] = useState<HmiMode>(() => (load<HmiMode>(LS.hmi, "remoto") === "local" ? "local" : "remoto"));
  const [nodeOffline, setNodeOffline] = useState(false);
  const [debug, setDebug] = useState(true);
  const [view, setView] = useState<"ops" | "fw">("ops");

  /* ---------- motor de simulación ---------- */
  const simRef = useRef<SimState | null>(null);
  if (!simRef.current) {
    const s = createSim();
    s.mode = mode;
    s.freqSet = freqSet;
    s.hmiMode = hmiMode;
    simRef.current = s;
  }
  const idRef = useRef(1);
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;
  const debugRef = useRef(debug);
  debugRef.current = debug;

  const [tele, setTele] = useState<Telemetry>(() => snapshot(simRef.current!));
  const [logs, setLogs] = useState<LogLine[]>([]);
  const [histLevel, setHistLevel] = useState<number[]>(() => [29.5]);
  const [histVdc, setHistVdc] = useState<number[]>(() => [592]);
  const [histRssi, setHistRssi] = useState<number[]>(() => [-86]);
  const [lastPoll, setLastPoll] = useState(Date.now());
  const [clock, setClock] = useState(() => new Date());

  const pushLogs = useCallback((items: { text: string; level: LogLevel }[]) => {
    setLogs((prev) =>
      [...prev, ...items.map((l) => ({ ...l, id: idRef.current++, time: nowTime() }))].slice(-90)
    );
  }, []);

  /* ---------- ciclo de polling (2 s) ---------- */
  const tick = useCallback(() => {
    const s = simRef.current!;
    const { events } = stepSim(s, cfgRef.current, TICK_S);
    const lines: { text: string; level: LogLevel }[] = [...events];
    if (debugRef.current) {
      lines.push({ text: `TX ${readFrame()}`, level: "tx" });
      if (s.modbusOk) {
        lines.push({ text: `RX ${rxFrame()}`, level: "rx" });
        if (Math.random() < 0.35)
          lines.push({
            text: `Frec ${s.freq.toFixed(2)} Hz · Vdc ${s.vdc.toFixed(1)} V · Bomba ${s.running ? "MARCHA" : "PARO"} · ${s.flow.toFixed(1)} KL/h`,
            level: "info",
          });
      } else {
        lines.push({ text: "Sin respuesta del esclavo 01 — timeout 800 ms", level: "err" });
      }
    }
    pushLogs(lines);
    setTele(snapshot(s));
    setHistLevel((h) => [...h, s.sensorLevel].slice(-90));
    setHistVdc((h) => [...h, s.vdc].slice(-90));
    setHistRssi((h) => [...h, s.rssi].slice(-60));
    setLastPoll(Date.now());
  }, [pushLogs]);

  useEffect(() => {
    const id = setInterval(tick, TICK_S * 1000);
    return () => clearInterval(id);
  }, [tick]);

  useEffect(() => {
    const id = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  /* ---------- secuencia de arranque ---------- */
  useEffect(() => {
    pushLogs([
      { text: `Sistema iniciado — FW v${FW_VERSION} · build ${BUILD_DATE}`, level: "sys" },
      { text: `WiFi AP activo: INVT-TANQUE · ${DEVICE_IP}`, level: "sys" },
      { text: "Variador INVT GD100-011G-4-PV (11 kW / 25 A) — bomba sumergible 10 HP · caudal máx 25 000 L/h", level: "info" },
      { text: `Filtro ultrasónico: mediana de ${SENSOR_SAMPLES} disparos cada ${SENSOR_INTERVAL_S} s (anti lecturas erráticas)`, level: "info" },
      { text: "HMI local Waveshare ESP32-S3-Touch-LCD-5 enlazado — maestro Modbus RS485, mando de respaldo", level: "info" },
      { text: "Estación remota (nodo tanque) enlazada por LoRa 915 MHz — RSSI −86 dBm · SNR 9.4 dB", level: "ok" },
      { text: "Modbus RTU conectado — esclavo ID 01 @ 9600 bps, 8N1", level: "ok" },
      { text: `Lógica AUTO: arranque ≤ ${cfgRef.current.startLevel}% · parada ≥ ${cfgRef.current.stopLevel}% · Vdc mín 380 V`, level: "info" },
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- comandos estación remota ---------- */
  const locked = hmiMode === "local" || nodeOffline;

  const rejectLog = () =>
    pushLogs([
      {
        text: nodeOffline
          ? "Comando rechazado — nodo tanque sin comunicación (sin sensor de nivel)"
          : "Comando rechazado — el HMI local tiene el mando (MODO LOCAL)",
        level: "err",
      },
    ]);

  const applyMode = (m: Mode) => {
    if (locked) return rejectLog();
    const s = simRef.current!;
    s.mode = m;
    setMode(m);
    localStorage.setItem(LS.mode, JSON.stringify(m));
    pushLogs([
      {
        text: m === "auto"
          ? "Modo AUTOMÁTICO activado — la lógica de nivel retoma el control"
          : "Modo MANUAL activado — lógica automática en espera",
        level: m === "auto" ? "ok" : "warn",
      },
    ]);
  };

  const applyFreq = (f: number) => {
    if (locked) return rejectLog();
    const s = simRef.current!;
    const v = Math.min(50, Math.max(10, Math.round(f * 10) / 10));
    s.freqSet = v;
    setFreqSet(v);
    localStorage.setItem(LS.freq, JSON.stringify(v));
    pushLogs([
      { text: `TX ${writeFreqFrame(v)}`, level: "tx" },
      { text: `Frecuencia de referencia fijada en ${v.toFixed(1)} Hz (vía HMI → RS485)`, level: "ok" },
    ]);
    setTele(snapshot(s));
  };

  const startPump = () => {
    if (locked) return rejectLog();
    const s = simRef.current!;
    if (!s.modbusOk) return pushLogs([{ text: "Comando rechazado — enlace Modbus caído", level: "err" }]);
    s.running = true;
    setTele(snapshot(s));
    pushLogs([
      { text: `TX ${pumpCmdFrame(true)}`, level: "tx" },
      { text: "Comando remoto: bomba ARRANCADA", level: "ok" },
    ]);
  };

  const stopPump = () => {
    if (locked) return rejectLog();
    const s = simRef.current!;
    if (!s.modbusOk) return pushLogs([{ text: "Comando rechazado — enlace Modbus caído", level: "err" }]);
    s.running = false;
    setTele(snapshot(s));
    pushLogs([
      { text: `TX ${pumpCmdFrame(false)}`, level: "tx" },
      { text: "Comando remoto: bomba DETENIDA", level: "warn" },
    ]);
  };

  const applyCfg = (c: SimConfig) => {
    const startLevel = Math.min(70, Math.max(15, c.startLevel));
    const stopLevel = Math.min(99, Math.max(50, c.stopLevel));
    const next =
      startLevel > stopLevel - 10
        ? c.startLevel !== cfg.startLevel
          ? { startLevel: stopLevel - 10, stopLevel }
          : { startLevel, stopLevel: startLevel + 10 }
        : { startLevel, stopLevel };
    setCfg(next);
    localStorage.setItem(LS.cfg, JSON.stringify(next));
    pushLogs([
      { text: `Histéresis actualizada — arranque ≤ ${next.startLevel}% · parada ≥ ${next.stopLevel}%`, level: "info" },
    ]);
  };

  /* ---------- comandos HMI local (tablero junto al variador) ---------- */
  const applyHmiMode = (m: HmiMode) => {
    const s = simRef.current!;
    s.hmiMode = m;
    setHmiModeState(m);
    localStorage.setItem(LS.hmi, JSON.stringify(m));
    if (m === "local") {
      s.freqSetLocal = Math.round(s.freqSet);
      pushLogs([
        { text: "HMI LOCAL ▸ operador en sitio toma el mando (pantalla táctil junto al variador)", level: "warn" },
        { text: "Estación remota pasa a solo lectura — AUTO suspendido", level: "info" },
      ]);
    } else {
      pushLogs([
        { text: "HMI ▸ mando devuelto a la estación remota", level: "ok" },
        ...(nodeOffline
          ? [{ text: "Nodo tanque aún sin enlace — AUTO suspendido hasta recuperar el sensor", level: "warn" as LogLevel }]
          : []),
      ]);
    }
    setTele(snapshot(s));
  };

  const localFreq = (f: number) => {
    const s = simRef.current!;
    const v = Math.min(50, Math.max(10, Math.round(f)));
    s.freqSetLocal = v;
    pushLogs([
      { text: `TX ${writeFreqFrame(v)}`, level: "tx" },
      { text: `HMI LOCAL ▸ referencia ${v.toFixed(0)} Hz (escritura directa RS485, reg. 0x2001)`, level: "ok" },
    ]);
    setTele(snapshot(s));
  };

  const localStart = () => {
    const s = simRef.current!;
    if (!s.modbusOk) return pushLogs([{ text: "HMI ▸ sin respuesta del variador — comando retenido", level: "err" }]);
    s.running = true;
    setTele(snapshot(s));
    pushLogs([
      { text: `TX ${pumpCmdFrame(true)}`, level: "tx" },
      { text: "HMI LOCAL ▸ toque MARCHA — bomba arrancada (mando local)", level: "ok" },
    ]);
  };

  const localStop = () => {
    const s = simRef.current!;
    if (!s.modbusOk) return pushLogs([{ text: "HMI ▸ sin respuesta del variador — comando retenido", level: "err" }]);
    s.running = false;
    setTele(snapshot(s));
    pushLogs([
      { text: `TX ${pumpCmdFrame(false)}`, level: "tx" },
      { text: "HMI LOCAL ▸ toque PARO — bomba detenida (mando local)", level: "warn" },
    ]);
  };

  /* ---------- prueba de campo: caída del nodo tanque ---------- */
  const toggleNode = () => {
    const s = simRef.current!;
    const goingOffline = !s.nodeOffline;
    s.nodeOffline = goingOffline;
    setNodeOffline(goingOffline);
    if (goingOffline) {
      const lines: { text: string; level: LogLevel }[] = [
        { text: "✗ NODO TANQUE SIN COMUNICACIÓN — telemetría de nivel congelada", level: "err" },
        { text: "Lógica AUTO suspendida — no hay sensor de nivel confiable", level: "warn" },
      ];
      if (s.running && s.hmiMode === "remoto") {
        s.running = false;
        lines.push({ text: "SEGURIDAD ▸ bomba detenida — protección de marcha en seco", level: "warn" });
      }
      lines.push({ text: "Respaldo disponible: HMI local junto al variador (MODO LOCAL)", level: "info" });
      pushLogs(lines);
    } else {
      s.sensorCooldown = 0.5;
      pushLogs([
        { text: "✓ Nodo tanque reenlazado por LoRa — RSSI recuperado", level: "ok" },
        { text: "Re-muestreo ultrasónico programado — AUTO rearmado", level: "info" },
      ]);
    }
    setTele(snapshot(s));
  };

  /* ---------- derivados de presentación ---------- */
  const levelColor = nodeOffline ? "#ffb63d" : tele.levelPct < 30 ? "#ff6b6b" : tele.levelPct >= 95 ? "#ffb63d" : "#3fd8cf";
  const levelGrad =
    tele.levelPct < 30 && !nodeOffline
      ? "linear-gradient(90deg,#ff6b6b,#ff9e64)"
      : tele.levelPct >= 95 || nodeOffline
        ? "linear-gradient(90deg,#f7971e,#ffd200)"
        : "linear-gradient(90deg,#1a8fbf,#46e5d9)";

  const tankState = nodeOffline
    ? { label: "NODO CAÍDO", color: "#ff6b6b" }
    : tele.pumpRunning
      ? { label: "LLENANDO", color: "#45e08c" }
      : tele.levelPct >= cfg.stopLevel
        ? { label: "PLENO", color: "#ffb63d" }
        : { label: "CONSUMO RED", color: "#8fa9c9" };

  const alerts: { color: string; text: string }[] = [];
  if (nodeOffline)
    alerts.push({
      color: "#ff6b6b",
      text: `NODO TANQUE SIN COMUNICACIÓN — nivel congelado hace ${Math.round(tele.sensorAgeS)} s · opere desde el HMI local (MODO LOCAL)`,
    });
  if (hmiMode === "local")
    alerts.push({
      color: "#ffb63d",
      text: "Control LOCAL activo en el tablero junto al variador — estación remota en solo lectura",
    });
  if (!tele.modbusOk)
    alerts.push({ color: "#ff6b6b", text: "Enlace Modbus caído — reintentando conexión con el variador (ID 01 @ 9600 bps)" });
  if (!nodeOffline) {
    if (tele.levelPct < 20) alerts.push({ color: "#ff6b6b", text: `NIVEL CRÍTICO — reserva al ${fmt(tele.levelPct)}% (< 20%)` });
    else if (tele.levelPct >= 95) alerts.push({ color: "#ffb63d", text: `Nivel alto — ${fmt(tele.levelPct)}%, próximo a rebose` });
  }
  if (tele.vdc < 360) alerts.push({ color: "#ffb63d", text: `Irradiación baja — bus DC en ${fmt(tele.vdc, 0)} V` });

  const secsAgo = Math.max(0, Math.round((clock.getTime() - lastPoll) / 1000));
  const freqLocalRef = simRef.current!.freqSetLocal;

  /* ================================================================ */
  return (
    <div className="min-h-screen pb-10 font-body">
      {/* ================= CABECERA ================= */}
      <header className="border-b border-line/70 bg-ink-950/60 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-x-8 gap-y-4 px-4 py-5 sm:px-6">
          <div className="min-w-0">
            <div className="mb-1 flex items-center gap-2 font-mono text-[9.5px] font-medium tracking-[0.3em] text-aqua uppercase">
              <IconRadio size={12} />
              SCADA solar · ESP32 + LoRa 915 MHz + RS485
            </div>
            <h1 className="font-display text-[26px] leading-tight font-bold tracking-wide text-fog sm:text-[32px]">
              CONTROL INVT <span className="text-aqua">GD100</span>
              <span className="mx-2 text-line">/</span>
              <span className="text-mist">TANQUE {TANK_KL} KL</span>
            </h1>
            <p className="mt-0.5 font-mono text-[10px] text-dim">
              GD100-011G-4-PV · 11 kW · Bomba 10 HP · 25 000 L/h máx · FW v{FW_VERSION} · {DEVICE_IP}
            </p>
          </div>

          <div className="ml-auto flex items-center gap-6">
            <div className="hidden text-right md:block">
              <div className="font-mono text-2xl font-semibold tracking-wider text-fog tabular-nums">
                {clock.toLocaleTimeString("es-ES", { hour12: false })}
              </div>
              <div className="font-mono text-[10px] text-dim capitalize">
                {clock.toLocaleDateString("es-ES", { weekday: "long", day: "2-digit", month: "short", year: "numeric" })}
              </div>
            </div>
            <div className="space-y-1.5 border-l border-line pl-5 font-mono text-[9.5px] tracking-wider text-mist uppercase">
              <div className="flex items-center justify-end gap-2">
                LoRa nodo <Led color={nodeOffline ? "#ff6b6b" : "#45e08c"} pulse={!nodeOffline} />
              </div>
              <div className="flex items-center justify-end gap-2">
                Modbus <Led color={tele.modbusOk ? "#45e08c" : "#ff6b6b"} pulse={!tele.modbusOk} />
              </div>
              <div className="flex items-center justify-end gap-2">
                HMI <Led color={hmiMode === "local" ? "#ffb63d" : "#3fd8cf"} pulse />
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* ================= NAVEGACIÓN ================= */}
      <nav className="sticky top-0 z-40 border-b border-line/60 bg-ink-950/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1280px] items-center gap-2 px-4 py-3 sm:px-6">
          {(
            [
              { id: "ops", label: "Operación", icon: <IconGauge size={13} /> },
              { id: "fw", label: "Código firmware", icon: <IconChip size={13} /> },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setView(t.id)}
              className={`flex items-center gap-2 rounded-md border px-4 py-2 font-display text-[11px] font-semibold tracking-[0.18em] uppercase transition-all duration-200 active:scale-[0.96] ${
                view === t.id
                  ? "border-aqua/60 bg-aqua/12 text-aqua shadow-[0_0_16px_rgba(63,216,207,0.15)]"
                  : "border-line bg-ink-900/60 text-dim hover:border-linebright hover:text-mist"
              }`}
            >
              {t.icon} {t.label}
            </button>
          ))}
          <span className="ml-auto hidden font-mono text-[9px] tracking-wider text-dim uppercase sm:block">
            {view === "fw" ? "2 controladores · entrega lista para flashear" : "SCADA en tiempo real"}
          </span>
        </div>
      </nav>

      <main className="mx-auto max-w-[1280px] px-4 sm:px-6">
        {view === "fw" ? (
          <div className="py-6">
            <FirmwareView />
          </div>
        ) : (
          <>
        {/* ================= ALERTAS ================= */}
        {alerts.length > 0 && (
          <div className="mt-4 space-y-2">
            {alerts.map((a, i) => (
              <div
                key={a.text}
                className="alert-in flex items-center gap-3 rounded-md border border-line border-l-4 bg-ink-800/80 px-4 py-2.5"
                style={{ borderLeftColor: a.color, animationDelay: `${i * 0.06}s` }}
              >
                <span style={{ color: a.color }}>
                  <IconAlert size={16} />
                </span>
                <span className="font-mono text-[11px] font-medium tracking-wide" style={{ color: a.color }}>
                  {a.text}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* ================= GRILLA PRINCIPAL ================= */}
        <div className="mt-5 grid grid-cols-12 gap-4">
          {/* ---------- TANQUE ---------- */}
          <Panel
            title="Tanque de almacenamiento"
            icon={<IconDrop size={13} />}
            accent="#3fd8cf"
            delay={0.05}
            className="col-span-12 lg:col-span-4 lg:row-span-2"
            right={
              <span
                className="rounded border px-2 py-0.5 font-mono text-[9px] font-semibold tracking-[0.14em]"
                style={{ color: tankState.color, borderColor: `${tankState.color}55`, background: `${tankState.color}12` }}
              >
                <span className={`mr-1.5 inline-block h-1.5 w-1.5 rounded-full ${tele.pumpRunning || nodeOffline ? "led-fast" : ""}`} style={{ background: tankState.color }} />
                {tankState.label}
              </span>
            }
          >
            <div className="flex items-end justify-between gap-3">
              <div>
                <div className="font-mono text-[9px] tracking-[0.2em] text-dim uppercase">Nivel tanque</div>
                <div className="font-display text-[56px] leading-none font-bold tabular-nums" style={{ color: levelColor }}>
                  {fmt(tele.levelPct)}
                  <span className="ml-1 text-xl font-semibold text-mist">%</span>
                </div>
                <div className="mt-1.5 font-mono text-[11px] text-mist">
                  <b className="text-fog">{fmt(tele.volumeKL)} KL</b> · ×1000 litros
                  {nodeOffline && <span className="ml-2 text-[9px] font-semibold text-alarm">CONGELADO</span>}
                </div>
              </div>
              <div className="mb-1 text-right font-mono text-[9.5px] leading-relaxed text-dim">
                <div>cap. {TANK_KL} KL</div>
                <div>TK-01 · 10 HP</div>
              </div>
            </div>

            <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-ink-700">
              <div
                className="h-full rounded-full transition-all duration-700 ease-out"
                style={{ width: `${tele.levelPct}%`, background: levelGrad, boxShadow: `0 0 8px ${levelColor}` }}
              />
            </div>

            <div className="relative mt-1 flex justify-center">
              <TankVisual
                level={tele.levelPct}
                running={tele.pumpRunning}
                distanceCm={tele.distanceCm}
                sampling={tele.sampling}
              />
              {nodeOffline && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="blink rounded border border-alarm/60 bg-ink-950/85 px-3 py-1.5 font-mono text-[10px] font-bold tracking-[0.18em] text-alarm">
                    DATOS OBSOLETOS · {Math.round(tele.sensorAgeS)}s
                  </span>
                </div>
              )}
            </div>
            <p className="mt-1 text-center font-mono text-[8.5px] text-dim">
              Ultrasonido · mediana de {SENSOR_SAMPLES} disparos / {SENSOR_INTERVAL_S} s
              {nodeOffline ? (
                <span className="ml-1 font-semibold text-alarm">· SIN NODO</span>
              ) : tele.sampling ? (
                <span className="blink ml-1 font-semibold text-aqua">· MIDIENDO…</span>
              ) : (
                <span className="ml-1 text-mist">· próxima en {Math.ceil(tele.sensorNextIn)}s</span>
              )}
            </p>

            <div className="mt-2 grid grid-cols-3 gap-2">
              <div className="rounded-md border border-line bg-ink-950/55 p-2.5 transition-colors hover:border-aqua/50">
                <div className="flex items-center gap-1 font-mono text-[8.5px] tracking-[0.14em] text-dim uppercase">
                  <IconWaves size={11} /> Caudal
                </div>
                <div className="mt-1 font-mono text-[15px] font-semibold text-aqua tabular-nums">
                  {fmt(tele.flowKLH)}
                  <span className="ml-1 text-[9px] font-normal text-mist">KL/h</span>
                </div>
                <div className="font-mono text-[8px] text-dim">×1000 L/h · máx 25 @ 50 Hz</div>
              </div>
              <div className="rounded-md border border-line bg-ink-950/55 p-2.5 transition-colors hover:border-aqua/50">
                <div className="flex items-center gap-1 font-mono text-[8.5px] tracking-[0.14em] text-dim uppercase">
                  <IconRuler size={11} /> Distancia
                </div>
                <div className="mt-1 font-mono text-[15px] font-semibold text-aqua tabular-nums">
                  {fmt(tele.distanceCm, 0)}
                  <span className="ml-1 text-[9px] font-normal text-mist">cm</span>
                </div>
                <div className="font-mono text-[8px] text-dim">sensor ultrasónico</div>
              </div>
              <div className="rounded-md border border-line bg-ink-950/55 p-2.5 transition-colors hover:border-solar/50">
                <div className="flex items-center gap-1 font-mono text-[8.5px] tracking-[0.14em] text-dim uppercase">
                  <IconBattery size={11} /> Batería
                </div>
                <div className="mt-1 font-mono text-[15px] font-semibold text-solar tabular-nums">
                  {fmt(tele.batteryV)}
                  <span className="ml-1 text-[9px] font-normal text-mist">V</span>
                </div>
                <div className="font-mono text-[8px] text-dim">nodo tanque</div>
              </div>
            </div>
          </Panel>

          {/* ---------- CADENA DE COMUNICACIÓN ---------- */}
          <Panel
            title="Cadena de comunicación"
            icon={<IconChip size={13} />}
            accent="#ffb63d"
            delay={0.12}
            className="col-span-12 lg:col-span-8"
            bodyClassName="p-2 sm:p-3"
            right={
              <span className="flex items-center gap-1.5 font-mono text-[9px] text-mist">
                <Led color={tele.modbusOk && !nodeOffline ? "#45e08c" : "#ff6b6b"} pulse={!tele.modbusOk || nodeOffline} />
                {nodeOffline ? "NODO CAÍDO" : tele.modbusOk ? "EN LÍNEA" : "FALLO ENLACE"}
              </span>
            }
          >
            <SignalChain
              modbusOk={tele.modbusOk}
              running={tele.pumpRunning}
              freqHz={tele.freqHz}
              vdc={tele.vdc}
              rssi={tele.rssi}
              snr={tele.snr}
              nodeOffline={nodeOffline}
              hmiLocal={hmiMode === "local"}
            />
          </Panel>

          {/* ---------- TELEMETRÍA DEL VARIADOR ---------- */}
          <Panel
            title="Variador INVT GD100-011G-4-PV — telemetría Modbus"
            icon={<IconSignal size={13} />}
            accent="#45e08c"
            delay={0.18}
            className="col-span-12 lg:col-span-8"
            right={
              <span className="flex items-center gap-1.5 font-mono text-[9px]" style={{ color: tele.pumpRunning ? "#45e08c" : "#8fa9c9" }}>
                <IconPump size={12} className={tele.pumpRunning ? "animate-spin" : ""} style={{ animationDuration: "2.4s" }} />
                {tele.pumpRunning ? "EN MARCHA" : "PARADO"}
              </span>
            }
          >
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <ReadoutCard label="Frecuencia" value={fmt(tele.freqHz)} unit="Hz" color="#3fd8cf" icon={<IconGauge size={13} />} bar={(tele.freqHz / 50) * 100} sub="rampa 2.5 Hz/s" />
              <ReadoutCard label="Voltaje AC" value={fmt(tele.vacV, 0)} unit="V" color="#dce9f8" icon={<IconBolt size={13} />} bar={(tele.vacV / 380) * 100} sub="control V/f lineal" />
              <ReadoutCard label="Corriente" value={fmt(tele.currentA)} unit="A" color="#ff9e64" icon={<IconSignal size={13} />} bar={(tele.currentA / DRIVE_A) * 100} sub={`nominal variador ${DRIVE_A} A`} />
              <ReadoutCard label="Potencia" value={fmt(tele.powerKW)} unit="kW" color="#45e08c" icon={<IconBolt size={13} />} bar={tele.powerPct} sub={`motor 10 HP · ${MOTOR_KW} kW`} />
              <ReadoutCard label="Vdc bus" value={fmt(tele.vdc, 0)} unit="V" color="#ffb63d" icon={<IconSun size={13} />} bar={(tele.vdc / 700) * 100} sub={`irradiancia ${fmt(tele.sunPct, 0)}%`} />
              <ReadoutCard label="RPM motor" value={fmt(tele.rpm, 0)} unit="rpm" color="#3fd8cf" icon={<IconPump size={13} />} bar={(tele.rpm / 1500) * 100} sub="4 polos · desl. 3%" />
              <ReadoutCard label="Carga variador" value={fmt(tele.driveLoadPct, 0)} unit="%" color="#ffb63d" icon={<IconPanel size={13} />} bar={tele.driveLoadPct} sub="sobre 11 kW GD100" />
              <ReadoutCard label="Energía hoy" value={fmt(tele.energyKWh)} unit="kWh" color="#45e08c" icon={<IconClock size={13} />} sub="integrada MPPT" />
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <Sparkline data={histLevel} color="#3fd8cf" label="Nivel tanque (sensor filtrado) · tendencia" display={fmt(tele.levelPct)} unitLabel="%" fixedMin={0} fixedMax={100} />
              <Sparkline data={histVdc} color="#ffb63d" label="Bus DC solar · tendencia" display={fmt(tele.vdc, 0)} unitLabel="V" />
            </div>
          </Panel>

          {/* ---------- ESTACIÓN REMOTA: CONTROL ---------- */}
          <div className="col-span-12 lg:col-span-4">
            <ControlPanel
              mode={mode}
              onMode={applyMode}
              running={tele.pumpRunning}
              modbusOk={tele.modbusOk}
              freqSet={freqSet}
              onFreq={applyFreq}
              onStart={startPump}
              onStop={stopPump}
              cfg={cfg}
              onCfg={applyCfg}
              onRefresh={tick}
              hmiMode={hmiMode}
              nodeOffline={nodeOffline}
              onToggleNode={toggleNode}
            />
          </div>

          {/* ---------- TABLERO LOCAL HMI ---------- */}
          <div className="col-span-12 lg:col-span-8">
            <LocalHMI
              hmiMode={hmiMode}
              onHmiMode={applyHmiMode}
              running={tele.pumpRunning}
              freqLocal={freqLocalRef}
              onLocalFreq={localFreq}
              onLocalStart={localStart}
              onLocalStop={localStop}
              nodeOffline={nodeOffline}
              modbusOk={tele.modbusOk}
              vdc={tele.vdc}
              freqHz={tele.freqHz}
              currentA={tele.currentA}
              powerKW={tele.powerKW}
              levelPct={tele.levelPct}
              sensorAgeS={tele.sensorAgeS}
              clock={clock}
            />
          </div>

          {/* ---------- ENLACE LORA ---------- */}
          <div className="col-span-12 lg:col-span-5">
            <LoRaPanel
              rssi={tele.rssi}
              snr={tele.snr}
              nodeOffline={nodeOffline}
              history={histRssi}
              txCount={tele.txCount}
              rxCount={tele.rxCount}
            />
          </div>

          {/* ---------- TERMINAL ---------- */}
          <div className="col-span-12 lg:col-span-7">
            <TerminalPanel
              logs={logs}
              debug={debug}
              onToggleDebug={() => setDebug((d) => !d)}
              onClear={() => setLogs([])}
              txCount={tele.txCount}
              rxCount={tele.rxCount}
            />
          </div>
        </div>

          </>
        )}

        {/* ================= PIE ================= */}
        <footer className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line/70 pt-4 font-mono text-[10px] text-dim">
          <span>
            Sistema de Control INVT + Tanque · <span className="text-mist">FW v{FW_VERSION}</span> · {DEVICE_IP}
          </span>
          <span>
            Última actualización: <b className={secsAgo > 6 ? "text-alarm" : "text-aqua"}>hace {secsAgo}s</b> · uptime{" "}
            <span className="text-mist">{fmtUptime(tele.uptimeS)}</span> · HMI {hmiMode === "local" ? <b className="text-solar">LOCAL</b> : <b className="text-aqua">REMOTO</b>}
          </span>
          <span>
            TX <b className="text-aqua">{tele.txCount}</b> · RX <b className="text-run">{tele.rxCount}</b> · 9600 8N1 · polling {TICK_S}s
          </span>
        </footer>
      </main>
    </div>
  );
}
