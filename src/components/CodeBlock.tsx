import { useMemo, useState } from "react";

const KEYWORDS = new Set([
  "void", "int", "float", "double", "char", "bool", "uint8_t", "uint16_t",
  "uint32_t", "int8_t", "int16_t", "int32_t", "int64_t", "size_t", "static",
  "const", "volatile", "struct", "typedef", "enum", "union", "if", "else",
  "for", "while", "do", "switch", "case", "default", "break", "continue",
  "return", "true", "false", "NULL", "nullptr", "this", "new", "delete",
  "include", "define", "ifdef", "ifndef", "endif", "elif", "pragma",
  "unsigned", "signed", "long", "short", "auto", "extern", "sizeof", "class",
  "public", "private", "TaskHandle_t", "QueueHandle_t", "esp_err_t",
]);

const CLASS_COLOR: Record<string, string> = {
  cm: "#5b7a99", // comentario
  st: "#8ce8b0", // string
  pp: "#ffb63d", // preprocesador
  nu: "#ff9e64", // número
  kw: "#5fc9ff", // palabra clave
  id: "#dce9f8", // identificador
  tx: "#93aecb", // símbolo
};

function tokenizeLine(line: string): { t: string; c: string }[] {
  const out: { t: string; c: string }[] = [];
  let i = 0;
  while (i < line.length) {
    const rest = line.slice(i);
    let m = rest.match(/^\/\/.*/);
    if (m) { out.push({ t: m[0], c: "cm" }); i += m[0].length; continue; }
    m = rest.match(/^"(?:[^"\\]|\\.)*"?/);
    if (m) { out.push({ t: m[0], c: "st" }); i += m[0].length; continue; }
    m = rest.match(/^'(?:[^'\\]|\\.)'?/);
    if (m) { out.push({ t: m[0], c: "st" }); i += m[0].length; continue; }
    m = rest.match(/^#[a-zA-Z]+/);
    if (m) { out.push({ t: m[0], c: "pp" }); i += m[0].length; continue; }
    m = rest.match(/^\d[\w.]*(?:UL|ULL|U|L|f|F)?/);
    if (m) { out.push({ t: m[0], c: "nu" }); i += m[0].length; continue; }
    m = rest.match(/^[A-Za-z_][A-Za-z0-9_]*/);
    if (m) { out.push({ t: m[0], c: KEYWORDS.has(m[0]) ? "kw" : "id" }); i += m[0].length; continue; }
    out.push({ t: rest[0], c: "tx" });
    i += 1;
  }
  return out;
}

interface Props {
  filename: string;
  language: string;
  code: string;
  accent?: string;
  defaultOpen?: boolean;
}

export default function CodeBlock({ filename, language, code, accent = "#3fd8cf", defaultOpen = false }: Props) {
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(defaultOpen);

  const lines = useMemo(() => code.replace(/\n$/, "").split("\n"), [code]);
  const tokens = useMemo(() => lines.map(tokenizeLine), [lines]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* portapapeles no disponible */
    }
  };

  return (
    <div className="overflow-hidden rounded-lg border border-line bg-[#040b16] transition-colors hover:border-linebright">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-3 border-b border-line/70 bg-ink-950/70 px-3.5 py-2.5 text-left transition-colors hover:bg-ink-900"
      >
        <span
          className="flex h-5 w-5 items-center justify-center rounded-[4px] border font-mono text-[10px] font-bold"
          style={{ color: accent, borderColor: `${accent}55`, background: `${accent}14` }}
        >
          {"{}"}
        </span>
        <span className="flex-1 truncate font-mono text-[12px] font-semibold text-fog">{filename}</span>
        <span className="rounded border border-line px-1.5 py-0.5 font-mono text-[8.5px] uppercase tracking-widest text-mist">
          {language}
        </span>
        <span className="font-mono text-[9px] text-dim">{lines.length} líneas</span>
        <span
          onClick={(e) => e.stopPropagation()}
          className="cursor-default"
        >
          <span
            role="button"
            tabIndex={0}
            onClick={copy}
            onKeyDown={(e) => e.key === "Enter" && copy()}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded border px-2 py-1 font-mono text-[9px] font-semibold tracking-wider uppercase transition-all active:scale-95 ${
              copied
                ? "border-run/60 bg-run/15 text-run"
                : "border-line bg-ink-900 text-mist hover:text-fog"
            }`}
          >
            {copied ? "✓ copiado" : "copiar"}
          </span>
        </span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#587599" strokeWidth="2.5"
          strokeLinecap="round" strokeLinejoin="round"
          className={`shrink-0 transition-transform duration-300 ${open ? "rotate-180" : ""}`}
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div className="max-h-[520px] overflow-auto">
          <pre className="min-w-max py-3 font-mono text-[11.5px] leading-[1.6]">
            {tokens.map((lineTokens, li) => (
              <div key={li} className="flex hover:bg-white/[0.025]">
                <span className="sticky left-0 w-11 shrink-0 select-none border-r border-line/40 bg-[#040b16] pr-3 text-right text-[10px] leading-[1.85] text-[#2e4d73]">
                  {li + 1}
                </span>
                <code className="whitespace-pre pl-4 pr-6">
                  {lineTokens.length === 0
                    ? " "
                    : lineTokens.map((tk, ti) => (
                        <span key={ti} style={{ color: CLASS_COLOR[tk.c] }}>{tk.t}</span>
                      ))}
                </code>
              </div>
            ))}
          </pre>
        </div>
      )}
    </div>
  );
}
