import type { ReactNode } from "react";
import { motion } from "framer-motion";

interface PanelProps {
  title: string;
  icon?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  accent?: string;
  delay?: number;
  bodyClassName?: string;
}

/** Marco de panel HMI con esquinas mecanizadas y barra de título */
export default function Panel({
  title,
  icon,
  right,
  children,
  className = "",
  accent = "#3fd8cf",
  delay = 0,
  bodyClassName = "",
}: PanelProps) {
  const corner = "pointer-events-none absolute h-2.5 w-2.5 opacity-70";
  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, delay, ease: [0.22, 0.9, 0.3, 1] }}
      className={`panel-bg group relative overflow-hidden rounded-lg border border-line shadow-[0_10px_36px_-18px_rgba(0,0,0,0.85)] transition-colors duration-300 hover:border-linebright ${className}`}
    >
      <span className={corner} style={{ left: 5, top: 5, borderLeft: `1.5px solid ${accent}`, borderTop: `1.5px solid ${accent}` }} />
      <span className={corner} style={{ right: 5, top: 5, borderRight: `1.5px solid ${accent}`, borderTop: `1.5px solid ${accent}` }} />
      <span className={corner} style={{ left: 5, bottom: 5, borderLeft: `1.5px solid ${accent}`, borderBottom: `1.5px solid ${accent}` }} />
      <span className={corner} style={{ right: 5, bottom: 5, borderRight: `1.5px solid ${accent}`, borderBottom: `1.5px solid ${accent}` }} />

      <header className="flex items-center gap-2.5 border-b border-line/70 bg-ink-950/40 px-4 py-2.5">
        {icon && (
          <span
            className="flex h-6 w-6 items-center justify-center rounded-[5px] border"
            style={{ color: accent, borderColor: `${accent}55`, background: `${accent}14` }}
          >
            {icon}
          </span>
        )}
        <h2 className="font-display text-[11px] font-semibold tracking-[0.24em] text-mist uppercase">
          {title}
        </h2>
        <span className="ml-1 h-px flex-1 bg-gradient-to-r from-line to-transparent" />
        {right}
      </header>
      <div className={`p-4 ${bodyClassName}`}>{children}</div>
    </motion.section>
  );
}

export function Led({
  color,
  pulse = false,
  className = "",
}: {
  color: string;
  pulse?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`inline-block h-2 w-2 rounded-full ${pulse ? "led-pulse" : ""} ${className}`}
      style={{ background: color, boxShadow: `0 0 8px ${color}` }}
    />
  );
}
