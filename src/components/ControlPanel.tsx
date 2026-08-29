import { useEffect, useState } from "react";
import type { HmiMode, Mode, SimConfig } from "../lib/sim";
import Panel, { Led } from "./Panel";
import {
  IconAlert, IconAuto, IconGauge, IconLock, IconPlay, IconRefresh, IconStop, IconWrench,
} from "./Icons";

interface Props {
  mode: Mode;
  onMode: (m: Mode) => void;
  running: boolean;
  modbusOk: boolean;
  freqSet: number;
  onFreq: (f: number) => void;
  onStart: () => void;
  onStop: () => void;
  cfg: SimConfig;
  onCfg: (c: SimConfig) => void;
  onRefresh: () => void;
  hmiMode: HmiMode;
  nodeOffline: boolean;
  onToggleNode: () => void;
}

function Stepper({
  label, value, color, onDec, onInc, disabled,
}: {
  label: string;
  value: number;
  color: string;
  onDec: () => void;
  onInc: () => void;
  disabled: boolean;
}) {
  const btn =
    "flex h-8 w-8 items-center justify-center rounded border border-line bg-ink-800 font-mono text-base text-mist transition-all hover:border-linebright hover:text-fog active:scale-90 disabled:cursor-not-allowed disabled:opacity-30";
  return (
    <div className="flex items-center justify-between rounded-md border border-line bg-ink-950/55 px-3 py-2 transition-colors hover:border-linebright">
      <div>
        <div className="font-mono text-[9px] tracking-[0.16em] text-dim uppercase">{label}</div>
        <div className="font-mono text-xl leading-tight font-semibold tabular-nums" style={{ color }}>
          {value}
          <span className="ml-1 text-[10px] font-normal text-mist">%</span>
        </div>
      </div>
      <div className="flex gap-1.5">
        <button className={btn} onClick={onDec} disabled={disabled} aria-label={`Reducir ${label}`}>−</button>
        <button className={btn} onClick={onInc} disabled={disabled} aria-label={`Aumentar ${label}`}>+</button>
      </div>
    </div>
  );
}

export default function ControlPanel({
  mode, onMode, running, modbusOk, freqSet, onFreq, onStart, onStop, cfg, onCfg, onRefresh,
  hmiMode, nodeOffline, onToggleNode,
}: Props) {
  const [freqInput, setFreqInput] = useState(String(freqSet));
  useEffect(() => setFreqInput(String(freqSet)), [freqSet]);

  const isAuto = mode === "auto";
  const locked = hmiMode === "local" || nodeOffline;
  const lockReason =
    hmiMode === "local"
      ? "El HMI local tomó el mando — estación remota en solo lectura."
      : "Nodo tanque sin comunicación — sin sensor de nivel, mandos bloqueados por seguridad.";

  const segBtn = (active: boolean, activeCls: string) =>
    `flex items-center justify-center gap-2 rounded px-3 py-2.5 font-display text-[11px] font-semibold tracking-[0.18em] uppercase border transition-all duration-200 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 ${
      active ? activeCls : "border-transparent text-dim hover:text-mist"
    }`;

  return (
    <Panel
      title="Estación remota · modo de operación"
      icon={<IconGauge size={13} />}
      accent="#ffb63d"
      delay={0.36}
      right={
        <span className="flex items-center gap-1.5 font-mono text-[9px] text-mist">
          <Led color={isAuto ? "#3fd8cf" : "#ffb63d"} pulse />
          {isAuto ? "AUTO" : "MANUAL"}
        </span>
      }
    >
      {locked && (
        <div className="alert-in mb-3 flex items-start gap-2 rounded-md border border-solar/45 bg-solar/[0.08] p-2.5">
          <span className="mt-0.5 text-solar">
            <IconLock size={13} />
          </span>
          <p className="font-mono text-[9.5px] leading-relaxed text-solar">{lockReason}</p>
        </div>
      )}

      {/* selector de modo */}
      <div className="grid grid-cols-2 gap-1 rounded-md border border-line bg-ink-950/60 p-1">
        <button
          className={segBtn(isAuto, "border-aqua/60 bg-aqua/12 text-aqua shadow-[0_0_16px_rgba(63,216,207,0.18)]")}
          onClick={() => onMode("auto")}
          disabled={locked}
        >
          <IconAuto size={14} /> Automático
        </button>
        <button
          className={segBtn(!isAuto, "border-solar/60 bg-solar/12 text-solar shadow-[0_0_16px_rgba(255,182,61,0.18)]")}
          onClick={() => onMode("manual")}
          disabled={locked}
        >
          <IconWrench size={14} /> Manual
        </button>
      </div>

      <div className={locked ? "pointer-events-none mt-3 opacity-45" : "mt-3"}>
        {isAuto ? (
          <div className="space-y-2.5">
            <Stepper
              label="Arranque · nivel ≤"
              value={cfg.startLevel}
              color="#3fd8cf"
              disabled={locked}
              onDec={() => onCfg({ ...cfg, startLevel: cfg.startLevel - 1 })}
              onInc={() => onCfg({ ...cfg, startLevel: cfg.startLevel + 1 })}
            />
            <Stepper
              label="Parada · nivel ≥"
              value={cfg.stopLevel}
              color="#ffb63d"
              disabled={locked}
              onDec={() => onCfg({ ...cfg, stopLevel: cfg.stopLevel - 1 })}
              onInc={() => onCfg({ ...cfg, stopLevel: cfg.stopLevel + 1 })}
            />
            <div className="rounded-md border border-aqua/25 bg-aqua/[0.06] p-3 font-mono text-[9.5px] leading-relaxed text-mist">
              <div className="mb-1 flex items-center gap-1.5 text-aqua">
                <Led color="#3fd8cf" pulse /> LÓGICA DE NIVEL ACTIVA
              </div>
              <p>▸ Arranque: nivel ≤ <b className="text-aqua">{cfg.startLevel}%</b> y Vdc &gt; 380 V</p>
              <p>▸ Parada: nivel ≥ <b className="text-solar">{cfg.stopLevel}%</b> o Vdc &lt; 340 V</p>
              <p>▸ Histéresis: {cfg.stopLevel - cfg.startLevel} puntos · evita arranque directo</p>
              <p>▸ Requiere nodo tanque en línea (medición cada 8 s)</p>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={onStart}
                disabled={running || !modbusOk || locked}
                className="flex items-center justify-center gap-2 rounded-md border border-run/60 bg-run/12 py-3 font-display text-[11px] font-semibold tracking-[0.16em] text-run uppercase transition-all hover:bg-run/22 hover:shadow-[0_0_18px_rgba(69,224,140,0.25)] active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:shadow-none"
              >
                <IconPlay size={13} /> Arrancar
              </button>
              <button
                onClick={onStop}
                disabled={!running || !modbusOk || locked}
                className="flex items-center justify-center gap-2 rounded-md border border-alarm/60 bg-alarm/12 py-3 font-display text-[11px] font-semibold tracking-[0.16em] text-alarm uppercase transition-all hover:bg-alarm/22 hover:shadow-[0_0_18px_rgba(255,107,107,0.25)] active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:shadow-none"
              >
                <IconStop size={13} /> Parar
              </button>
            </div>

            <div className="rounded-md border border-line bg-ink-950/55 p-3">
              <div className="mb-2 font-mono text-[9px] tracking-[0.16em] text-dim uppercase">
                Frecuencia de salida · 10–50 Hz
              </div>
              <form
                className="flex gap-1.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  onFreq(parseFloat(freqInput));
                }}
              >
                <input
                  type="number"
                  min={10}
                  max={50}
                  step={0.5}
                  value={freqInput}
                  onChange={(e) => setFreqInput(e.target.value)}
                  disabled={!modbusOk || locked}
                  className="num-input w-full rounded border border-line bg-ink-900 px-2.5 py-1.5 font-mono text-sm text-fog transition-colors outline-none focus:border-aqua disabled:opacity-40"
                />
                <button
                  type="submit"
                  disabled={!modbusOk || locked}
                  className="rounded border border-aqua/60 bg-aqua/12 px-4 font-display text-[11px] font-semibold tracking-[0.14em] text-aqua uppercase transition-all hover:bg-aqua/22 active:scale-95 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  Set
                </button>
              </form>
              <div className="mt-2 flex gap-1.5">
                {[25, 35, 45, 50].map((f) => (
                  <button
                    key={f}
                    onClick={() => onFreq(f)}
                    disabled={!modbusOk || locked}
                    className={`flex-1 rounded-full border py-1 font-mono text-[10px] transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-30 ${
                      freqSet === f
                        ? "border-aqua/70 bg-aqua/18 text-aqua shadow-[0_0_10px_rgba(63,216,207,0.2)]"
                        : "border-line bg-ink-900 text-mist hover:border-linebright hover:text-fog"
                    }`}
                  >
                    {f} Hz
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={onRefresh}
              className="flex w-full items-center justify-center gap-2 rounded-md border border-line bg-ink-950/55 py-2.5 font-display text-[10.5px] font-semibold tracking-[0.16em] text-mist uppercase transition-all hover:border-aqua/50 hover:text-aqua active:scale-[0.97]"
            >
              <IconRefresh size={13} /> Actualizar ahora
            </button>

            <p className="flex items-center gap-1.5 font-mono text-[9.5px] text-solar/90">
              <Led color="#ffb63d" pulse /> Lógica automática en espera — control por operador
            </p>
          </div>
        )}
      </div>

      {/* pruebas de campo */}
      <div className="mt-3 rounded-md border border-line bg-ink-950/40 p-3">
        <div className="mb-2 flex items-center gap-1.5 font-mono text-[9px] tracking-[0.18em] text-dim uppercase">
          <IconAlert size={11} /> Diagnóstico · pruebas de campo
        </div>
        <button
          onClick={onToggleNode}
          className={`flex w-full items-center justify-center gap-2 rounded-md border py-2.5 font-display text-[10px] font-semibold tracking-[0.14em] uppercase transition-all active:scale-[0.97] ${
            nodeOffline
              ? "border-run/60 bg-run/12 text-run hover:bg-run/22"
              : "border-alarm/50 bg-alarm/[0.07] text-alarm/90 hover:bg-alarm/15"
          }`}
        >
          {nodeOffline ? "Restaurar nodo tanque" : "Simular caída del nodo tanque"}
        </button>
        <p className="mt-2 font-mono text-[8.5px] leading-relaxed text-dim">
          {nodeOffline
            ? "Nodo fuera de línea: nivel congelado, AUTO suspendido y HMI local habilitado para mando manual."
            : "Corta el enlace LoRa del nodo tanque para verificar el respaldo local del HMI junto al variador."}
        </p>
      </div>
    </Panel>
  );
}
