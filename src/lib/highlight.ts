/* Resaltado de sintaxis ligero para C/C++, INI, Markdown y CMake */

export type Lang = "c" | "ini" | "md" | "cmake";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const span = (cls: string, text: string) =>
  `<span class="hl-${cls}">${esc(text)}</span>`;

/* ---------------- C / C++ / Arduino ---------------- */

const C_RE =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(^[ \t]*#[ \t]*\w+[^\n]*)|\b(0x[0-9A-Fa-f]+[ULul]*|\d+(?:\.\d+)?[fFuUlL]*)\b|\b(void|const|static|struct|union|if|else|for|while|return|switch|case|break|continue|sizeof|typedef|enum|default|do|goto|extern|volatile|register)\b|\b(true|false|NULL|ESP_OK|ESP_FAIL|portMAX_DELAY|pdMS_TO_TICKS|pdTRUE|pdFALSE)\b|\b(int|uint8_t|uint16_t|uint32_t|uint64_t|int8_t|int16_t|int32_t|float|double|char|bool|size_t|esp_err_t|TaskHandle_t|TickType_t|SemaphoreHandle_t|time_t|unsigned|long|short|signed)\b|([A-Za-z_]\w*)(?=\s*\()/gm;

function hlC(src: string): string {
  let out = "";
  let last = 0;
  C_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = C_RE.exec(src))) {
    out += esc(src.slice(last, m.index));
    const t = m[0];
    if (m[1]) out += span("com", t);
    else if (m[2]) out += span("str", t);
    else if (m[3]) out += span("prep", t);
    else if (m[4]) out += span("num", t);
    else if (m[5]) out += span("kw", t);
    else if (m[6]) out += span("const", t);
    else if (m[7]) out += span("type", t);
    else out += span("fn", t);
    last = m.index + t.length;
  }
  return out + esc(src.slice(last));
}

/* ---------------- INI / sdkconfig / platformio ---------------- */

function hlIni(src: string): string {
  return src
    .split("\n")
    .map((line) => {
      const t = line.trim();
      if (t.startsWith(";") || t.startsWith("#")) return span("com", line);
      if (t.startsWith("[")) return span("sec", line);
      const eq = line.indexOf("=");
      if (eq > 0) {
        return (
          span("key", line.slice(0, eq)) +
          esc("=") +
          line
            .slice(eq + 1)
            .replace(/\b(\d[\d.]*[KkMm]?)\b/g, (_a, n) => span("num", n))
        );
      }
      return esc(line);
    })
    .join("\n");
}

/* ---------------- Markdown ---------------- */

function hlMd(src: string): string {
  let fence = false;
  return src
    .split("\n")
    .map((line) => {
      const t = line.trim();
      if (t.startsWith("```")) {
        fence = !fence;
        return span("fence", line);
      }
      if (fence) return span("code", line);
      if (/^#{1,6}\s/.test(t)) return span("mdh", line);
      let out = esc(line);
      out = out.replace(
        /`([^`]+)`/g,
        (_a, c) => `<span class="hl-code">\`${c}\`</span>`
      );
      out = out.replace(
        /\*\*([^*]+)\*\*/g,
        (_a, c) => `<span class="hl-mdb">**${c}**</span>`
      );
      out = out.replace(
        /\[([^\]]+)\]\(([^)]+)\)/g,
        (_a, txt, url) =>
          `<span class="hl-link">[${txt}](${url})</span>`
      );
      out = out.replace(
        /^(\s*)([-*])(\s)/,
        (_a, ws, b, sp) => `${esc(ws)}${span("bul", b)}${sp}`
      );
      return out;
    })
    .join("\n");
}

/* ---------------- CMake ---------------- */

const CMAKE_CMDS =
  "cmake_minimum_required|project|include|add_executable|target_sources|target_include_directories|target_link_libraries|idf_component_register|set|message|option|find_package|file|add_subdirectory";

function hlCmake(src: string): string {
  return src
    .split("\n")
    .map((line) => {
      const t = line.trim();
      if (t.startsWith("#")) return span("com", line);
      let out = esc(line);
      out = out.replace(new RegExp(`\\b(${CMAKE_CMDS})\\b`, "g"), (_a, c) => span("cmd", c));
      out = out.replace(/(\$\{[^}]*\})/g, (_a, v) => span("var", v));
      out = out.replace(/("[^"]*")/g, (_a, s) => span("str", s));
      return out;
    })
    .join("\n");
}

export function langOf(path: string): Lang {
  const n = path.toLowerCase();
  if (n.endsWith(".md")) return "md";
  if (n.endsWith(".ini") || n.endsWith(".defaults") || n.endsWith("sdkconfig")) return "ini";
  if (n.includes("cmakelists") || n.endsWith(".cmake")) return "cmake";
  return "c";
}

export function highlight(code: string, lang: Lang): string {
  switch (lang) {
    case "ini":
      return hlIni(code);
    case "md":
      return hlMd(code);
    case "cmake":
      return hlCmake(code);
    default:
      return hlC(code);
  }
}

export const LANG_LABEL: Record<Lang, string> = {
  c: "C / C++",
  ini: "INI",
  md: "Markdown",
  cmake: "CMake",
};
