import type { HmiMode } from "../lib/sim";
import { fmt, SENSOR_SAMPLES, SENSOR_INTERVAL_S } from "../lib/sim";
import { Led } from "./Panel";
import { IconBolt, IconDrop, IconGauge, IconLock, IconPlay, IconRadio, IconStop, IconSun } from "./Icons";

interface Props {
  hmiMode: HmiMode;
  onHmiMode: (m: HmiMode) => void;
  running: boolean;
  freqLocal: number;
  onLocalFreq: (f: number) => void;
  onLocalStart: () => void;
  onLocalStop: () => void;
  nodeOffline: boolean;
  modbusOk: boolean;
  vdc: number;
  freqHz: number;
  currentA: number;
  powerKW: number;
  levelPct: number;
  sensorAgeS: number;
  clock: Date;
}

/** Botón táctil con relieve físico (estilo LVGL / Nextion) */
function TouchBtn({
  onClick,
  disabled,
  className = "",
  children,
  title,
}: {
  onClick: () => void;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
  title?: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`rounded-md border border-t-linebright/40 border-b-black/70 bg-gradient-to-b from-ink-700 to-ink-850 shadow-[0_3px_0_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.06)] transition-all duration-100 active:translate-y-[2px] active:shadow-[0_1px_0_rgba(0,0,0,0.55)] disabled:cursor-not-allowed disabled:opacity-30 disabled:active:translate-y-0 ${className}`}
    >
      {children}
    </button>
  );
}

function Tile({
  icon,
  label,
  value,
  unit,
  color,
  staleTag,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  unit: string;
  color: string;
  staleTag?: string;
}) {
  return (
    <div className="relative rounded-md border border-line bg-[#0a1526]/90 px-2.5 py-2 transition-colors hover:border-linebright">
      <div className="flex items-center gap-1 font-mono text-[8px] tracking-[0.14em] text-[#587599] uppercase">
        <span style={{ color: `${color}bb` }}>{icon}</span>
        {label}
      </div>
      <div className="mt-0.5 font-mono text-[17px] leading-none font-semibold tabular-nums" style={{ color }}>
        {value}
        <span className="ml-1 text-[9px] font-normal text-[#8fa9c9]">{unit}</span>
      </div>
      {staleTag && (
        <span className="absolute top-1.5 right-1.5 rounded-sm border border-alarm/50 bg-alarm/15 px-1 font-mono text-[7px] font-bold text-alarm">
          {staleTag}
        </span>
      )}
    </div>
  );
}

/**
 * Réplica funcional del panel local Waveshare ESP32-S3-Touch-LCD-5 (800×480):
 * maestro Modbus del INVT por RS485, telemetría del nodo tanque vía LoRa y
 * modo LOCAL de respaldo si el nodo cae.
 */
export default function LocalHMI({
  hmiMode, onHmiMode, running, freqLocal, onLocalFreq, onLocalStart, onLocalStop,
  nodeOffline, modbusOk, vdc, freqHz, currentA, powerKW, levelPct, sensorAgeS, clock,
}: Props) {
  const isLocal = hmiMode === "local";
  const stale = nodeOffline;
  const touchActive = isLocal && modbusOk;

  return (
    <div className="panel-bg relative rounded-xl border border-line p-3 shadow-[0_14px_44px_-18px_rgba(0,0,0,0.9)] sm:p-4">
      {/* carcasa del dispositivo */}
      <div className="relative rounded-lg border border-[#22354f] bg-gradient-to-b from-[#101d31] to-[#0a1424] p-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_8px_24px_-12px_rgba(0,0,0,0.8)]">
        {/* tornillos */}
        {[
          "top-1.5 left-1.5", "top-1.5 right-1.5", "bottom-1.5 left-1.5", "bottom-1.5 right-1.5",
        ].map((pos) => (
          <span key={pos} className={`absolute ${pos} h-1.5 w-1.5 rounded-full bg-[#24374f] shadow-[inset_0_-1px_1px_rgba(0,0,0,0.7)]`} />
        ))}

        <div className="flex items-center justify-between px-1.5 pb-2">
          <span className="font-mono text-[8.5px] tracking-[0.22em] text-dim uppercase">
            Waveshare · ESP32-S3-Touch-LCD-5
          </span>
          <span className="flex items-center gap-2 font-mono text-[8.5px] tracking-wider text-dim">
            <span className="flex items-center gap-1">
              <Led color={nodeOffline ? "#ff6b6b" : "#45e08c"} pulse /> LoRa
            </span>
            <span className="flex items-center gap-1">
              <Led color={modbusOk ? "#45e08c" : "#ff6b6b"} pulse={!modbusOk} /> RS485
            </span>
            <span className="flex items-center gap-1">
              <Led color="#3fd8cf" pulse /> PWR
            </span>
          </span>
        </div>

        {/* ---- pantalla táctil ---- */}
        <div className="relative overflow-hidden rounded-md border border-black/80 bg-[#081120]">
          {/* reflejo del vidrio */}
          <div className="pointer-events-none absolute inset-0 z-20 bg-gradient-to-br from-white/[0.05] via-transparent to-transparent" />

          <div className="relative z-10 flex flex-col gap-2.5 p-3">
            {/* barra de estado */}
            <div className="flex items-center justify-between border-b border-[#16283f] pb-2">
              <span className="font-display text-[11px] font-semibold tracking-[0.2em] text-fog uppercase">
                Estación bombeo <span className="text-aqua">01</span>
              </span>
              <span className="font-mono text-[10px] text-mist tabular-nums">
                {clock.toLocaleTimeString("es-ES", { hour12: false })}
              </span>
            </div>

            {/* banner de estado de mando */}
            {nodeOffline && !isLocal && (
              <div className="alert-in rounded border border-alarm/50 bg-alarm/12 px-2.5 py-1.5 font-mono text-[9.5px] font-semibold tracking-wide text-alarm">
                ⚠ NODO TANQUE SIN COMUNICACIÓN — active MODO LOCAL para operar la bomba manualmente
              </div>
            )}
            {isLocal && (
              <div className="alert-in rounded border border-solar/50 bg-solar/10 px-2.5 py-1.5 font-mono text-[9.5px] font-semibold tracking-wide text-solar">
                ● CONTROL LOCAL ACTIVO — marcha y referencia por operador (mandos remotos bloqueados)
              </div>
            )}

            {/* selector de mando */}
            <div className="grid grid-cols-2 gap-1.5">
              <TouchBtn
                onClick={() => onHmiMode("remoto")}
                disabled={!isLocal}
                className={`py-2 font-display text-[10.5px] font-semibold tracking-[0.18em] uppercase ${
                  !isLocal ? "text-aqua shadow-[0_0_16px_rgba(63,216,207,0.15),inset_0_0_0_1px_rgba(63,216,207,0.45)]" : "text-dim"
                }`}
              >
                Remoto · Estación
              </TouchBtn>
              <TouchBtn
                onClick={() => onHmiMode("local")}
                disabled={isLocal}
                className={`py-2 font-display text-[10.5px] font-semibold tracking-[0.18em] uppercase ${
                  isLocal
                    ? "text-solar shadow-[0_0_16px_rgba(255,182,61,0.18),inset_0_0_0_1px_rgba(255,182,61,0.5)]"
                    : nodeOffline
                      ? "blink text-alarm shadow-[inset_0_0_0_1px_rgba(255,107,107,0.5)]"
                      : "text-dim"
                }`}
              >
                Local · Operador
              </TouchBtn>
            </div>

            {/* zona principal: bomba + frecuencia */}
            <div className="grid grid-cols-2 gap-2.5">
              {/* estado de bomba + marcha/paro */}
              <div className="flex flex-col items-center gap-2 rounded-md border border-[#16283f] bg-[#0a1526]/70 p-2.5">
                <div
                  className={`flex h-16 w-16 items-center justify-center rounded-full border-4 transition-all duration-500 ${
                    running ? "glow-run border-run/70" : "border-[#24466e]"
                  }`}
                  style={{ background: running ? "rgba(69,224,140,0.08)" : "rgba(20,40,70,0.4)" }}
                >
                  <span
                    className={`font-display text-[13px] font-bold tracking-[0.14em] ${running ? "text-run" : "text-dim"}`}
                  >
                    {running ? "RUN" : "STOP"}
                  </span>
                </div>
                <div className="grid w-full grid-cols-2 gap-1.5">
                  <TouchBtn
                    onClick={onLocalStart}
                    disabled={!touchActive || running}
                    title={isLocal ? "Arrancar bomba" : "Disponible en modo LOCAL"}
                    className="flex items-center justify-center gap-1.5 py-2.5 font-display text-[10px] font-bold tracking-[0.14em] text-run uppercase"
                  >
                    <IconPlay size={12} /> Marcha
                  </TouchBtn>
                  <TouchBtn
                    onClick={onLocalStop}
                    disabled={!touchActive || !running}
                    title={isLocal ? "Parar bomba" : "Disponible en modo LOCAL"}
                    className="flex items-center justify-center gap-1.5 py-2.5 font-display text-[10px] font-bold tracking-[0.14em] text-alarm uppercase"
                  >
                    <IconStop size={12} /> Paro
                  </TouchBtn>
                </div>
                {!isLocal && (
                  <span className="flex items-center gap-1 font-mono text-[8px] text-dim">
                    <IconLock size={10} /> mando remoto por LoRa
                  </span>
                )}
              </div>

              {/* referencia de frecuencia */}
              <div className="flex flex-col gap-1.5 rounded-md border border-[#16283f] bg-[#0a1526]/70 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1 font-mono text-[8px] tracking-[0.16em] text-[#587599] uppercase">
                    <IconGauge size={11} /> Ref. frecuencia
                  </span>
                  <span className="font-mono text-[8px] text-[#587599]">10–50 Hz</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <TouchBtn
                    onClick={() => onLocalFreq(freqLocal - 1)}
                    disabled={!touchActive || freqLocal <= 10}
                    className="h-10 w-9 font-mono text-lg text-mist"
                  >
                    −
                  </TouchBtn>
                  <div className="flex-1 rounded border border-[#1c3a5e] bg-[#060d18] py-1.5 text-center">
                    <span className={`font-mono text-[24px] leading-none font-semibold tabular-nums ${isLocal ? "text-solar" : "text-fog"}`}>
                      {freqLocal.toFixed(0)}
                    </span>
                    <span className="ml-1 font-mono text-[10px] text-[#8fa9c9]">Hz</span>
                  </div>
                  <TouchBtn
                    onClick={() => onLocalFreq(freqLocal + 1)}
                    disabled={!touchActive || freqLocal >= 50}
                    className="h-10 w-9 font-mono text-lg text-mist"
                  >
                    +
                  </TouchBtn>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {[25, 35, 45, 50].map((f) => (
                    <TouchBtn
                      key={f}
                      onClick={() => onLocalFreq(f)}
                      disabled={!touchActive}
                      className={`py-1 font-mono text-[9.5px] ${
                        freqLocal === f ? "text-solar shadow-[inset_0_0_0_1px_rgba(255,182,61,0.5)]" : "text-mist"
                      }`}
                    >
                      {f}
                    </TouchBtn>
                  ))}
                </div>
                <span className="font-mono text-[8px] leading-relaxed text-[#587599]">
                  {isLocal ? "escritura directa por RS485 (reg. 0x2001)" : "referencia sincronizada desde estación remota"}
                </span>
              </div>
            </div>

            {/* tiles de telemetría */}
            <div className="grid grid-cols-5 gap-1.5">
              <Tile icon={<IconSun size={10} />} label="Vdc" value={fmt(vdc, 0)} unit="V" color="#ffb63d" />
              <Tile icon={<IconGauge size={10} />} label="Salida" value={fmt(freqHz)} unit="Hz" color="#3fd8cf" />
              <Tile icon={<IconBolt size={10} />} label="Corriente" value={fmt(currentA)} unit="A" color="#ff9e64" />
              <Tile icon={<IconBolt size={10} />} label="Potencia" value={fmt(powerKW)} unit="kW" color="#45e08c" />
              <Tile
                icon={<IconDrop size={10} />}
                label="Nivel · LoRa"
                value={fmt(levelPct)}
                unit="%"
                color={stale ? "#ffb63d" : "#3fd8cf"}
                staleTag={stale ? `OBSOLETO ${Math.round(sensorAgeS)}s` : undefined}
              />
            </div>

            <div className="flex items-center justify-between border-t border-[#16283f] pt-1.5 font-mono text-[8px] text-[#587599]">
              <span className="flex items-center gap-1">
                <IconRadio size={10} /> nodo tanque: medición mediana {SENSOR_SAMPLES} disp. / {SENSOR_INTERVAL_S} s
              </span>
              <span>maestro Modbus · ID 01 · 9600 8N1</span>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between px-1">
        <span className="font-display text-[10px] font-semibold tracking-[0.22em] text-mist uppercase">
          Tablero local de comandos
        </span>
        <span className="font-mono text-[9px] text-dim">
          junto al variador · respaldo sin nodo tanque
        </span>
      </div>
    </div>
  );
}
