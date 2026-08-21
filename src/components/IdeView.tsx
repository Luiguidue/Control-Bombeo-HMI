import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { highlight, langOf, LANG_LABEL, type Lang } from "../lib/highlight";
import {
  BUILD_SCRIPTS, FLASH_SCRIPTS, IDE_WORKSPACE, DEFAULT_OPEN, PROJECTS, PROBLEMS,
  type IdeFile,
} from "../firmware/ideFiles";

/* ============ iconos del IDE ============ */
const I = {
  files: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h5l2 2.5h6A1.5 1.5 0 0 1 20 8v9.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5v-12Z" /><path d="M4 9h16" /></svg>
  ),
  search: (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="10.5" cy="10.5" r="6" /><path d="m15.5 15.5 5 5" /></svg>
  ),
  git: (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="6.5" cy="6" r="2.2" /><circle cx="6.5" cy="18" r="2.2" /><circle cx="17.5" cy="8" r="2.2" /><path d="M6.5 8.2v7.6M15.3 8.6c-3 1-6 2-6.5 5" /></svg>
  ),
  bug: (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="8" y="8" width="8" height="10" rx="4" /><path d="M8 11H4M8 15H4M20 11h-4M20 15h-4M9 8 7 5M15 8l2-3M9 18l-2 3M15 18l2 3" /></svg>
  ),
  chip: (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="6" y="6" width="12" height="12" rx="2" /><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" /></svg>
  ),
  build: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><path d="m14 6-8.5 8.5a2.1 2.1 0 1 0 3 3L17 9M12 8l4 4M15 5l2.5-2.5 3 3L18 8" /></svg>
  ),
  flash: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><path d="M13 2 5 13h6l-1 9 8-11h-6l1-9Z" /></svg>
  ),
  term: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"><path d="m5 7 5 5-5 5M12.5 17.5H19" /></svg>
  ),
  plus: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14M5 12h14" /></svg>
  ),
  close: (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="m6 6 12 12M18 6 6 18" /></svg>
  ),
  chev: (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="m9 6 6 6-6 6" /></svg>
  ),
  copy: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></svg>
  ),
};

const FILE_COLORS: Record<string, string> = {
  c: "#3fd8cf", h: "#ffb63d", ino: "#45e08c", ini: "#9fd8a4",
  md: "#8fa9c9", txt: "#8fa9c9", cmake: "#ff9e64", defaults: "#9fd8a4",
};

function FileIcon({ name }: { name: string }) {
  const ext = name.includes(".") ? name.split(".").pop()! : "cmake";
  const color = FILE_COLORS[ext] ?? "#8fa9c9";
  return (
    <span className="flex h-4 w-5 items-center justify-center rounded-[3px] border font-mono text-[7px] font-bold"
      style={{ color, borderColor: `${color}66`, background: `${color}14` }}>
      {ext === "cmake" || name === "CMakeLists.txt" ? "CM" : ext.slice(0, 2).toUpperCase()}
    </span>
  );
}

/* ============ árbol de archivos ============ */
interface TreeFile { name: string; path: string; note?: string }
interface TreeDir { name: string; path: string; dirs: TreeDir[]; files: TreeFile[] }

function buildTree(paths: IdeFile[]): TreeDir[] {
  const roots: TreeDir[] = [];
  const find = (arr: TreeDir[], seg: string, full: string): TreeDir => {
    let d = arr.find((x) => x.name === seg);
    if (!d) {
      d = { name: seg, path: full, dirs: [], files: [] };
      arr.push(d);
    }
    return d;
  };
  for (const f of paths) {
    const segs = f.path.split("/");
    let level = roots;
    let full = "";
    for (let i = 0; i < segs.length - 1; i++) {
      full = full ? `${full}/${segs[i]}` : segs[i];
      level = find(level, segs[i], full).dirs;
    }
    const parent = level as TreeFile[] & TreeDir[];
    (parent as unknown as TreeFile[]).push({ name: segs[segs.length - 1], path: f.path, note: f.note });
  }
  const sort = (arr: TreeDir[]) => {
    arr.sort((a, b) => a.name.localeCompare(b.name));
    arr.forEach((d) => { sort(d.dirs); d.files.sort((a, b) => a.name.localeCompare(b.name)); });
  };
  sort(roots);
  return roots;
}

/* ============ editor con overlay ============ */
const LH = 22; // line-height px
const PAD = 12;

function Editor({
  code, lang, onChange, onCursor,
}: {
  code: string;
  lang: Lang;
  onChange: (v: string) => void;
  onCursor: (ln: number, col: number) => void;
}) {
  const [scroll, setScroll] = useState({ x: 0, y: 0 });
  const [activeLine, setActiveLine] = useState(1);
  const taRef = useRef<HTMLTextAreaElement>(null);

  const html = useMemo(() => highlight(code, lang) + "\n", [code, lang]);
  const lines = useMemo(() => code.split("\n").length, [code]);

  const updateCursor = useCallback(() => {
    const ta = taRef.current;
    if (!ta) return;
    const before = ta.value.slice(0, ta.selectionStart);
    const ln = before.split("\n").length;
    const col = ta.selectionStart - before.lastIndexOf("\n");
    setActiveLine(ln);
    onCursor(ln, col);
  }, [onCursor]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const ta = e.currentTarget;
      const s = ta.selectionStart;
      ta.setRangeText("    ", s, ta.selectionEnd, "end");
      onChange(ta.value);
      requestAnimationFrame(() => {
        ta.selectionStart = ta.selectionEnd = s + 4;
        updateCursor();
      });
    }
  };

  return (
    <div className="relative h-full overflow-hidden bg-[#060f1d]">
      {/* capa resaltada (se desplaza con el scroll del textarea) */}
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden"
        aria-hidden
      >
        <div style={{ transform: `translate(${-scroll.x}px, ${-scroll.y}px)` }} className="relative min-h-full w-max min-w-full">
          <div
            className="absolute left-0 h-[22px] w-full bg-white/[0.05]"
            style={{ top: PAD + (activeLine - 1) * LH }}
          />
          <pre
            className="m-0 w-max min-w-full py-3 pr-6 pl-[64px] font-mono text-[12.5px] leading-[22px] whitespace-pre text-[#c4d6ec]"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </div>
      </div>

      {/* gutter */}
      <div className="pointer-events-none absolute inset-y-0 left-0 w-[52px] overflow-hidden border-r border-line/40 bg-[#071224]/90">
        <div style={{ transform: `translateY(${-scroll.y}px)` }} className="pt-3 pr-2.5 text-right font-mono text-[10.5px] leading-[22px] select-none">
          {Array.from({ length: lines }, (_, i) => (
            <div key={i} className={i + 1 === activeLine ? "font-semibold text-aqua" : "text-[#33527a]"}>
              {i + 1}
            </div>
          ))}
        </div>
      </div>

      <textarea
        ref={taRef}
        value={code}
        onChange={(e) => onChange(e.target.value)}
        onScroll={(e) => setScroll({ x: e.currentTarget.scrollLeft, y: e.currentTarget.scrollTop })}
        onKeyDown={onKeyDown}
        onKeyUp={updateCursor}
        onClick={updateCursor}
        onSelect={updateCursor}
        spellCheck={false}
        wrap="off"
        className="absolute inset-0 h-full w-full resize-none overflow-auto bg-transparent py-3 pr-6 pl-[64px] font-mono text-[12.5px] leading-[22px] whitespace-pre text-transparent caret-[#3fd8cf] outline-none selection:bg-aqua/20"
      />
    </div>
  );
}

/* ============ vista IDE completa ============ */
interface TermLine { id: number; text: string; cls: string }

export default function IdeView() {
  const [files, setFiles] = useState<IdeFile[]>(IDE_WORKSPACE);
  const originals = useMemo(() => {
    const m: Record<string, string> = {};
    IDE_WORKSPACE.forEach((f) => (m[f.path] = f.content));
    return m;
  }, []);
  const [buffers, setBuffers] = useState<Record<string, string>>(() => {
    const m: Record<string, string> = {};
    IDE_WORKSPACE.forEach((f) => (m[f.path] = f.content));
    return m;
  });
  const [open, setOpen] = useState<string[]>(DEFAULT_OPEN);
  const [active, setActive] = useState<string | null>(DEFAULT_OPEN[0]);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [filter, setFilter] = useState("");
  const [panelTab, setPanelTab] = useState<"terminal" | "problemas">("terminal");
  const [panelOpen, setPanelOpen] = useState(true);
  const [term, setTerm] = useState<TermLine[]>([
    { id: 0, text: "INVT SCADA IDE — terminal integrada (simulada en el navegador)", cls: "text-mist" },
    { id: 1, text: 'Proyectos: nodo_tanque (PlatformIO/Arduino) · estacion_bombeo (ESP-IDF v5 + LVGL)', cls: "text-[#587599]" },
    { id: 2, text: "Listo. Use [Compilar] y [Subir] sobre el proyecto del archivo activo.", cls: "text-[#587599]" },
  ]);
  const [busy, setBusy] = useState<null | "build" | "flash">(null);
  const [cursor, setCursor] = useState({ ln: 1, col: 1 });
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);

  const filterRef = useRef<HTMLInputElement>(null);
  const termRef = useRef<HTMLDivElement>(null);
  const timersRef = useRef<number[]>([]);
  const idRef = useRef(10);

  useEffect(() => () => timersRef.current.forEach(clearTimeout), []);
  useEffect(() => {
    const el = termRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [term]);

  const showToast = (text: string) => {
    const id = ++idRef.current;
    setToast({ id, text });
    timersRef.current.push(window.setTimeout(() => setToast((t) => (t?.id === id ? null : t)), 2200));
  };

  const tree = useMemo(() => buildTree(files), [files]);
  const activeFile = active ? files.find((f) => f.path === active) ?? null : null;
  const activeProject = active
    ? active.startsWith("sketches_arduino/")
      ? active.split("/").slice(0, 2).join("/")
      : active.split("/")[0]
    : "estacion_bombeo";
  const projectMeta = PROJECTS.find((p) => p.id === activeProject) ?? PROJECTS[1];

  /* ---------- acciones de archivos ---------- */
  const openFile = (path: string) => {
    setOpen((o) => (o.includes(path) ? o : [...o, path]));
    setActive(path);
    setCursor({ ln: 1, col: 1 });
  };

  const closeTab = (path: string) => {
    setOpen((o) => {
      const next = o.filter((p) => p !== path);
      if (active === path) setActive(next[next.length - 1] ?? null);
      return next;
    });
  };

  const setBuffer = (path: string, v: string) =>
    setBuffers((b) => ({ ...b, [path]: v }));

  const isDirty = (path: string) => buffers[path] !== originals[path];

  const newFile = () => {
    let n = 1;
    let path = `${activeProject}/nota_${n}.c`;
    while (files.some((f) => f.path === path)) path = `${activeProject}/nota_${++n}.c`;
    setFiles((fs) => [...fs, { path, content: `/* ${path} — archivo nuevo */\n` }]);
    setBuffers((b) => ({ ...b, [path]: `/* ${path} — archivo nuevo */\n` }));
    openFile(path);
    showToast(`Creado ${path}`);
  };

  const copyActive = async () => {
    if (!active) return;
    try {
      await navigator.clipboard.writeText(buffers[active]);
      showToast("Archivo copiado al portapapeles");
    } catch {
      showToast("No se pudo copiar (permiso del navegador)");
    }
  };

  /* ---------- terminal: guiones de compilación / flasheo ---------- */
  const runScript = (kind: "build" | "flash") => {
    if (busy) return;
    const script = (kind === "build" ? BUILD_SCRIPTS : FLASH_SCRIPTS)[activeProject];
    setPanelOpen(true);
    setPanelTab("terminal");
    setBusy(kind);
    setTerm((t) => [
      ...t,
      { id: ++idRef.current, text: "", cls: "" },
      { id: ++idRef.current, text: `── ${kind === "build" ? "COMPILAR" : "SUBIR A PLACA"} · ${activeProject} ──`, cls: "text-aqua font-semibold" },
    ]);
    let i = 0;
    const step = () => {
      if (i >= script.length) {
        setBusy(null);
        showToast(kind === "build" ? "Compilación correcta" : "Firmware subido a la placa");
        return;
      }
      const line = script[i++];
      const isSuccess = line.startsWith("===");
      const isCmd = line.startsWith("$");
      setTerm((t) => [
        ...t,
        {
          id: ++idRef.current,
          text: line,
          cls: isSuccess ? "text-run font-semibold" : isCmd ? "text-solar" : line.includes("Writing at") ? "text-[#587599]" : "text-[#a9c1dd]",
        },
      ]);
      timersRef.current.push(window.setTimeout(step, isCmd ? 320 : 55 + Math.random() * 130));
    };
    timersRef.current.push(window.setTimeout(step, 250));
  };

  /* ---------- render del árbol ---------- */
  const q = filter.trim().toLowerCase();
  const matches = (p: string) => !q || p.toLowerCase().includes(q);

  const renderDir = (d: TreeDir, depth: number): React.ReactNode => {
    const openDir = q ? true : !collapsed[d.path];
    const visible =
      d.dirs.some((x) => matches(x.path)) || d.files.some((f) => matches(f.path)) || matches(d.path);
    if (!visible) return null;
    const isProject = depth === 0;
    const meta = PROJECTS.find((p) => p.id === d.name);
    return (
      <div key={d.path}>
        <button
          onClick={() => setCollapsed((c) => ({ ...c, [d.path]: q ? false : !c[d.path] }))}
          className={`group flex w-full items-center gap-1.5 rounded px-2 py-[5px] text-left font-mono transition-colors hover:bg-white/[0.05] ${
            isProject ? "font-semibold" : ""
          }`}
          style={{ paddingLeft: 8 + depth * 14 }}
        >
          <span className={`text-dim transition-transform duration-150 ${openDir ? "rotate-90" : ""}`}>{I.chev}</span>
          {isProject ? (
            <>
              <span style={{ color: meta?.accent ?? "#3fd8cf" }}>{I.chip}</span>
              <span className="text-[11.5px] text-fog">{d.name}</span>
              {meta && <span className="ml-auto text-[8.5px] text-dim">{meta.chip}</span>}
            </>
          ) : (
            <span className="text-[11px] text-mist">{d.name}</span>
          )}
        </button>
        {openDir && (
          <div>
            {d.dirs.map((x) => renderDir(x, depth + 1))}
            {d.files.filter((f) => matches(f.path)).map((f) => {
              const isActive = f.path === active;
              return (
                <button
                  key={f.path}
                  onClick={() => openFile(f.path)}
                  title={f.note}
                  className={`flex w-full items-center gap-1.5 rounded py-[4.5px] pr-2 font-mono text-[11px] transition-colors ${
                    isActive
                      ? "border-l-2 border-aqua bg-aqua/10 text-fog"
                      : "border-l-2 border-transparent text-mist hover:bg-white/[0.045] hover:text-fog"
                  }`}
                  style={{ paddingLeft: 22 + depth * 14 }}
                >
                  <FileIcon name={f.name} />
                  <span>{f.name}</span>
                  {isDirty(f.path) && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-solar" />}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const menuWords = ["Archivo", "Editar", "Selección", "Ver", "Ir", "Ejecutar", "Terminal", "Ayuda"];

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45 }}
      className="relative flex h-[calc(100vh-190px)] min-h-[620px] flex-col overflow-hidden rounded-lg border border-line shadow-[0_18px_60px_-24px_rgba(0,0,0,0.9)]"
    >
      {/* ---------- barra de menú ---------- */}
      <div className="flex items-center gap-1 border-b border-line bg-[#081425] px-3 py-1.5">
        <span className="mr-2 flex gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
        </span>
        {menuWords.map((w) => (
          <span key={w} className="cursor-default rounded px-2 py-0.5 font-body text-[11px] text-mist transition-colors hover:bg-white/[0.06] hover:text-fog">
            {w}
          </span>
        ))}
        <span className="mx-2 h-4 w-px bg-line" />
        <span className="font-mono text-[9.5px] tracking-[0.18em] text-dim uppercase">
          {projectMeta.label} · {projectMeta.chip}
        </span>
        <div className="ml-auto flex items-center gap-1.5">
          <button
            onClick={() => runScript("build")}
            disabled={!!busy}
            className="flex items-center gap-1.5 rounded border border-run/50 bg-run/10 px-3 py-1 font-mono text-[10px] font-semibold tracking-wider text-run uppercase transition-all hover:bg-run/20 hover:shadow-[0_0_12px_rgba(69,224,140,0.25)] active:scale-95 disabled:opacity-40"
          >
            {I.build} Compilar
          </button>
          <button
            onClick={() => runScript("flash")}
            disabled={!!busy}
            className="flex items-center gap-1.5 rounded border border-solar/50 bg-solar/10 px-3 py-1 font-mono text-[10px] font-semibold tracking-wider text-solar uppercase transition-all hover:bg-solar/20 hover:shadow-[0_0_12px_rgba(255,182,61,0.25)] active:scale-95 disabled:opacity-40"
          >
            {I.flash} Subir
          </button>
          <button
            onClick={() => setPanelOpen((o) => !o)}
            className={`flex items-center gap-1.5 rounded border px-3 py-1 font-mono text-[10px] font-semibold tracking-wider uppercase transition-all active:scale-95 ${
              panelOpen ? "border-aqua/50 bg-aqua/10 text-aqua" : "border-line bg-ink-900 text-dim hover:text-mist"
            }`}
          >
            {I.term} Terminal
          </button>
        </div>
      </div>

      {/* ---------- cuerpo ---------- */}
      <div className="flex min-h-0 flex-1">
        {/* barra de actividad */}
        <div className="flex w-11 flex-col items-center gap-1 border-r border-line bg-[#07111f] py-2.5">
          {[
            { ic: I.files, t: "Explorador", act: true, fn: () => {} },
            { ic: I.search, t: "Buscar archivos", act: false, fn: () => filterRef.current?.focus() },
            { ic: I.git, t: "Control de versiones", act: false, fn: () => showToast("Rama main · sin cambios pendientes") },
            { ic: I.bug, t: "Problemas", act: false, fn: () => { setPanelOpen(true); setPanelTab("problemas"); } },
            { ic: I.chip, t: "Placas ESP32", act: false, fn: () => showToast("2 placas detectadas: esp32dev · esp32-s3-devkitc-1") },
          ].map((b, i) => (
            <button
              key={i}
              title={b.t}
              onClick={b.fn}
              className={`flex h-9 w-9 items-center justify-center rounded-md border transition-all active:scale-90 ${
                b.act
                  ? "border-aqua/50 bg-aqua/12 text-aqua shadow-[0_0_10px_rgba(63,216,207,0.18)]"
                  : "border-transparent text-dim hover:bg-white/[0.05] hover:text-mist"
              }`}
            >
              {b.ic}
            </button>
          ))}
          <span className="mt-auto font-mono text-[8px] text-dim [writing-mode:vertical-rl]">v3.7.0</span>
        </div>

        {/* explorador */}
        <aside className="flex w-60 shrink-0 flex-col border-r border-line bg-[#081425] max-md:hidden">
          <div className="flex items-center justify-between px-3 pt-2.5 pb-1.5">
            <span className="font-display text-[10px] font-semibold tracking-[0.22em] text-dim uppercase">Explorador</span>
            <button onClick={newFile} title="Nuevo archivo" className="rounded p-1 text-dim transition-colors hover:bg-white/[0.06] hover:text-aqua active:scale-90">
              {I.plus}
            </button>
          </div>
          <div className="px-2.5 pb-2">
            <div className="flex items-center gap-1.5 rounded border border-line bg-ink-950/70 px-2 py-1 transition-colors focus-within:border-aqua/50">
              <span className="text-dim">{I.search}</span>
              <input
                ref={filterRef}
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filtrar archivos…"
                className="w-full bg-transparent font-mono text-[10.5px] text-fog outline-none placeholder:text-[#3d5a80]"
              />
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-3">
            {tree.map((d) => renderDir(d, 0))}
          </div>
          <div className="border-t border-line/60 px-3 py-2 font-mono text-[9px] leading-relaxed text-dim">
            <div><b className="text-mist">2 proyectos</b> · {files.length} archivos</div>
            <div>Los buffers son editables en el navegador</div>
          </div>
        </aside>

        {/* zona de editor + panel */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* pestañas */}
          <div className="flex items-end gap-0.5 overflow-x-auto border-b border-line bg-[#07111f] px-2 pt-1.5">
            {open.map((p) => {
              const name = p.split("/").pop()!;
              const on = p === active;
              return (
                <div
                  key={p}
                  onClick={() => setActive(p)}
                  className={`group relative flex shrink-0 cursor-pointer items-center gap-1.5 rounded-t-md border-x border-t px-3 py-1.5 font-mono text-[11px] transition-colors ${
                    on
                      ? "border-line bg-[#060f1d] text-fog"
                      : "border-transparent bg-transparent text-dim hover:bg-white/[0.04] hover:text-mist"
                  }`}
                >
                  <FileIcon name={name} />
                  {name}
                  {isDirty(p) && <span className="h-1.5 w-1.5 rounded-full bg-solar" />}
                  <button
                    onClick={(e) => { e.stopPropagation(); closeTab(p); }}
                    className="rounded p-0.5 text-dim opacity-0 transition-all group-hover:opacity-100 hover:bg-white/10 hover:text-alarm"
                  >
                    {I.close}
                  </button>
                  {on && <span className="absolute inset-x-0 top-0 h-[2px] rounded-t bg-aqua" />}
                </div>
              );
            })}
            <span className="ml-auto flex shrink-0 items-center gap-2 pb-1 pl-3">
              <span className="hidden font-mono text-[9px] text-dim lg:block">{active ?? "—"}</span>
              {active && (
                <button
                  onClick={copyActive}
                  title="Copiar archivo"
                  className="flex items-center gap-1 rounded border border-line px-2 py-0.5 font-mono text-[9px] tracking-wider text-mist uppercase transition-all hover:border-aqua/50 hover:text-aqua active:scale-95"
                >
                  {I.copy} Copiar
                </button>
              )}
            </span>
          </div>

          {/* editor */}
          <div className="min-h-0 flex-1">
            {active && activeFile ? (
              <Editor
                key={active}
                code={buffers[active]}
                lang={langOf(active)}
                onChange={(v) => setBuffer(active, v)}
                onCursor={(ln, col) => setCursor({ ln, col })}
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-4 bg-[#060f1d]">
                <span className="text-line">{I.chip}</span>
                <p className="font-display text-sm tracking-[0.2em] text-dim uppercase">Ningún archivo abierto</p>
                <div className="flex gap-2">
                  <button onClick={() => openFile("estacion_bombeo/README.md")} className="rounded border border-aqua/50 bg-aqua/10 px-4 py-2 font-mono text-[10.5px] text-aqua transition-all hover:bg-aqua/20 active:scale-95">
                    Abrir README estación
                  </button>
                  <button onClick={() => openFile("nodo_tanque/src/tanque_nodo.ino")} className="rounded border border-line px-4 py-2 font-mono text-[10.5px] text-mist transition-all hover:border-aqua/40 hover:text-fog active:scale-95">
                    tanque_nodo.ino
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* panel inferior */}
          {panelOpen && (
            <div className="flex h-44 shrink-0 flex-col border-t border-line bg-[#07111f]">
              <div className="flex items-center gap-1 px-2 pt-1.5 pb-0">
                {(["terminal", "problemas"] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setPanelTab(t)}
                    className={`flex items-center gap-1.5 rounded-t border-x border-t px-3 py-1 font-mono text-[10px] font-semibold tracking-wider uppercase transition-colors ${
                      panelTab === t ? "border-line bg-[#060f1d] text-aqua" : "border-transparent text-dim hover:text-mist"
                    }`}
                  >
                    {t === "terminal" ? I.term : I.bug}
                    {t}
                    {t === "problemas" && (
                      <span className="rounded-full bg-solar/20 px-1.5 text-[9px] text-solar">{PROBLEMS.length}</span>
                    )}
                  </button>
                ))}
                <div className="ml-auto flex gap-1 pb-0.5">
                  <button onClick={() => setTerm([])} className="rounded px-2 py-0.5 font-mono text-[9px] tracking-wider text-dim uppercase transition-colors hover:text-alarm">Limpiar</button>
                  <button onClick={() => setPanelOpen(false)} className="rounded p-1 text-dim transition-colors hover:text-fog">{I.close}</button>
                </div>
              </div>
              {panelTab === "terminal" ? (
                <div ref={termRef} className="term-scan min-h-0 flex-1 overflow-y-auto px-3 py-2 font-mono text-[10.5px] leading-[1.6]">
                  {term.map((l) => (
                    <div key={l.id} className={`whitespace-pre-wrap ${l.cls}`}>{l.text || " "}</div>
                  ))}
                  {busy && <div className="blink text-aqua">▊</div>}
                </div>
              ) : (
                <div className="min-h-0 flex-1 overflow-y-auto px-2 py-1.5">
                  {PROBLEMS.map((p, i) => (
                    <button
                      key={i}
                      onClick={() => openFile(p.file)}
                      className="flex w-full items-start gap-2 rounded px-2 py-1.5 text-left font-mono text-[10.5px] transition-colors hover:bg-white/[0.05]"
                    >
                      <span className={p.sev === "warn" ? "text-solar" : "text-aqua"}>{p.sev === "warn" ? "▲" : "ℹ"}</span>
                      <span className="text-[#a9c1dd]">{p.msg}</span>
                      <span className="ml-auto shrink-0 text-dim">
                        {p.file.split("/").pop()}:{p.line}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ---------- barra de estado ---------- */}
      <div className="flex items-center gap-4 border-t border-line bg-[#0a1a30] px-3 py-1 font-mono text-[9.5px] text-mist">
        <span className="flex items-center gap-1.5">
          <span className="text-dim">{I.git}</span> main{files.some((f) => isDirty(f.path)) && <b className="text-solar">*</b>}
        </span>
        <span className="flex items-center gap-1">
          <span className="text-solar">▲ {PROBLEMS.filter((p) => p.sev === "warn").length}</span>
          <span className="text-aqua">ℹ {PROBLEMS.filter((p) => p.sev === "info").length}</span>
        </span>
        {busy ? (
          <span className="led-fast font-semibold text-aqua">
            {busy === "build" ? "Compilando…" : "Escribiendo en flash…"}
          </span>
        ) : (
          <span className="text-dim">inactivo</span>
        )}
        <span className="ml-auto hidden sm:block">Ln {cursor.ln}, Col {cursor.col}</span>
        <span className="hidden md:block">Espacios: 4</span>
        <span className="hidden md:block">UTF-8</span>
        <span className="hidden sm:block">LF</span>
        <span className="rounded border border-line bg-ink-950/60 px-1.5 py-px text-aqua">
          {active ? LANG_LABEL[langOf(active)] : "—"}
        </span>
        <span className="flex items-center gap-1.5 font-semibold text-fog">
          <span className="led-pulse h-1.5 w-1.5 rounded-full bg-run" />
          INVT-SCADA IDE
        </span>
      </div>

      {/* ---------- toast ---------- */}
      {toast && (
        <div key={toast.id} className="alert-in absolute right-6 bottom-10 z-50 flex items-center gap-2 rounded-md border border-aqua/50 bg-ink-900/95 px-4 py-2.5 font-mono text-[11px] text-aqua shadow-[0_8px_30px_rgba(0,0,0,0.5),0_0_18px_rgba(63,216,207,0.15)]">
          <span className="led-pulse h-1.5 w-1.5 rounded-full bg-aqua" />
          {toast.text}
        </div>
      )}
    </motion.div>
  );
}
