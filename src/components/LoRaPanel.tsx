import Panel, { Led } from "./Panel";
import { IconRadio } from "./Icons";
import { Sparkline } from "./Readouts";
import { fmt } from "../lib/sim";

interface Props {
  rssi: number;
  snr: number;
  nodeOffline: boolean;
  history: number[];
  txCount: number;
  rxCount: number;
}

/** Calidad de enlace estimada a partir de RSSI y SNR */
const linkQuality = (rssi: number, snr: number) =>
  Math.round(
    Math.min(100, Math.max(4, ((rssi + 118) / 46) * 72 + (snr / 12) * 28))
  );

const rssiColor = (r: number) => (r >= -88 ? "#45e08c" : r >= -98 ? "#ffb63d" : "#ff6b6b");

function Bars({ q, off }: { q: number; off: boolean }) {
  const heights = [7, 12, 17, 22];
  const th = [20, 45, 70, 90];
  return (
    <div className="flex items-end gap-1" aria-label={`Calidad de señal ${q}%`}>
      {heights.map((h, i) => {
        const on = !off && q >= th[i];
        const c = off ? "#31486b" : rssiColor(-118 + q * 0.46);
        return (
          <span
            key={i}
            className="w-1.5 rounded-[2px] transition-all duration-500"
            style={{ height: h, background: on ? c : "#1c3a5e", boxShadow: on ? `0 0 6px ${c}` : "none" }}
          />
        );
      })}
    </div>
  );
}

export default function LoRaPanel({ rssi, snr, nodeOffline, history, txCount, rxCount }: Props) {
  const q = linkQuality(rssi, snr);
  const c = rssiColor(rssi);

  return (
    <Panel
      title="Enlace LoRa · alineación de antenas"
      icon={<IconRadio size={13} />}
      accent="#3fd8cf"
      delay={0.24}
      right={
        <span className="flex items-center gap-1.5 font-mono text-[9px] text-mist">
          <Led color={nodeOffline ? "#ff6b6b" : "#45e08c"} pulse />
          {nodeOffline ? "SIN ENLACE" : "915 MHz"}
        </span>
      }
    >
      {nodeOffline ? (
        <div className="rounded-md border border-alarm/40 bg-alarm/[0.08] p-4 text-center">
          <div className="font-display text-lg font-bold tracking-[0.18em] text-alarm">SIN PORTADORA</div>
          <p className="mt-1.5 font-mono text-[10px] leading-relaxed text-mist">
            El nodo tanque no responde en 915 MHz. Verifique alimentación del nodo,
            conector de antena y obstrucciones en el enlace.
          </p>
          <p className="mt-2 font-mono text-[9px] text-dim">
            Último RSSI conocido: <span className="text-mist">{history.length ? history[history.length - 1] : "—"} dBm</span>
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-md border border-line bg-ink-950/55 p-2.5 transition-colors hover:border-linebright">
              <div className="font-mono text-[8.5px] tracking-[0.16em] text-dim uppercase">RSSI</div>
              <div className="mt-0.5 font-mono text-[22px] leading-none font-semibold tabular-nums" style={{ color: c }}>
                {rssi}
                <span className="ml-1 text-[10px] font-normal text-mist">dBm</span>
              </div>
            </div>
            <div className="rounded-md border border-line bg-ink-950/55 p-2.5 transition-colors hover:border-linebright">
              <div className="font-mono text-[8.5px] tracking-[0.16em] text-dim uppercase">SNR</div>
              <div className="mt-0.5 font-mono text-[22px] leading-none font-semibold tabular-nums text-aqua">
                {fmt(snr)}
                <span className="ml-1 text-[10px] font-normal text-mist">dB</span>
              </div>
            </div>
            <div className="rounded-md border border-line bg-ink-950/55 p-2.5 transition-colors hover:border-linebright">
              <div className="mb-1 flex items-center justify-between">
                <span className="font-mono text-[8.5px] tracking-[0.16em] text-dim uppercase">Calidad</span>
                <Bars q={q} off={false} />
              </div>
              <div className="mt-0.5 font-mono text-[22px] leading-none font-semibold tabular-nums" style={{ color: c }}>
                {q}
                <span className="ml-1 text-[10px] font-normal text-mist">%</span>
              </div>
            </div>
          </div>

          <div className="mt-2.5">
            <div className="h-1.5 overflow-hidden rounded-full bg-ink-700">
              <div
                className="h-full rounded-full transition-all duration-700 ease-out"
                style={{
                  width: `${q}%`,
                  background: `linear-gradient(90deg, #ff6b6b, #ffb63d 45%, #45e08c)`,
                  boxShadow: `0 0 8px ${c}`,
                }}
              />
            </div>
            <div className="mt-1 flex justify-between font-mono text-[8px] text-dim">
              <span>marginal &lt; −98 dBm</span>
              <span>óptimo &gt; −88 dBm</span>
            </div>
          </div>

          <div className="mt-2.5">
            <Sparkline data={history} color={c} label="RSSI · tendencia del enlace" display={String(rssi)} unitLabel="dBm" fixedMin={-112} fixedMax={-70} />
          </div>
        </>
      )}

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-md border border-aqua/20 bg-aqua/[0.05] px-3 py-2">
        <p className="font-mono text-[9px] leading-relaxed text-mist">
          <b className="text-aqua">Guía de campo:</b> orientar antenas buscando RSSI &gt; −90 dBm y SNR &gt; 7 dB ·
          polarización vertical, sin obstáculos en Fresnel.
        </p>
        <span className="font-mono text-[9px] text-dim">
          TRAMAS <b className="text-aqua">{txCount}</b> / <b className="text-run">{rxCount}</b>
        </span>
      </div>
    </Panel>
  );
}
