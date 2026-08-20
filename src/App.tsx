import { useCallback, useEffect, useRef, useState } from "react";
import {
  BUILD_DATE, DEVICE_IP, FW_VERSION, TANK_KL,
  createSim, fmt, fmtUptime, nowTime, pumpCmdFrame, readFrame, rxFrame,
  snapshot, stepSim, writeFreqFrame,
  type LogLine, type LogLevel, type Mode, type SimConfig, type SimState, type Telemetry,
} from "./lib/sim";
import Panel, { Led } from "./components/Panel";
import TankVisual from "./components/TankVisual";
import SignalChain from "./components/SignalChain";
import TerminalPanel from "./components/TerminalPanel";
import ControlPanel from "./components/ControlPanel";
import { ReadoutCard, Sparkline } from "./components/Readouts";
import {
  IconAlert, IconBattery, IconBolt, IconChip, IconClock, IconDrop, IconGauge,
  IconPanel, IconPump, IconRadio, IconRuler, IconSignal, IconSun, IconWaves,
} from "./components/Icons";

const TICK_S = 2;
const LS = { mode: "invt.mode", freq: "invt.freq", cfg: "invt.cfg" };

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
    const c = load(LS.cfg, { startLevel: 35, stopLevel: 92 });
    return { startLevel: Math.min(70, Math.max(15, c.startLevel)), stopLevel: Math.min(99, Math.max(50, c.stopLevel)) };
  });
  const [freqSet, setFreqSet] = useState<number>(() => Math.min(50, Math.max(10, load(LS.freq, 50))));
  const [debug, setDebug] = useState(true);

  /* ---------- motor de simulación ---------- */
  const simRef = useRef<SimState | null>(null);
  if (!simRef.current) {
    const s = createSim();
    s.mode = mode;
    s.freqSet = freqSet;
    simRef.current = s;
  }
  const idRef = useRef(1);
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;
  const debugRef = useRef(debug);
  debugRef.current = debug;

  const [tele, setTele] = useState<Telemetry>(() => snapshot(simRef.current!));
  const [logs, setLogs] = useState<LogLine[]>([]);
  const [histLevel, setHistLevel] = useState<number[]>(() => [36.6]);
  const [histVdc, setHistVdc] = useState<number[]>(() => [592]);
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
        if (Math.random() < 0.4)
          lines.push({
            text: `Frec ${s.freq.toFixed(2)} Hz · Vdc ${s.vdc.toFixed(1)} V · Bomba ${s.running ? "MARCHA" : "PARO"}`,
            level: "info",
          });
      } else {
        lines.push({ text: "Sin respuesta del esclavo 01 — timeout 800 ms", level: "err" });
      }
    }
    pushLogs(lines);
    setTele(snapshot(s));
    setHistLevel((h) => [...h, s.level].slice(-90));
    setHistVdc((h) => [...h, s.vdc].slice(-90));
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
      { text: "Estación remota ESP32 enlazada por LoRa (RSSI −86 dBm · SNR 9.4 dB)", level: "ok" },
      { text: "Modbus RTU conectado — esclavo ID 01 @ 9600 bps, 8N1", level: "ok" },
      { text: `Lógica AUTO: arranque ≤ ${cfgRef.current.startLevel}% · parada ≥ ${cfgRef.current.stopLevel}% · Vdc mín 380 V`, level: "info" },
      { text: `Volumen en KL (×1000 litros) · capacidad nominal ${TANK_KL} KL`, level: "info" },
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- comandos del operador ---------- */
  const applyMode = (m: Mode) => {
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
    const s = simRef.current!;
    const v = Math.min(50, Math.max(10, Math.round(f * 10) / 10));
    s.freqSet = v;
    setFreqSet(v);
    localStorage.setItem(LS.freq, JSON.stringify(v));
    pushLogs([
      { text: `TX ${writeFreqFrame(v)}`, level: "tx" },
      { text: `Frecuencia de referencia fijada en ${v.toFixed(1)} Hz`, level: "ok" },
    ]);
    setTele(snapshot(s));
  };

  const startPump = () => {
    const s = simRef.current!;
    if (!s.modbusOk) return pushLogs([{ text: "Comando rechazado — enlace Modbus caído", level: "err" }]);
    s.running = true;
    setTele(snapshot(s));
    pushLogs([
      { text: `TX ${pumpCmdFrame(true)}`, level: "tx" },
      { text: "Comando del operador: bomba ARRANCADA", level: "ok" },
    ]);
  };

  const stopPump = () => {
    const s = simRef.current!;
    if (!s.modbusOk) return pushLogs([{ text: "Comando rechazado — enlace Modbus caído", level: "err" }]);
    s.running = false;
    setTele(snapshot(s));
    pushLogs([
      { text: `TX ${pumpCmdFrame(false)}`, level: "tx" },
      { text: "Comando del operador: bomba DETENIDA", level: "warn" },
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

  /* ---------- derivados de presentación ---------- */
  const levelColor = tele.levelPct < 30 ? "#ff6b6b" : tele.levelPct >= 95 ? "#ffb63d" : "#3fd8cf";
  const levelGrad =
    tele.levelPct < 30
      ? "linear-gradient(90deg,#ff6b6b,#ff9e64)"
      : tele.levelPct >= 95
        ? "linear-gradient(90deg,#f7971e,#ffd200)"
        : "linear-gradient(90deg,#1a8fbf,#46e5d9)";

  const tankState = tele.pumpRunning
    ? { label: "LLENANDO", color: "#45e08c" }
    : tele.levelPct >= cfg.stopLevel
      ? { label: "PLENO", color: "#ffb63d" }
      : { label: "CONSUMO RED", color: "#8fa9c9" };

  const alerts: { color: string; text: string }[] = [];
  if (!tele.modbusOk)
    alerts.push({ color: "#ff6b6b", text: "Enlace Modbus caído — reintentando conexión con el variador (ID 01 @ 9600 bps)" });
  if (tele.levelPct < 20) alerts.push({ color: "#ff6b6b", text: `NIVEL CRÍTICO — reserva al ${fmt(tele.levelPct)}% (< 20%)` });
  else if (tele.levelPct >= 95) alerts.push({ color: "#ffb63d", text: `Nivel alto — ${fmt(tele.levelPct)}%, próximo a rebose` });
  if (tele.vdc < 360) alerts.push({ color: "#ffb63d", text: `Irradiación baja — bus DC en ${fmt(tele.vdc, 0)} V` });

  const secsAgo = Math.max(0, Math.round((clock.getTime() - lastPoll) / 1000));

  /* ================================================================ */
  return (
    <div className="min-h-screen pb-10 font-body">
      {/* ================= CABECERA ================= */}
      <header className="border-b border-line/70 bg-ink-950/60 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-x-8 gap-y-4 px-4 py-5 sm:px-6">
          <div className="min-w-0">
            <div className="mb-1 flex items-center gap-2 font-mono text-[9.5px] font-medium tracking-[0.3em] text-aqua uppercase">
              <IconRadio size={12} />
              SCADA remoto · ESP32 + LoRa + RS485
            </div>
            <h1 className="font-display text-[26px] leading-tight font-bold tracking-wide text-fog sm:text-[32px]">
              CONTROL INVT <span className="text-aqua">GD100</span>
              <span className="mx-2 text-line">/</span>
              <span className="text-mist">TANQUE {TANK_KL} KL</span>
            </h1>
            <p className="mt-0.5 font-mono text-[10px] text-dim">
              FW v{FW_VERSION} · build {BUILD_DATE} · {DEVICE_IP} · Bombeo solar con histéresis de nivel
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
                LoRa <Led color={tele.modbusOk ? "#45e08c" : "#ffb63d"} pulse />
              </div>
              <div className="flex items-center justify-end gap-2">
                Modbus <Led color={tele.modbusOk ? "#45e08c" : "#ff6b6b"} pulse={!tele.modbusOk} />
              </div>
              <div className="flex items-center justify-end gap-2">
                WiFi AP <Led color="#3fd8cf" pulse />
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] px-4 sm:px-6">
        {/* ================= ALERTAS ================= */}
        {alerts.length > 0 && (
          <div className="mt-4 space-y-2">
            {alerts.map((a, i) => (
              <div
                key={a.text}
                className="alert-in flex items-center gap-3 rounded-md border-l-4 border border-line bg-ink-800/80 px-4 py-2.5"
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
                style={{
                  color: tankState.color,
                  borderColor: `${tankState.color}55`,
                  background: `${tankState.color}12`,
                }}
              >
                <span className={`mr-1.5 inline-block h-1.5 w-1.5 rounded-full ${tele.pumpRunning ? "led-fast" : ""}`} style={{ background: tankState.color }} />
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
                </div>
              </div>
              <div className="mb-1 text-right font-mono text-[9.5px] leading-relaxed text-dim">
                <div>cap. {TANK_KL} KL</div>
                <div>TK-01 · flotante</div>
              </div>
            </div>

            <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-ink-700">
              <div
                className="h-full rounded-full transition-all duration-700 ease-out"
                style={{ width: `${tele.levelPct}%`, background: levelGrad, boxShadow: `0 0 8px ${levelColor}` }}
              />
            </div>

            <div className="mt-1 flex justify-center">
              <TankVisual level={tele.levelPct} running={tele.pumpRunning} distanceCm={tele.distanceCm} />
            </div>

            <div className="mt-2 grid grid-cols-3 gap-2">
              <div className="rounded-md border border-line bg-ink-950/55 p-2.5 transition-colors hover:border-aqua/50">
                <div className="flex items-center gap-1 font-mono text-[8.5px] tracking-[0.14em] text-dim uppercase">
                  <IconWaves size={11} /> Flujo
                </div>
                <div className="mt-1 font-mono text-[15px] font-semibold text-aqua tabular-nums">
                  {fmt(tele.flowKLMin)}
                  <span className="ml-1 text-[9px] font-normal text-mist">KL/min</span>
                </div>
                <div className="font-mono text-[8px] text-dim">×1000 L/min</div>
              </div>
              <div className="rounded-md border border-line bg-ink-950/55 p-2.5 transition-colors hover:border-aqua/50">
                <div className="flex items-center gap-1 font-mono text-[8.5px] tracking-[0.14em] text-dim uppercase">
                  <IconRuler size={11} /> Distancia
                </div>
                <div className="mt-1 font-mono text-[15px] font-semibold text-aqua tabular-nums">
                  {fmt(tele.distanceCm)}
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
                <div className="font-mono text-[8px] text-dim">estación remota</div>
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
                <Led color={tele.modbusOk ? "#45e08c" : "#ff6b6b"} pulse={!tele.modbusOk} />
                {tele.modbusOk ? "EN LÍNEA" : "FALLO ENLACE"}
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
            />
          </Panel>

          {/* ---------- TELEMETRÍA DEL VARIADOR ---------- */}
          <Panel
            title="Variador INVT GD100 — telemetría Modbus"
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
              <ReadoutCard label="Corriente" value={fmt(tele.currentA)} unit="A" color="#ff9e64" icon={<IconSignal size={13} />} bar={(tele.currentA / 300) * 100} sub="salida trifásica" />
              <ReadoutCard label="Potencia" value={fmt(tele.powerKW)} unit="kW" color="#45e08c" icon={<IconBolt size={13} />} bar={tele.powerPct} sub={`nominal ${fmt(tele.powerPct)}%`} />
              <ReadoutCard label="Vdc bus" value={fmt(tele.vdc, 0)} unit="V" color="#ffb63d" icon={<IconSun size={13} />} bar={(tele.vdc / 700) * 100} sub={`irradiancia ${fmt(tele.sunPct, 0)}%`} />
              <ReadoutCard label="RPM motor" value={fmt(tele.rpm, 0)} unit="rpm" color="#3fd8cf" icon={<IconPump size={13} />} bar={(tele.rpm / 1500) * 100} sub="4 polos · desl. 3%" />
              <ReadoutCard label="Carga" value={fmt(tele.powerPct)} unit="%" color="#ffb63d" icon={<IconPanel size={13} />} bar={tele.powerPct} sub="sobre 132 kW" />
              <ReadoutCard label="Energía hoy" value={fmt(tele.energyKWh)} unit="kWh" color="#45e08c" icon={<IconClock size={13} />} sub="integrada MPPT" />
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <Sparkline data={histLevel} color="#3fd8cf" label="Nivel tanque · tendencia" display={fmt(tele.levelPct)} unitLabel="%" fixedMin={0} fixedMax={100} />
              <Sparkline data={histVdc} color="#ffb63d" label="Bus DC solar · tendencia" display={fmt(tele.vdc, 0)} unitLabel="V" />
            </div>
          </Panel>

          {/* ---------- CONTROL + TERMINAL ---------- */}
          <div className="col-span-12 lg:col-span-5">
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
            />
          </div>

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

        {/* ================= PIE ================= */}
        <footer className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line/70 pt-4 font-mono text-[10px] text-dim">
          <span>
            Sistema de Control INVT + Tanque · <span className="text-mist">FW v{FW_VERSION}</span> · {DEVICE_IP}
          </span>
          <span>
            Última actualización: <b className={secsAgo > 6 ? "text-alarm" : "text-aqua"}>hace {secsAgo}s</b> · uptime{" "}
            <span className="text-mist">{fmtUptime(tele.uptimeS)}</span>
          </span>
          <span>
            TX <b className="text-aqua">{tele.txCount}</b> · RX <b className="text-run">{tele.rxCount}</b> · 9600 8N1 · polling {TICK_S}s
          </span>
        </footer>
      </main>
    </div>
  );
}
