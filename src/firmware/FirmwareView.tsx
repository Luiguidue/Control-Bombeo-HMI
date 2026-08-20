import { motion } from "framer-motion";
import Panel from "../components/Panel";
import CodeBlock from "../components/CodeBlock";
import { TANK_META, TANK_FILES } from "./tankCode";
import { STATION_META, STATION_FILES } from "./stationCode";
import { IconChip, IconRadio, IconAlert, IconBolt, IconWrench, IconPump } from "../components/Icons";
import type { CodeFile } from "./tankCode";

function MetaTable({ rows, accent }: { rows: string[][]; accent: string }) {
  return (
    <div className="overflow-hidden rounded-md border border-line">
      {rows.map(([a, b], i) => (
        <div
          key={i}
          className={`flex items-center justify-between gap-4 px-3 py-1.5 font-mono text-[11px] ${
            i % 2 === 0 ? "bg-ink-950/50" : "bg-transparent"
          }`}
        >
          <span className="text-mist">{a}</span>
          <span className="text-right font-semibold" style={{ color: accent }}>{b}</span>
        </div>
      ))}
    </div>
  );
}

function Chip({ children, accent }: { children: React.ReactNode; accent: string }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-medium"
      style={{ color: accent, borderColor: `${accent}45`, background: `${accent}10` }}
    >
      {children}
    </span>
  );
}

function DeviceSection({
  meta,
  files,
  icon,
  index,
}: {
  meta: typeof TANK_META;
  files: CodeFile[];
  icon: React.ReactNode;
  index: string;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, ease: [0.22, 0.9, 0.3, 1] }}
      className="space-y-4"
    >
      <div
        className="relative overflow-hidden rounded-lg border border-line p-5"
        style={{ background: `linear-gradient(140deg, ${meta.accent}14 0%, rgba(8,21,39,0.9) 45%)` }}
      >
        <div className="flex flex-wrap items-start gap-4">
          <div
            className="flex h-12 w-12 items-center justify-center rounded-lg border"
            style={{ color: meta.accent, borderColor: `${meta.accent}55`, background: `${meta.accent}14` }}
          >
            {icon}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-3">
              <span className="font-mono text-[10px] font-bold tracking-[0.3em]" style={{ color: meta.accent }}>
                FIRMWARE {index}
              </span>
            </div>
            <h2 className="font-display text-2xl font-bold tracking-wide text-fog sm:text-[28px]">{meta.name}</h2>
            <p className="mt-1 font-mono text-[11.5px] text-mist">{meta.role}</p>
            <p className="mt-0.5 font-mono text-[10px] text-dim">{meta.board} · {meta.ide}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {meta.libs.map((l) => (
                <Chip key={l.name} accent={meta.accent}>
                  <b>{l.name}</b> <span className="text-dim">— {l.use}</span>
                </Chip>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title="Mapa de pines" icon={<IconChip size={13} />} accent={meta.accent} bodyClassName="p-3">
          <MetaTable rows={meta.wiring} accent={meta.accent} />
        </Panel>
        <Panel title="Pasos para flashear" icon={<IconBolt size={13} />} accent={meta.accent} bodyClassName="p-3">
          <ol className="space-y-2.5">
            {meta.flash.map((f, i) => (
              <li key={i} className="flex gap-3 font-mono text-[11.5px] leading-relaxed text-mist">
                <span
                  className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border font-mono text-[9px] font-bold"
                  style={{ color: meta.accent, borderColor: `${meta.accent}55`, background: `${meta.accent}12` }}
                >
                  {i + 1}
                </span>
                {f}
              </li>
            ))}
          </ol>
        </Panel>
      </div>

      <div className="space-y-3">
        {files.map((f, i) => (
          <div key={f.filename}>
            <p className="mb-1.5 px-1 font-mono text-[10.5px] text-dim">{f.note}</p>
            <CodeBlock
              filename={f.filename}
              language={f.language}
              code={f.code}
              accent={meta.accent}
              defaultOpen={i === 0}
            />
          </div>
        ))}
      </div>
    </motion.section>
  );
}

export default function FirmwareView() {
  return (
    <div className="space-y-10">
      {/* introducción de arquitectura */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="rounded-lg border border-line bg-ink-900/70 p-5"
      >
        <div className="mb-2 flex items-center gap-2 font-mono text-[10px] font-bold tracking-[0.3em] text-aqua uppercase">
          <IconRadio size={13} /> Arquitectura del sistema
        </div>
        <p className="max-w-3xl font-mono text-[12.5px] leading-relaxed text-mist">
          Dos firmwares independientes: el <b className="text-aqua">nodo tanque</b> mide nivel y batería, y transmite
          por LoRa cada 20 s durmiendo entre lecturas (alimentación solar/batería). La{" "}
          <b className="text-solar">estación de bombeo</b> (HMI táctil junto al variador) recibe esos datos, es{" "}
          <b>maestro Modbus RTU</b> del INVT GD100 por RS485, ejecuta la lógica AUTO por histéresis y ofrece mando
          local de respaldo si el nodo cae.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2 font-mono text-[10.5px]">
          <Chip accent="#3fd8cf"><IconPump size={12} /> Tanque · ESP32</Chip>
          <span className="text-dim">— LoRa 915 MHz →</span>
          <Chip accent="#ffb63d"><IconChip size={12} /> Estación · ESP32-S3</Chip>
          <span className="text-dim">— RS485 Modbus →</span>
          <Chip accent="#45e08c"><IconBolt size={12} /> INVT GD100</Chip>
        </div>
      </motion.div>

      <div className="flex items-start gap-3 rounded-md border border-solar/40 bg-solar/[0.06] px-4 py-3">
        <span className="mt-0.5 text-solar"><IconAlert size={16} /></span>
        <p className="font-mono text-[11px] leading-relaxed text-mist">
          <b className="text-solar">Verifica en campo:</b> el mapa de registros del GD100 (zona 0x30xx/0x20xx) varía
          según firmware — confírmalo con el manual Modbus de tu unidad. Los pines del header de expansión de la
          placa Waveshare dependen del módulo LoRa/RS485 que montes; ajústalos en <code className="text-aqua">config.h</code>.
        </p>
      </div>

      <DeviceSection meta={TANK_META} files={TANK_FILES} icon={<IconPump size={22} />} index="01" />

      <div className="flex items-center gap-4">
        <span className="h-px flex-1 bg-line" />
        <span className="font-mono text-[10px] tracking-[0.3em] text-dim">SEGUNDO CONTROLADOR</span>
        <span className="h-px flex-1 bg-line" />
      </div>

      <DeviceSection meta={STATION_META} files={STATION_FILES} icon={<IconWrench size={22} />} index="02" />
    </div>
  );
}
