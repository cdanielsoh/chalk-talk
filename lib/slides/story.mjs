// The story, read from the deck spec alone: an outline to review before anything is drawn, and a
// lint for the things a deck without speaker notes has to carry on the slide.

// Slide text boxes (bin/slides.mjs defaults), in slide pixels: 1 pt = 2 px on the 1920-wide canvas.
const BOX = { takeaway: { w: 1690, pt: 18 }, limit: { w: 1690, pt: 18 }, desc: { w: 1690, pt: 13 } };
const WIDE = /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3\u3000-\u9fff\uff00-\uffef]/;

// A rough single-line width: CJK and Hangul are about 1 em, Latin about 0.55 em.
const width = (s, pt) => [...s].reduce((w, ch) => w + (WIDE.test(ch) ? 1 : ch === " " ? 0.3 : 0.55), 0) * pt * 2;

// Sentence endings in Korean: plain (…다) and polite (…니다, …요).
const ending = (s) => {
  const t = s.trim().replace(/[.!?。…"'”’)\]]+$/, "");
  if (/(니다|요)$/.test(t)) return "polite";
  if (/다$/.test(t)) return "plain";
  return null;
};

const count = (s) => (s.kind === "scene" ? (s.frames?.length ?? 1) : 1);

export function outline(slides, brief) {
  const lines = [];
  if (brief) {
    const head = [brief.title, brief.audience && `for ${brief.audience}`, brief.ask && `asks: ${brief.ask}`].filter(Boolean).join(" · ");
    if (head) lines.push(head);
  }
  let n = 1;
  for (const s of slides) {
    const k = count(s);
    const num = k > 1 ? `${n}–${n + k - 1}` : `${n}`;
    const kind = s.kind === "scene" ? `scene ×${k}` : s.kind === "section" ? "section" : s.charts?.length ? "results" : s.draw ? "diagram" : "text";
    lines.push(`${num.padStart(5)}  [${kind}] ${s.title ?? "(no title)"}`);
    const pad = " ".repeat(9);
    if (s.steps) lines.push(`${pad}${s.steps.join(" › ")}`);
    (s.frames ?? []).forEach((f, i) => lines.push(`${pad}${i + 1}. ${f}`));
    if (s.takeaway) lines.push(`${pad}→ ${s.takeaway}`);
    if (s.limit) lines.push(`${pad}! ${s.limit}`);
    if (s.source) lines.push(`${pad}source: ${s.source}`);
    n += k;
  }
  lines.push(`${n - 1} slides`);
  return lines.join("\n");
}

export function storyLint(slides, { brief, locale } = {}) {
  const w = [];
  const total = slides.reduce((a, s) => a + count(s), 0);
  if (brief?.length && total > brief.length) w.push(`${total} slides, over the brief's ${brief.length}: cut side investigations before drawing`);
  const titles = new Map();
  let n = 1;
  for (const s of slides) {
    const at = `slide ${n}${count(s) > 1 ? `–${n + count(s) - 1}` : ""}`;
    if (s.kind !== "section") {
      if (!s.title) w.push(`${at}: no title`);
      if (!s.takeaway) w.push(`${at}: no takeaway; with no speaker notes, the slide has to say its point`);
      if (s.limit && !s.takeaway) w.push(`${at}: a limit without a takeaway`);
    }
    if (s.kind === "scene") {
      if (!s.frames?.length) w.push(`${at}: scene without frame lines; each frame needs one line saying what changes`);
      else if (s.frames.length < 2) w.push(`${at}: a scene with one frame is a slide; use deck.slide()`);
      if (!s.steps) w.push(`${at}: scene without steps; the breadcrumb shows where the audience is`);
      else if (s.frames && s.steps.length !== s.frames.length) w.push(`${at}: ${s.steps.length} steps for ${s.frames.length} frames`);
    }
    for (const [key, text] of [["takeaway", s.takeaway], ["limit", s.limit], ...(s.frames ?? []).map((f) => ["desc", f])]) {
      if (text && width(text, BOX[key].pt) > BOX[key].w) w.push(`${at}: ${key === "desc" ? "frame line" : key} runs past one line: "${text.slice(0, 40)}…"`);
    }
    if (s.title && s.kind !== "section") {
      const seen = titles.get(s.title);
      if (seen !== undefined && seen !== n - 2) w.push(`${at}: same title as slide ${seen + 1} ("${s.title}"); a repeated title reads as a repeated point`);
      titles.set(s.title, n + count(s) - 2); // 0-based index of the slide's last frame
    }
    n += count(s);
  }
  if (locale === "ko") {
    const texts = slides.flatMap((s) => [s.title, s.takeaway, s.limit, ...(s.frames ?? [])].filter(Boolean));
    const plain = texts.filter((t) => ending(t) === "plain");
    const polite = texts.filter((t) => ending(t) === "polite");
    if (plain.length && polite.length) {
      w.push(`mixed endings: ${polite.length} polite (e.g. "${polite[0].slice(-12)}") and ${plain.length} plain (e.g. "${plain[0].slice(-12)}"); pick one register`);
    }
  }
  return w;
}
