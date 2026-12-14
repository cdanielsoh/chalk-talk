// The story, read from the deck spec alone: an outline to review before anything is drawn, and a
// lint for the things a deck without speaker notes has to carry on the slide.
//
// Checks that always run: structure (titles, takeaways, frame lines, steps), the argument map
// (brief.argument and each slide's `point`), text that won't fit its box (titles against the
// template's own title boxes when they're known), identifiers in slide text, and metric numbers in a
// takeaway that aren't in the slide's chart. The user's writing rules (dashes, arrows, colons,
// register, ...) run when a style file lists them in a ```lint block (see parseRules).

// Slide text boxes (the builder's defaults, lib/slides/build.py STYLE), in slide pixels: 1 pt = 2 px
// on the 1920-wide canvas. options.style overrides them, as it does in the builder.
export const STYLE = {
  steps: { x: 89, y: 158, w: 1714, size: 14 },
  desc: { x: 89, y: 209, w: 1714, size: 13 },
  takeaway: { x: 99, y: 870, w: 1719, size: 18 },
  source: { x: 709, y: 991, w: 1128, size: 11 },
  agenda: { x: 99, y: 270, w: 1700, h: 580, size: 24 },
};
const INSET = 29; // a text box's left and right insets together (0.1 in each)
const boxesOf = (style = {}) => {
  const st = (k) => ({ ...STYLE[k], ...(style[k] ?? {}) });
  const b = (k) => ({ w: st(k).w - INSET, pt: st(k).size });
  return { takeaway: b("takeaway"), limit: b("takeaway"), desc: b("desc"), steps: b("steps"), source: b("source"), takeawayY: st("takeaway").y };
};
const WIDE = /[ᄀ-ᇿ㄰-㆏가-힣　-鿿＀-￯]/;

// A rough single-line width: CJK and Hangul are about 1 em, Latin about 0.55 em, plus 5% for bold
// and wider fonts. Errs on the long side, so a warning means a real risk of wrapping.
export const width = (s, pt) => [...s].reduce((w, ch) => w + (WIDE.test(ch) ? 1 : ch === " " ? 0.3 : 0.57), 0) * pt * 2 * 1.05;

// The lines a text wraps to in a width, breaking at spaces as PowerPoint does for Korean and English
// (explicit "\n" breaks first). A word wider than the line stays whole.
const glued = (para) => para.split(" ").reduce((out, w) => {
  if (out.length && /^[\d.,~%]+[a-z%가-힣]{0,2}$/i.test(w) && w.length <= 6) out[out.length - 1] += ` ${w}`;
  else out.push(w);
  return out;
}, []);

export function wrap(text, pt, w) {
  const out = [];
  for (const para of String(text).split("\n")) {
    let line = "";
    for (const word of glued(para)) {
      const next = line ? `${line} ${word}` : word;
      if (line && width(next, pt) > w) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}
// 95% of the inner width: viewers differ (LibreOffice spaces Hangul from Latin), so a line within 5%
// of the edge counts as wrapping.
const inner = (b) => Math.max(1, (b.w - 2 * (b.inset ?? 0)) * 0.95);
const linesNeeded = (text, b) => wrap(text, b.pt, inner(b)).length;
const linesHeld = (b) => Math.max(1, Math.floor(b.h / (b.pt * 2 * 1.1)));

// tables with fit: true: the largest font, from the table's own down to 12 pt, at which it fits h.
export function fitFont(t, font = 16) {
  for (let f = t.font ?? font; f >= 12; f -= 1) if (tableHeight({ ...t, font: f }) <= t.h + 0.5) return f;
  return 12;
}

// The height a native table takes (lib/slides/build.py): rows share the box's height, and a row
// grows to fit its tallest cell (12 px margins left and right, 6 px top and bottom).
// Cells that wrap with one short word alone on the last line ("약 2~3 / 주").
export function tableCellWarnings(t, font = 16) {
  const rows = [...(t.header ? [t.header] : []), ...(t.rows ?? [])];
  if (!rows.length || !t.w) return [];
  const ncols = rows[0].length;
  const widths = t.widths ?? Array(ncols).fill(1);
  const total = widths.reduce((a, b) => a + b, 0);
  const pt = t.font ?? font;
  const out = [];
  for (const row of rows) {
    row.forEach((cell, c) => {
      const text = String(cell ?? "");
      if (text.includes("\n")) return;
      const room = ((t.w * widths[c]) / total - 24) * 0.95;
      const lines = wrap(text, pt, room);
      const last = lines[lines.length - 1];
      if (lines.length > 1 && !last.includes(" ") && width(last, pt) < 0.3 * room) out.push(`table "${t.name}": the cell "${short(text, 24)}" wraps with "${last}" alone: widen the column (widths), shorten it, or break it with \\n`);
    });
  }
  return out;
}

// A chart on one outline line per series: the values the audience sees.
const chartLine = (c) => {
  const cats = (c.categories ?? []).map(flat);
  return (c.series ?? []).map((x) => `chart ${c.label ?? c.name ?? c.slot}${c.series.length > 1 ? ` · ${x.name}` : ""}: ${cats.map((k, i) => `${k} ${x.values?.[i] ?? "–"}`).join(", ")}`);
};
export const chartLines = (s) => (s.charts ?? []).flatMap(chartLine);

export function tableHeight(t, font = 16) {
  const header = t.header ? [t.header] : [];
  const rows = [...header, ...(t.rows ?? [])];
  if (!rows.length) return 0;
  const ncols = rows[0].length;
  const widths = t.widths ?? Array(ncols).fill(1);
  const total = widths.reduce((a, b) => a + b, 0);
  const pt = t.font ?? font;
  const min = (t.h ?? 0) / rows.length;
  return rows.reduce((sum, row) => {
    const lines = Math.max(...row.map((cell, c) => wrap(String(cell ?? ""), pt, (t.w * widths[c]) / total - 24).length));
    return sum + Math.max(min, lines * pt * 2 * 1.2 + 12);
  }, 0);
}

// Sentence endings in Korean: plain (…다) and polite (…니다, …요).
const ending = (s) => {
  const t = s.trim().replace(/[.!?。…"'”’)\]]+$/, "");
  if (/(니다|니까|요)$/.test(t)) return "polite";
  if (/다$/.test(t)) return "plain";
  if (/(나|냐|니|는가|은가|인가|을까|ㄹ까)$/.test(t)) return "plain-question";
  return null;
};

const count = (s) => (s.kind === "scene" ? (s.frames?.length ?? 1) : 1);
const CONTENT = new Set(["scene", "slide"]);
const ROLE = { scene: "content", slide: "content", section: "section", cover: "cover", agenda: "agenda", closing: "closing" };
const flat = (t) => (t ?? "").replace(/\s*\n\s*/g, " ");
const short = (t, n = 40) => (flat(t).length > n ? `${flat(t).slice(0, n)}…` : flat(t));
const points = (s) => (s.point === undefined ? [] : [s.point].flat());

const kindOf = (s) =>
  s.kind === "scene" ? `scene ×${count(s)}` : s.kind === "slide" ? (s.charts?.length ? "results" : s.tables?.length ? "table" : s.draw ? "diagram" : "text") : s.kind === "section" && s.sub ? "section, sub" : s.kind;

// The text a slide hands its drawing through params (panel lines, labels): every string in it.
// Ids, keys and colour codes ("slip", "sonnet", "#adb5bd") aren't slide words.
const notWords = (t) => /^#?[0-9a-f]{3,8}$/i.test(t) || /^[a-z][a-z0-9_-]*$/.test(t);
const paramText = (p) => (typeof p === "string" ? (notWords(p) ? [] : [flat(p)]) : Array.isArray(p) ? p.flatMap(paramText) : p && typeof p === "object" ? Object.values(p).flatMap(paramText) : []);

// Agenda items: the section titles, in order.
export const agendaItems = (slides) => slides.filter((s) => s.kind === "section" && !s.sub).map((s) => flat(s.title));

// blind: leave out the brief and the argument map, for the read-through test (the reader has to find
// the ask from the slides alone).
export function outline(slides, brief, { blind = false } = {}) {
  const lines = [];
  const claims = brief?.argument ?? [];
  if (brief && !blind) {
    const head = [brief.title, brief.audience && `for ${brief.audience}`, brief.ask && `asks: ${brief.ask}`].filter(Boolean).join(" · ");
    if (head) lines.push(head);
    if (claims.length) {
      const at = claims.map(() => []);
      let n = 1;
      for (const s of slides) {
        for (const p of points(s)) if (at[p - 1]) at[p - 1].push(n);
        n += count(s);
      }
      lines.push("argument:");
      claims.forEach((c, i) => lines.push(`  ${i + 1}. ${c}  [${at[i].length ? `slides ${at[i].join(", ")}` : "no slides"}]`));
    }
    lines.push("");
  }
  let n = 1;
  for (const s of slides) {
    const k = count(s);
    const num = k > 1 ? `${n}–${n + k - 1}` : `${n}`;
    const tag = !blind && points(s).length ? ` p${points(s).join(",")}` : "";
    lines.push(`${num.padStart(5)}  [${kindOf(s)}${tag}] ${flat(s.title) || "(no title)"}`);
    const pad = " ".repeat(9);
    if (s.subtitle) lines.push(`${pad}${flat(s.subtitle)}`);
    if (s.kind === "agenda") agendaItems(slides).forEach((t, i) => lines.push(`${pad}${String(i + 1).padStart(2, "0")}  ${t}`));
    if (s.steps) lines.push(`${pad}${s.steps.join(" › ")}`);
    (s.frames ?? []).forEach((f, i) => lines.push(`${pad}${i + 1}. ${f}`));
    for (const c of chartLines(s)) lines.push(`${pad}${c}`);
    const said = paramText(s.params);
    if (said.length) lines.push(`${pad}drawn: ${said.join(" / ")}`);
    for (const t of s.tables ?? []) {
      if (t.header) lines.push(`${pad}| ${t.header.map(flat).join(" | ")} |`);
      for (const r of t.rows ?? []) lines.push(`${pad}| ${r.map((c) => flat(String(c ?? ""))).join(" | ")} |`);
    }
    if (s.takeaway) lines.push(`${pad}→ ${s.takeaway}`);
    if (s.limit) lines.push(`${pad}! ${s.limit}`);
    if (s.source) lines.push(`${pad}source: ${s.source}`);
    n += k;
  }
  lines.push(`${n - 1} slides`);
  return lines.join("\n");
}

// ---- Writing rules ---------------------------------------------------------------------------

// Rules a style file can turn on in a ```lint block, one per line: `no-clause-dashes`,
// `register polite`. A leading `-` turns a rule off (`-identifiers`).
export const RULES = {
  identifiers: "code identifiers (snake_case, camelCase, file names, item ids like Q042, option codes like H2) in slide text",
  "no-clause-dashes": "no en or em dashes (or a spaced hyphen) between clauses",
  "no-arrows": "no arrows (→, ->) in sentences",
  "no-semicolons": "no semicolons",
  "no-title-colons": "no colons in titles",
  "tilde-ranges": "numeric ranges with a tilde (0.42~0.89), not a dash",
  "few-parens": "no parentheses in titles, at most one pair in a line",
  "short-dot-lists": "middle dots only for a list of two or three",
  "no-translationese": "no piled-up ~에 대해, ~를 통해, ~에 의해 (Korean)",
  register: "one register for titles, takeaways and frame lines: `register polite` or `register plain` (Korean)",
  placeholders: "stand-in labels (조각 1, 값 A, 문서 2, chunk 1, TBD) where a real name or value belongs",
  prefer: "a term over its paraphrases: `prefer 메타데이터 over 꼬리표|태그` (one line per term)",
};
export const DEFAULT_RULES = { identifiers: true, placeholders: true };

export function parseRules(texts) {
  const rules = { ...DEFAULT_RULES };
  for (const text of texts) {
    for (const block of text.matchAll(/```lint\n([\s\S]*?)```/g)) {
      for (const raw of block[1].split("\n")) {
        const line = raw.replace(/#.*/, "").trim();
        if (!line) continue;
        const [name, arg] = line.split(/\s+/);
        const off = name.startsWith("-");
        const key = name.replace(/^-/, "");
        if (!RULES[key]) throw new Error(`style lint block: unknown rule "${key}" (${Object.keys(RULES).join(", ")})`);
        if (key === "prefer") {
          const m = line.match(/^prefer\s+(.+?)\s+over\s+(.+)$/);
          if (!m) throw new Error(`style lint block: "${line}": write prefer <term> over <paraphrase>|<paraphrase>`);
          (rules.prefer ||= []).push({ term: m[1], avoid: m[2].split("|").map((a) => a.trim()).filter(Boolean) });
          continue;
        }
        rules[key] = off ? false : (arg ?? true);
      }
    }
  }
  return rules;
}

const AWS_CODES = new Set(["S3", "C5", "M5", "R5", "T3", "T4", "G5", "P4", "P5", "X2"]);
const IDENT = [
  [/`[^`]+`/, "code in backticks"],
  [/\b[a-z][a-z0-9]*_[a-z0-9_]+\b/, "snake_case"],
  [/\b[a-z]+[A-Z][a-zA-Z]*\b/, "camelCase"],
  [/\b\w+\(\)/, "a function call"],
  [/\b[\w-]+\.(md|py|json|ts|js|mjs|yaml|yml|csv|txt|sh)\b/, "a file name"],
  [/\b[A-Z]{1,3}\d{3,}\b/, "an item id"],
];
const OPTION_CODE = /\b([A-Z]\d)\b/g;
// "조각 1", "값 A", "문서 2/3", "chunk 1", "Doc B", "TBD": a numbered or lettered generic noun, not a count.
// The space is required ("문서가" is a particle, not "문서 가"), and a count isn't a label ("문서 4,292개").
const PLACEHOLDER = /(?:^|[\s(])(?:조각|문서|기록|값|항목|청크|레코드|카드|chunk|doc(?:ument)?|record|item|value)\s(?:[0-9]{1,2}|[A-D가나다라])(?:\s?\/\s?\d+)?(?![0-9A-Za-z가-힣%,.])|\b(?:TBD|TODO|lorem|placeholder|XXX)\b/i;
const TRANSLATIONESE = /(에 대해|에 대한|에 대하여|[을를] 통해|[을를] 통한|에 있어서?|[으]?로 인해|에 의해|에 의한|에 관해|에 관한)/g;

// One line of slide text against the active rules. field: title, takeaway, limit, frame, steps, ...
function writing(text, field, rules, locale) {
  const out = [];
  const t = flat(text);
  if (rules.identifiers) {
    for (const [re, what] of IDENT) {
      const m = t.match(re);
      if (m) {
        out.push(`${what} "${m[0]}": say it in the audience's words`);
        break;
      }
    }
    const codes = [...t.matchAll(OPTION_CODE)].map((m) => m[1]).filter((c) => !AWS_CODES.has(c));
    if (codes.length) out.push(`option code "${codes[0]}": name the option ("hybrid search", not "H2"); codes belong in chart labels and sources`);
  }
  if (rules["no-clause-dashes"] && /\s[–—-]\s|—|\s[–—]|[–—]\s/.test(t)) out.push("a dash between clauses: make it one sentence, or two");
  if (rules["no-arrows"] && /→|←|⇒|⟶|↔|->/.test(t)) out.push("an arrow in a sentence: write the verb");
  if (rules["no-semicolons"] && t.includes(";")) out.push("a semicolon");
  if (rules["no-title-colons"] && (field === "title" || field === "heading") && /:(?!\d)/.test(t)) out.push("a colon in a title");
  if (rules["tilde-ranges"] && /\d(?:\.\d+)?\s*[–—]\s*\d|\d\.\d+-\d/.test(t)) out.push("a numeric range with a dash: use a tilde (0.42~0.89)");
  if (rules["few-parens"]) {
    const n = (t.match(/[(（]/g) ?? []).length;
    const isTitle = field === "title" || field === "heading";
    if ((isTitle && n) || n > 1) out.push(isTitle ? "parentheses in a title" : `${n} parentheses in one line: write a plain sentence`);
  }
  if (rules["short-dot-lists"] && (t.match(/·/g) ?? []).length >= 3) out.push("a list of four or more strung with middle dots: write a sentence, or show it");
  if (rules["no-translationese"] && locale === "ko") {
    const found = t.match(TRANSLATIONESE) ?? [];
    if (found.length >= 2 || ((field === "title" || field === "heading") && found.length)) out.push(`translationese (${found.join(", ")}): say it the way you would in a talk`);
  }
  if (rules.placeholders) {
    const m = t.match(PLACEHOLDER);
    if (m) out.push(`"${m[0].trim()}" is a stand-in: use the real name or value from the material (the values sheet), or say what kind of thing it is`);
  }
  for (const { term, avoid } of rules.prefer || []) {
    const hit = avoid.find((a) => t.includes(a));
    if (hit) out.push(`"${hit}": the style says ${term}`);
  }
  // The deck's glossary: the material's word on the left, the presenter's on the right.
  for (const [from, to] of Object.entries(rules.glossary || {})) {
    const latin = /^[\x00-\x7f]+$/.test(from);
    const re = latin ? new RegExp(`(?<![A-Za-z0-9_])${from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z0-9_])`, "i") : null;
    if (latin ? re.test(t) : t.includes(from)) out.push(`"${from}": the glossary says ${to}`);
  }
  if (rules.register && locale === "ko" && ["title", "takeaway", "limit", "frame", "heading"].includes(field)) {
    const e = ending(t);
    const ok = e === rules.register || (e === "plain-question" && rules.register === "plain");
    if (e && !ok) out.push(`${e === "plain-question" ? "a plain question" : `${e} register`} ("…${t.slice(-6)}"); the style says ${rules.register}${e === "plain-question" ? ` (ask it without a register: "무엇이 차이를 만드는지")` : ""}`);
  }
  return out;
}

// The Writing rules that apply to the text inside drawings and table cells: labels and short notes,
// so not the title, register, parenthesis or identifier rules (a real file name belongs in a scene).
export function drawingLint(texts, rules, locale) {
  const r = { ...rules, identifiers: false, register: false, "few-parens": false, "no-title-colons": false };
  const out = [];
  for (const text of new Set(texts.map((t) => flat(t)).filter((t) => t && !/^[–—-]$/.test(t.trim())))) {
    for (const msg of writing(text, "drawing", r, locale)) out.push(`"${short(text, 36)}": ${msg}`);
  }
  return out;
}

// ---- Numbers ---------------------------------------------------------------------------------

// Metric-like numbers (0.xx, 1.0): versions like "Sonnet 5.5" and counts aren't checked.
// Money and quantities with a unit ($0.31, 0.5초, 0.8배) aren't metrics either.
const METRIC = /(?<![\d.$₩€£¥])(0\.\d{1,3}|1\.0{1,3})(?![\d.]|\s?(?:%|초|분|시간|배|원|달러|ms|s\b|x\b|×))/g;

function chartNumbers(s) {
  const vals = [];
  const names = [];
  for (const c of s.charts ?? []) {
    for (const ser of c.series ?? []) {
      names.push(ser.name ?? "");
      for (const v of [...(ser.values ?? []), ...(ser.low ?? []), ...(ser.high ?? [])]) if (typeof v === "number") vals.push(v);
    }
    names.push(...(c.categories ?? []));
  }
  for (const t of s.tables ?? []) for (const cell of [...(t.header ?? []), ...(t.rows ?? []).flat()]) names.push(String(cell ?? ""));
  return { vals, names: names.join(" ") };
}

// A chart whose values are all about the same height says nothing a bar can show: near-ceiling
// scores (148/148, 1.00, 0.99, 0.98) read better as numbers.
function flatCharts(s) {
  const out = [];
  for (const c of s.charts ?? []) {
    const v = (c.series ?? []).flatMap((x) => x.values ?? []).filter((x) => typeof x === "number");
    if (v.length < 3 || c.log) continue;
    const max = Math.max(...v);
    const min = Math.min(...v);
    const top = c.max ?? max;
    // Flat and at the ceiling: bars that all reach the top. (Flat in the middle can be the point: parity.)
    if (max > 0 && (max - min) / max < 0.08 && min >= 0.95 * top) out.push(`chart "${c.name}": every value is at the ceiling (${min}~${max}), so the bars all look full: show the numbers as tiles or a table`);
  }
  return out;
}

// Metric numbers in a table that no results slide in the deck shows (a derived figure says so).
const DERIVED = /유도|추정|계산|derived|estimate|est\./i;
function tableNumbers(s, deckValues) {
  const out = [];
  for (const t of s.tables ?? []) {
    for (const row of t.rows ?? []) {
      for (const cell of row) {
        const text = String(cell ?? "");
        if (DERIVED.test(text)) continue;
        for (const m of text.matchAll(METRIC)) {
          const x = Number(m[1]);
          const dp = (m[1].split(".")[1] ?? "").length;
          if (!deckValues.some((v) => Math.abs(v - x) <= 0.5 * 10 ** -dp + 1e-9)) {
            out.push(`table "${t.name}": ${m[1]} ("${short(text, 30)}") is on no results slide: show it in a chart first, or mark it derived`);
          }
        }
      }
    }
  }
  return out;
}

function numbersCheck(s) {
  if (!s.charts?.length) return [];
  const { vals, names } = chartNumbers(s);
  const out = [];
  for (const [field, text] of [["title", s.title], ["takeaway", s.takeaway], ["limit", s.limit]]) {
    for (const m of flat(text).matchAll(METRIC)) {
      const x = Number(m[1]);
      const dp = (m[1].split(".")[1] ?? "").length;
      const near = (v) => Math.abs(v - x) <= 0.5 * 10 ** -dp + 1e-9;
      if (names.includes(m[1])) continue;
      if (vals.some(near)) continue;
      // A difference of two shown values, allowing for their rounding (0.81 − 0.62 may be stated as 0.20).
      if (vals.some((a) => vals.some((b) => Math.abs(Math.abs(a - b) - x) <= 0.5 * 10 ** -dp + 0.01 + 1e-9))) continue;
      out.push(`${m[1]} in the ${field} isn't in this slide's chart (nor a difference of two of its values): check it's the same measurement, or show it`);
    }
  }
  return out;
}

// ---- The lint --------------------------------------------------------------------------------

// boxes: from `build.py boxes`, per role the template's title (and subtitle, placeholders) in slide
// pixels with font sizes. rules: from parseRules. Returns warning strings.
export function storyLint(slides, { brief, locale, boxes = null, rules: given = DEFAULT_RULES, style = {}, notes = [] } = {}) {
  const w = [];
  const BOX = boxesOf(style);
  const rules = brief?.glossary ? { ...given, glossary: brief.glossary } : given;
  const parts = agendaItems(slides);
  if (slides.some((s) => s.kind === "agenda") && parts.length > 5) {
    w.push(`the agenda lists ${parts.length} parts: group the chapters into at most five, each named by the question it answers, and mark the dividers inside a part with { sub: true }`);
  }
  const total = slides.reduce((a, s) => a + count(s), 0);
  if (brief?.length && total > brief.length) {
    // An overrun the user's own rules force (a divider per option) is accepted with a reason, up to 10%.
    if (brief.over && total <= Math.ceil(brief.length * 1.1)) notes.push(`${total} slides against the brief's ${brief.length}, accepted: ${brief.over}`);
    else w.push(`${total} slides, over the brief's ${brief.length}: cut side investigations and trim inside chapters (the current state, scene frames) before drawing; never an option's chapter; fold side results into panels.${brief.over ? " brief.over accepts up to 10% over" : " If the user's own rules force it, say why in brief.over (up to 10% over)"}`);
  }
  // The chapter of each option: the slides after the divider that names it, up to the next divider.
  const chapterOf = (name) => {
    const at = slides.findIndex((s) => s.kind === "section" && flat(s.title).toLowerCase().includes(String(name).toLowerCase()));
    if (at < 0) return null;
    const end = slides.findIndex((s, i) => i > at && s.kind === "section");
    return slides.slice(at + 1, end < 0 ? undefined : end);
  };
  const frames = (ch) => (ch ?? []).filter((s) => s.kind === "scene").reduce((a, s) => a + count(s), 0);
  if (brief?.winner) {
    const mine = frames(chapterOf(brief.winner));
    // Against the other options' chapters only: the opening and the fix have their own needs.
    const others = (brief.options ?? []).filter((o) => String(o).toLowerCase() !== String(brief.winner).toLowerCase()).map((o) => [o, frames(chapterOf(o))]);
    const bigger = others.filter(([, n]) => n > mine);
    if (mine < 4) w.push(`the winner's chapter ("${brief.winner}") has ${mine} scene frames: its mechanism is the one the audience must understand, give it at least four`);
    if (bigger.length) w.push(`"${bigger[0][0]}" has more scene frames (${bigger[0][1]}) than the winner's chapter (${mine}): spend the frames on the winner`);
  }
  // Every option the deck weighs gets a chapter: a divider naming it, then how it works and its result.
  for (const opt of brief?.options ?? []) {
    const name = String(opt).toLowerCase();
    const at = slides.findIndex((s) => s.kind === "section" && flat(s.title).toLowerCase().includes(name));
    if (at < 0) {
      w.push(`option "${opt}" has no chapter (no divider names it): every option gets a divider, a slide or scene of how it works, and its results slide; trim elsewhere`);
      continue;
    }
    const end = slides.findIndex((s, i) => i > at && s.kind === "section");
    const chapter = slides.slice(at + 1, end < 0 ? undefined : end);
    if (!chapter.some((s) => s.kind === "scene" || (s.kind === "slide" && !s.charts?.length))) w.push(`option "${opt}": its chapter doesn't show how it works (a scene or a diagram)`);
    if (!chapter.some((s) => s.charts?.length)) w.push(`option "${opt}": its chapter has no results slide`);
  }
  const claims = brief?.argument ?? [];
  if (brief && !claims.length) w.push("the brief has no argument: list the claims the ask rests on (brief.argument), and give each slide the point it supports");
  if (total > 10 && !slides.some((s) => s.kind === "cover")) w.push("no cover: start with deck.cover()");
  if (total > 10 && !slides.some((s) => s.kind === "closing")) w.push("no closing slide: end with deck.closing()");
  if (slides.filter((s) => s.kind === "section").length >= 4 && !slides.some((s) => s.kind === "agenda")) w.push("four or more sections and no agenda: add deck.agenda() after the cover");
  if (brief?.arc === "evaluation" && !slides.some((s) => s.tables?.length)) {
    w.push("an evaluation deck with no options × criteria table: add one before the decision (deck.slide with tables)");
  }
  const tableSlides = slides.filter((s) => s.tables?.length).length;
  if (tableSlides > 3) w.push(`${tableSlides} table slides: a deck of tables reads like a document. Keep the options table and the plan; show the rest as charts or drawings`);
  const deckValues = slides.flatMap((s) => chartNumbers(s).vals);
  const config = [brief?.config ?? []].flat().filter(Boolean);
  const band = boxes?.content?.title;
  const stepsY = { ...STYLE.steps, ...(style.steps ?? {}) }.y;
  if (band && slides.some((s) => s.kind === "scene") && band.y + band.h > stepsY + 4) {
    w.push(`the content layout "${boxes.content.layout}" has its title box at y ${band.y}–${band.y + band.h}, over the step bar at ${stepsY}: pick a content layout whose title ends above it (slides.mjs layouts --preview), or move the step bar (options.style.steps)`);
  }
  const titles = new Map();
  const perClaim = claims.map(() => ({ results: 0, explain: 0, at: [] }));
  let lastPoint = 0;
  let n = 1;
  for (const s of slides) {
    const at = `slide ${n}${count(s) > 1 ? `–${n + count(s) - 1}` : ""}`;
    const say = (msg) => w.push(`${at}: ${msg}`);
    if (CONTENT.has(s.kind)) {
      if (!s.title) say("no title");
      if (!s.takeaway) say("no takeaway; with no speaker notes, the slide has to say its point");
      if (s.limit && !s.takeaway) say("a limit without a takeaway");
      if (claims.length) {
        const ps = points(s);
        if (!ps.length) say(`no point: which claim of the argument does "${short(s.title, 30)}" support? Cut it if none`);
        for (const p of ps) {
          if (!Number.isInteger(p) || p < 1 || p > claims.length) say(`point ${p} isn't a claim (1–${claims.length})`);
          else {
            const k = s.kind === "slide" && s.charts?.length ? "results" : "explain"; // a scene explains, chart or not
            perClaim[p - 1][k] += 1;
            if (k === "results") perClaim[p - 1].at.push(n);
          }
        }
        const valid = ps.filter((p) => Number.isInteger(p) && p >= 1 && p <= claims.length);
        if (valid.length && Math.min(...valid) < lastPoint) say(`goes back to claim ${Math.min(...valid)} after claim ${lastPoint}: move it next to the others, or retag it`);
        if (valid.length) lastPoint = Math.max(lastPoint, ...valid);
      }
    }
    if (s.kind === "scene") {
      if (!s.frames?.length) say("scene without frame lines; each frame needs one line saying what changes");
      else if (s.frames.length < 2) say("a scene with one frame is a slide; use deck.slide()");
      if (!s.steps) say("scene without steps; the breadcrumb shows where the audience is");
      else if (s.frames && s.steps.length !== s.frames.length) say(`${s.steps.length} steps for ${s.frames.length} frames`);
      if (!s.source) say("scene without a source: name the run it traces, or say it's an illustrative example");
    }
    // Fixed boxes the builder draws.
    for (const [key, text] of [["takeaway", s.takeaway], ["limit", s.limit], ["source", s.source], ["steps", s.steps?.join("  ›  ")], ...(s.frames ?? []).map((f) => ["desc", f])]) {
      if (text && width(flat(text), BOX[key].pt) > BOX[key].w) {
        const over = Math.ceil((width(flat(text), BOX[key].pt) - BOX[key].w) / (BOX[key].pt * 2));
        say(`${key === "desc" ? "frame line" : key} runs past one line by about ${over} Hangul characters: "${short(text)}"${key === "source" ? " (keep the dataset, n and date; drop the rest)" : ""}`);
      }
    }
    // Tables placed by coordinates (tables in a drawing's slot are checked at build time).
    for (const t0 of s.tables ?? []) {
      if (t0.y === undefined || t0.w === undefined) continue;
      const t = t0.fit ? { ...t0, font: fitFont(t0) } : t0;
      for (const msg of tableCellWarnings(t)) say(msg);
      const bottom = t.y + tableHeight(t);
      const limitY = s.takeaway ? BOX.takeawayY - 8 : 1040;
      if (bottom > limitY) say(`table "${t.name}" runs to y ${Math.round(bottom)}; keep it above y ${limitY}${s.takeaway ? ` (the takeaway starts at ${BOX.takeawayY})` : ""}: a smaller h (rows grow from h / rows), fewer rows, shorter cells, a smaller font or more width`);
    }
    // Template boxes: the title, subtitle and filled placeholders of the slide's layout.
    const role = boxes?.[ROLE[s.kind]];
    if (role) {
      const over = s.boxes ?? {};
      const fit = (label, text, b) => {
        if (!text || !b) return;
        const lines = wrap(text, b.pt, inner(b));
        const held = linesHeld(b);
        if (lines.length > held) say(`${label} needs ${lines.length} lines at ${b.pt} pt in a box for ${held} ("${short(text)}"): shorten it${s.kind === "cover" || s.kind === "section" ? ", break it with \\n, or set boxes" : ""}`);
        else if (lines.length > 1 && !String(text).includes("\n")) {
          const last = lines[lines.length - 1];
          if (!last.includes(" ") && width(last, b.pt) < 0.35 * inner(b)) say(`${label} wraps with "${last}" alone on its last line: break it with \\n where it reads, widen it (boxes), or shorten it`);
        }
      };
      if (s.title && !role.title) say(`the ${ROLE[s.kind]} layout "${role.layout}" has no title placeholder, so the title won't show: leave it out (deck.${s.kind}({ fill })), use fill, or pick a layout with a title`);
      fit("title", s.title, role.title && { ...role.title, ...over.title });
      fit("subtitle", s.subtitle, role.subtitle && { ...role.subtitle, ...over.subtitle });
      for (const [idx, text] of Object.entries(s.fill ?? {})) fit(`placeholder ${idx}`, text, role.placeholders?.[idx] && { ...role.placeholders[idx], ...over[idx] });
      if (s.kind === "agenda") {
        const idx = Object.keys(role.placeholders ?? {}).find((k) => role.placeholders[k].type === "body");
        const ag = { ...STYLE.agenda, ...(style.agenda ?? {}) };
        const body = idx ? { ...role.placeholders[idx], ...over[idx] } : { w: ag.w, h: ag.h, pt: ag.size, inset: INSET / 2 };
        const items = agendaItems(slides);
        for (const item of items) fit("agenda item", `00   ${item}`, { ...body, h: body.pt * 2.2 });
        // A line (template line spacing) and the space after it: the placeholder's own, or the builder's 0.8 × size.
        const after = idx ? (body.after ?? 0) : ag.size * 0.8;
        const need = items.length * (body.pt * 2 * 1.2 * (body.line ?? 1) + after * 2);
        if (need > body.h) say(`the agenda's ${items.length} items need about ${Math.round(need)} px in a box of ${body.h}: fewer sections, or smaller text and spacing (${idx ? `boxes: { ${idx}: { pt: 18, after: 8 } }` : "options.style.agenda: { size, h }"})`);
      }
    }
    // Writing rules on every line the audience reads (sources are references, not prose).
    const fields = [[s.kind === "section" ? "heading" : "title", s.title], ["subtitle", s.subtitle], ["takeaway", s.takeaway], ["limit", s.limit], ["steps", s.steps?.join(" ")], ...(s.frames ?? []).map((f) => ["frame", f])];
    for (const [field, text] of fields) {
      if (!text) continue;
      for (const msg of writing(text, field, rules, locale)) say(`${field === "frame" ? "frame line" : field}: ${msg}`);
    }
    // Sources may carry item ids and option codes, but not file names, paths, section marks or code.
    if (rules.identifiers && s.source) {
      for (const [re, what] of [...IDENT.slice(0, 5), [/§\s*[\d.]+|§/, "a section mark"], [/\b[\w.-]+\/[\w./-]+/, "a path"]]) {
        const m = flat(s.source).match(re);
        if (m) {
          say(`source: ${what} "${m[0]}": name the document or run as the audience knows it (the dataset, the test, the date)`);
          break;
        }
      }
    }
    for (const msg of drawingLint((s.tables ?? []).flatMap((t) => [...(t.header ?? []), ...(t.rows ?? []).flat()].map((c) => String(c ?? ""))), rules, locale)) say(`table: ${msg}`);
    for (const msg of drawingLint(paramText(s.params), rules, locale)) say(`drawn text: ${msg}`);
    for (const msg of numbersCheck(s)) say(msg);
    for (const msg of flatCharts(s)) say(msg);
    for (const msg of tableNumbers(s, deckValues)) say(msg);
    // Evidence in the configuration the ask recommends, or saying which configuration it is.
    if (config.length && s.kind === "slide" && s.charts?.length) {
      const text = [s.title, s.takeaway, s.limit, s.source, ...s.charts.flatMap((c) => [...(c.categories ?? []), ...(c.series ?? []).map((x) => x.name)])].join(" ");
      if (!config.some((c) => text.includes(c))) say(`results slide that doesn't show the recommended configuration (${config.join(", ")}): show it, or say in the source which configuration this is`);
    }
    if (s.title && CONTENT.has(s.kind)) {
      const seen = titles.get(s.title);
      if (seen !== undefined && seen !== n - 2) say(`same title as slide ${seen + 1} ("${short(s.title)}"); a repeated title reads as a repeated point`);
      titles.set(s.title, n + count(s) - 2); // 0-based index of the slide's last frame
    }
    n += count(s);
  }
  perClaim.forEach((c, i) => {
    if (!c.results && !c.explain) w.push(`claim ${i + 1} has no slide: "${short(claims[i], 50)}"`);
    else if (c.results && !c.explain) w.push(`claim ${i + 1} is shown only by charts: add a slide that shows how it works or fails (a scene, a contrast of two answers, a taxonomy)`);
    if (c.results > 1) w.push(`claim ${i + 1} has ${c.results} results slides (${c.at.join(", ")}): one evidence slide per claim, in the recommended configuration; move robustness tests, per-type splits and variants to a side panel or the source`);
  });
  if (locale === "ko" && !rules.register) {
    const texts = slides.flatMap((s) => [s.title, s.takeaway, s.limit, ...(s.frames ?? [])].filter(Boolean));
    const plain = texts.filter((t) => ending(t) === "plain" || ending(t) === "plain-question");
    const polite = texts.filter((t) => ending(t) === "polite");
    if (plain.length && polite.length) {
      w.push(`mixed endings: ${polite.length} polite (e.g. "${polite[0].slice(-12)}") and ${plain.length} plain (e.g. "${plain[0].slice(-12)}"); pick one register`);
    }
  }
  return w;
}
