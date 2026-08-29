import { useEffect, useRef } from "react";
import type { LogLine, LogLevel } from "../lib/sim";
import Panel from "./Panel";
import { IconTerminal } from "./Icons";

const COLORS: Record<LogLevel, string> = {
  sys: "#8fa9c9",
  info: "#9fc3e8",
  ok: "#52e09a",
  warn: "#ffc857",
  err: "#ff7b72",
  tx: "#6f9fd8",
  rx: "#3fd8cf",
};

const PREFIX: Record<LogLevel, string> = {
  sys: "●",
  info: "·",
  ok: "✓",
  warn: "▲",
  err: "✗",
  tx: "➜",
  rx: "⬅",
};

interface Props {
  logs: LogLine[];
  debug: boolean;
  onToggleDebug: () => void;
  onClear: () => void;
  txCount: number;
  rxCount: number;
}

export default function TerminalPanel({ logs, debug, onToggleDebug, onClear, txCount, rxCount }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = boxRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [logs]);

  return (
    <Panel
      title="Monitor serial · RS485 / LoRa"
      icon={<IconTerminal size={13} />}
      accent="#3fd8cf"
      delay={0.3}
      bodyClassName="p-3"
      right={
        <div className="flex items-center gap-1.5">
          <span className="rounded border border-line bg-ink-950/60 px-1.5 py-0.5 font-mono text-[9px] text-mist">
            TX <b className="text-aqua">{txCount}</b>
          </span>
          <span className="rounded border border-line bg-ink-950/60 px-1.5 py-0.5 font-mono text-[9px] text-mist">
            RX <b className="text-run">{rxCount}</b>
          </span>
          <button
            onClick={onToggleDebug}
            className={`rounded border px-2 py-0.5 font-mono text-[9px] font-semibold tracking-wider transition-all active:scale-95 ${
              debug
                ? "border-aqua/60 bg-aqua/15 text-aqua shadow-[0_0_10px_rgba(63,216,207,0.25)]"
                : "border-line bg-ink-950/60 text-dim hover:text-mist"
            }`}
          >
            DEBUG
          </button>
          <button
            onClick={onClear}
            className="rounded border border-line bg-ink-950/60 px-2 py-0.5 font-mono text-[9px] tracking-wider text-mist transition-all hover:border-alarm/50 hover:text-alarm active:scale-95"
          >
            LIMPIAR
          </button>
        </div>
      }
    >
      <div
        ref={boxRef}
        className="term-scan relative h-64 overflow-y-auto rounded-md border border-ink-700 bg-[#040b16] p-2.5 font-mono text-[10.5px] leading-[1.55] lg:h-72"
      >
        {logs.map((l) => (
          <div key={l.id} className="whitespace-pre-wrap break-all alert-in">
            <span className="text-[#3d608c]">[{l.time}]</span>{" "}
            <span style={{ color: COLORS[l.level] }}>
              {PREFIX[l.level]} {l.text}
            </span>
          </div>
        ))}
        <div className="mt-0.5 text-aqua">
          <span className="text-[#3d608c]">[{new Date().toLocaleTimeString("es-ES", { hour12: false })}]</span>{" "}
          <span className="blink">▊</span>
        </div>
      </div>
      <p className="mt-2 font-mono text-[9px] text-dim">
        Polling Modbus cada 2 s · tramas TX/RX visibles con DEBUG activo
      </p>
    </Panel>
  );
}
