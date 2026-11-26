// The story, read from the deck spec alone: an outline to review before anything is drawn, and a
// lint for the things a deck without speaker notes has to carry on the slide.
//
// Checks that always run: structure (titles, takeaways, frame lines, steps), the argument map
// (brief.argument and each slide's `point`), text that won't fit its box (titles against the
// template's own title boxes when they're known), identifiers in slide text, and metric numbers in a
// takeaway that aren't in the slide's chart. The user's writing rules (dashes, arrows, colons,
// register, ...) run when a style file lists them in a ```lint block (see parseRules).

// Slide text boxes (bin/slides.mjs defaults), in slide pixels: 1 pt = 2 px on the 1920-wide canvas.
const BOX = {
  takeaway: { w: 1690, pt: 18 },
  limit: { w: 1690, pt: 18 },
  desc: { w: 1690, pt: 13 },
  steps: { w: 1690, pt: 14 },
  source: { w: 800, pt: 11 },
};
const WIDE = /[ᄀ-ᇿ㄰-㆏가-힣　-鿿＀-￯]/;

// A rough single-line width: CJK and Hangul are about 1 em, Latin about 0.55 em, plus 5% for bold
// and wider fonts. Errs on the long side, so a warning means a real risk of wrapping.
export const width = (s, pt) => [...s].reduce((w, ch) => w + (WIDE.test(ch) ? 1 : ch === " " ? 0.3 : 0.57), 0) * pt * 2 * 1.05;

// Lines a text needs in a box (explicit "\n" breaks, then wrapping), and lines the box holds.
const linesNeeded = (text, b) => text.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(width(line, b.pt) / Math.max(1, b.w - 2 * (b.inset ?? 0)))), 0);
const linesHeld = (b) => Math.max(1, Math.floor(b.h / (b.pt * 2 * 1.1)));

// Sentence endings in Korean: plain (…다) and polite (…니다, …요).
const ending = (s) => {
  const t = s.trim().replace(/[.!?。…"'”’)\]]+$/, "");
  if (/(니다|요)$/.test(t)) return "polite";
  if (/다$/.test(t)) return "plain";
  return null;
};

const count = (s) => (s.kind === "scene" ? (s.frames?.length ?? 1) : 1);
const CONTENT = new Set(["scene", "slide"]);
const ROLE = { scene: "content", slide: "content", section: "section", cover: "cover", agenda: "agenda", closing: "closing" };
const flat = (t) => (t ?? "").replace(/\s*\n\s*/g, " ");
const short = (t, n = 40) => (flat(t).length > n ? `${flat(t).slice(0, n)}…` : flat(t));
const points = (s) => (s.point === undefined ? [] : [s.point].flat());

const kindOf = (s) =>
  s.kind === "scene" ? `scene ×${count(s)}` : s.kind === "slide" ? (s.charts?.length ? "results" : s.tables?.length ? "table" : s.draw ? "diagram" : "text") : s.kind;

// Agenda items: the section titles, in order.
export const agendaItems = (slides) => slides.filter((s) => s.kind === "section").map((s) => flat(s.title));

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
  identifiers: "code identifiers (snake_case, camelCase, file names, item ids like Q096, option codes like A1) in slide text",
  "no-clause-dashes": "no en or em dashes (or a spaced hyphen) between clauses",
  "no-arrows": "no arrows (→, ->) in sentences",
  "no-semicolons": "no semicolons",
  "no-title-colons": "no colons in titles",
  "tilde-ranges": "numeric ranges with a tilde (0.42~0.89), not a dash",
  "few-parens": "no parentheses in titles, at most one pair in a line",
  "short-dot-lists": "middle dots only for a list of two or three",
  "no-translationese": "no piled-up ~에 대해, ~를 통해, ~에 의해 (Korean)",
  register: "one register for titles, takeaways and frame lines: `register polite` or `register plain` (Korean)",
};
export const DEFAULT_RULES = { identifiers: true };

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
    if (codes.length) out.push(`option code "${codes[0]}": name the option ("Managed KB", not "A1"); codes belong in chart labels and sources`);
  }
  if (rules["no-clause-dashes"] && /\s[–—-]\s|—|\s[–—]|[–—]\s/.test(t)) out.push("a dash between clauses: make it one sentence, or two");
  if (rules["no-arrows"] && /→|←|⇒|⟶|↔|->/.test(t)) out.push("an arrow in a sentence: write the verb");
  if (rules["no-semicolons"] && t.includes(";")) out.push("a semicolon");
  if (rules["no-title-colons"] && field === "title" && /:(?!\d)/.test(t)) out.push("a colon in a title");
  if (rules["tilde-ranges"] && /\d(?:\.\d+)?\s*[–—]\s*\d|\d\.\d+-\d/.test(t)) out.push("a numeric range with a dash: use a tilde (0.42~0.89)");
  if (rules["few-parens"]) {
    const n = (t.match(/[(（]/g) ?? []).length;
    if ((field === "title" && n) || n > 1) out.push(field === "title" ? "parentheses in a title" : `${n} parentheses in one line: write a plain sentence`);
  }
  if (rules["short-dot-lists"] && (t.match(/·/g) ?? []).length >= 3) out.push("a list of four or more strung with middle dots: write a sentence, or show it");
  if (rules["no-translationese"] && locale === "ko") {
    const found = t.match(TRANSLATIONESE) ?? [];
    if (found.length >= 2 || (field === "title" && found.length)) out.push(`translationese (${found.join(", ")}): say it the way you would in a talk`);
  }
  if (rules.register && locale === "ko" && ["title", "takeaway", "limit", "frame"].includes(field)) {
    const e = ending(t);
    if (e && e !== rules.register) out.push(`${e} register ("…${t.slice(-6)}"); the style says ${rules.register}`);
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
      if (vals.some((a) => vals.some((b) => near(Math.abs(a - b))))) continue; // a difference of two shown values
      out.push(`${m[1]} in the ${field} isn't in this slide's chart (nor a difference of two of its values): check it's the same measurement, or show it`);
    }
  }
  return out;
}

// ---- The lint --------------------------------------------------------------------------------

// boxes: from `build.py boxes`, per role the template's title (and subtitle, placeholders) in slide
// pixels with font sizes. rules: from parseRules. Returns warning strings.
export function storyLint(slides, { brief, locale, boxes = null, rules = DEFAULT_RULES } = {}) {
  const w = [];
  const total = slides.reduce((a, s) => a + count(s), 0);
  if (brief?.length && total > brief.length) w.push(`${total} slides, over the brief's ${brief.length}: cut side investigations before drawing`);
  const claims = brief?.argument ?? [];
  if (brief && !claims.length) w.push("the brief has no argument: list the claims the ask rests on (brief.argument), and give each slide the point it supports");
  if (total > 10 && !slides.some((s) => s.kind === "cover")) w.push("no cover: start with deck.cover()");
  if (total > 10 && !slides.some((s) => s.kind === "closing")) w.push("no closing slide: end with deck.closing()");
  if (slides.filter((s) => s.kind === "section").length >= 4 && !slides.some((s) => s.kind === "agenda")) w.push("four or more sections and no agenda: add deck.agenda() after the cover");
  if (brief?.arc === "evaluation" && !slides.some((s) => s.tables?.length)) {
    w.push("an evaluation deck with no options × criteria table: add one before the decision (deck.slide with tables)");
  }
  const titles = new Map();
  const perClaim = claims.map(() => ({ results: 0, explain: 0 }));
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
          else perClaim[p - 1][s.charts?.length ? "results" : "explain"] += 1;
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
      if (text && width(flat(text), BOX[key].pt) > BOX[key].w) say(`${key === "desc" ? "frame line" : key} runs past one line: "${short(text)}"`);
    }
    // Template boxes: the title, subtitle and filled placeholders of the slide's layout.
    const role = boxes?.[ROLE[s.kind]];
    if (role) {
      const over = s.boxes ?? {};
      const fit = (label, text, b) => {
        if (!text || !b) return;
        const need = linesNeeded(text, b);
        const held = linesHeld(b);
        if (need > held) say(`${label} needs ${need} lines at ${b.pt} pt in a box for ${held} ("${short(text)}"): shorten it${s.kind === "cover" || s.kind === "section" ? ", break it with \\n, or set boxes" : ""}`);
      };
      fit("title", s.title, role.title && { ...role.title, ...over.title });
      fit("subtitle", s.subtitle, role.subtitle && { ...role.subtitle, ...over.subtitle });
      for (const [idx, text] of Object.entries(s.fill ?? {})) fit(`placeholder ${idx}`, text, role.placeholders?.[idx] && { ...role.placeholders[idx], ...over[idx] });
      if (s.kind === "agenda") {
        const body = Object.values(role.placeholders ?? {}).find((p) => p.type === "body");
        for (const item of agendaItems(slides)) fit("agenda item", `00   ${item}`, body ? { ...body, h: body.pt * 2.2 } : { w: 1700, h: 53, pt: 24 });
      }
    }
    // Writing rules on every line the audience reads (sources are references, not prose).
    const fields = [["title", s.title], ["subtitle", s.subtitle], ["takeaway", s.takeaway], ["limit", s.limit], ["steps", s.steps?.join(" ")], ...(s.frames ?? []).map((f) => ["frame", f])];
    for (const [field, text] of fields) {
      if (!text) continue;
      for (const msg of writing(text, field, rules, locale)) say(`${field === "frame" ? "frame line" : field}: ${msg}`);
    }
    for (const msg of numbersCheck(s)) say(msg);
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
  });
  if (locale === "ko" && !rules.register) {
    const texts = slides.flatMap((s) => [s.title, s.takeaway, s.limit, ...(s.frames ?? [])].filter(Boolean));
    const plain = texts.filter((t) => ending(t) === "plain");
    const polite = texts.filter((t) => ending(t) === "polite");
    if (plain.length && polite.length) {
      w.push(`mixed endings: ${polite.length} polite (e.g. "${polite[0].slice(-12)}") and ${plain.length} plain (e.g. "${plain[0].slice(-12)}"); pick one register`);
    }
  }
  return w;
}
