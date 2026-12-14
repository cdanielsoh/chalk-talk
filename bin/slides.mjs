#!/usr/bin/env node
// Build a PowerPoint deck from a deck spec, or list a template's layouts.
//
//   slides.mjs <deck.mjs> [--out FILE.pptx] [--locale ko] [--no-lint] [--motion]
//   slides.mjs outline <deck.mjs> [--locale ko] [--blind]   the story only: titles, steps, frame lines, takeaways
//   slides.mjs layouts <template.pptx> [--preview]   layout names and placeholders; --preview renders one slide per layout
//   slides.mjs render <deck.pptx> [--dpi 100]   slide images and a contact sheet, via LibreOffice
//   slides.mjs diff <generated.pptx> <edited.pptx>   what was changed by hand, to learn the house style
//   slides.mjs templates   the templates options.template can name, from the user's folder and the plugin's
//
// A deck spec is an ES module (see skills/slides/reference/api.md):
//
//   export const options = { template: "corp.pptx", layouts: { content: "Title Only" }, eaFont: "Apple SD Gothic Neo" };
//   export default function (deck, { t }) {
//     deck.section("Hybrid search");
//     deck.scene("chat-turn.mjs", { title, steps: ["① …", "② …"], frames: ["what frame 1 shows", ...], takeaway });
//   }
//
// A scene is a draw spec with options.frames, rendered once per frame on the 1920x1080 deck canvas.
// Each part becomes a picture named "!!<scene>_<part>" at the part's place, so PowerPoint's Morph
// moves, resizes or crossfades it from frame to frame. Renders go to <out>.build/, next to the deck.
// Every build prints the story warnings and what each Morph transition does; --motion also writes
// each transition halfway through to <out>.build/motion/.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { HOME, PLUGIN_ROOT, PYTHON, SETUP, fail } from "../lib/home.mjs";
import { openExcalidraw } from "../lib/harness.mjs";
import { loadSpec, renderSpec, settings, shown } from "../lib/render.mjs";
import { checkMotion, printTransitions, renderMotion, transitions } from "../lib/slides/motion.mjs";
import { STYLE, agendaItems, chartLines, drawingLint, fitFont, outline, parseRules, storyLint, tableCellWarnings, tableHeight, width } from "../lib/slides/story.mjs";

const BUILD = path.join(PLUGIN_ROOT, "lib", "slides", "build.py");

// options.template is a path (relative to the deck spec) or the name of a template in a templates
// folder: the user's own (~/.config/chalk-talk/templates, outside any repo), then the plugin's.
const TEMPLATE_DIRS = [path.join(os.homedir(), ".config", "chalk-talk", "templates"), path.join(PLUGIN_ROOT, "templates")];
function resolveTemplate(name, dir) {
  if (!name || name === "-") return null;
  const direct = path.resolve(dir, name);
  if (fs.existsSync(direct)) return direct;
  if (!/[\\/]/.test(name)) {
    for (const d of TEMPLATE_DIRS) {
      for (const ext of ["", ".pptx", ".potx"]) {
        const f = path.join(d, name + ext);
        if (fs.existsSync(f) && fs.statSync(f).isFile()) return f;
      }
    }
  }
  throw new Error(`template "${name}": no such file, and no template of that name in ${TEMPLATE_DIRS.join(" or ")} (slides.mjs templates lists them)`);
}

function listTemplates() {
  for (const d of TEMPLATE_DIRS) {
    const files = fs.existsSync(d) ? fs.readdirSync(d).filter((f) => /\.(pptx|potx)$/i.test(f)) : [];
    console.log(`${shown(d)}${files.length ? "" : "  (none)"}`);
    for (const f of files) console.log(`  ${f.replace(/\.(pptx|potx)$/i, "")}`);
  }
}


function python(args, capture = false) {
  if (!fs.existsSync(PYTHON)) {
    console.error(`error: python-pptx is not installed. Run once: ${SETUP}`);
    process.exit(2);
  }
  if (capture) return execFileSync(PYTHON, [BUILD, ...args], { encoding: "utf8" });
  execFileSync(PYTHON, [BUILD, ...args], { stdio: "inherit" });
  return null;
}

class Deck {
  constructor(locale) {
    this.locale = locale;
    this.slides = [];
  }

  t(en, ko) {
    return this.locale === "ko" && ko !== undefined ? ko : en;
  }

  // The title slide. o: subtitle, fill ({placeholder idx: text}, e.g. the presenter's name and role;
  // `slides.mjs layouts` lists the idx), boxes (title/subtitle/idx overrides: x, y, w, h, pt).
  cover(title, o = {}) {
    this.slides.push({ kind: "cover", title, transition: o.transition ?? "fade", ...o });
  }

  // The agenda: the section titles, numbered. o.title defaults to "Agenda" / "목차".
  agenda(o = {}) {
    this.slides.push({ kind: "agenda", ...o, title: o.title ?? this.t("Agenda", "목차"), transition: o.transition ?? "fade" });
  }

  // A chapter divider. Fade by default, so the motion stops between chapters. o.sub: a divider inside
  // a part (an option's chapter within "the results"), left off the agenda.
  section(title, o = {}) {
    this.slides.push({ kind: "section", title, transition: o.transition ?? "fade", ...(o.boxes ? { boxes: o.boxes } : {}), ...(o.sub ? { sub: true } : {}) });
  }

  // The last slide: thanks, Q&A or contact details. o: fill, boxes, as for the cover. The title is
  // optional (deck.closing({ fill })): many closing layouts carry their own art and no title.
  closing(title, o = {}) {
    if (title && typeof title === "object") [title, o] = [null, title];
    this.slides.push({ kind: "closing", title: title || null, transition: o.transition ?? "fade", ...o });
  }

  // A Morph build: one slide per frame of the scene spec. o: title, steps (the breadcrumb items),
  // frames (one line per frame saying what it shows), takeaway, limit, source, transition.
  scene(spec, o = {}) {
    this.slides.push({ kind: "scene", spec, ...o });
  }

  // One content slide. o: title, draw (a draw spec without frames; its parts, or the whole drawing,
  // become pictures), params (passed to the drawing as kit.params), charts ([{name, slot | x, y, w, h,
  // type, categories, series, ...}]: native charts, placed in the drawing's d.slot() or at the given
  // pixels), tables ([{name, slot | x, y, w, h, header, rows, ...}]), point, takeaway, limit, source,
  // transition.
  slide(o = {}) {
    this.slides.push({ kind: "slide", ...o });
  }
}

// A rendered frame's pictures: each part as "!!<spec>_<part>", or the whole drawing as "!!<spec>".
const pictures = (f) =>
  f.manifest
    ? Object.entries(f.manifest).map(([part, m]) => ({ name: `!!${f.name}_${part}`, label: part, png: path.resolve(m.png), x: m.x, y: m.y, w: m.w, h: m.h }))
    : [{ name: `!!${f.name}`, label: f.name, png: path.resolve(f.whole.png), x: f.whole.x, y: f.whole.y, w: f.whole.w, h: f.whole.h }];

// Native charts and tables, placed in a slot of the drawing or at explicit pixels. The name is what
// Morph matches, so a chart that keeps its name on adjacent slides animates from one to the next.
function placed(list, slots, where, what) {
  return (list ?? []).map((c) => {
    const at = c.slot ? slots?.[c.slot] : c;
    if (!at || at.x === undefined) {
      const known = Object.keys(slots ?? {});
      throw new Error(`${where}: ${what} "${c.name ?? c.slot}" needs a slot from the drawing (${known.join(", ") || "none drawn"}) or x, y, w, h`);
    }
    if (what === "chart" && (!c.categories?.length || !c.series?.length)) throw new Error(`${where}: chart "${c.name ?? c.slot}" needs categories and series`);
    if (what === "table" && !c.rows?.length) throw new Error(`${where}: table "${c.name ?? c.slot}" needs rows`);
    const { slot, ...rest } = c;
    const out = { ...rest, name: `!!${c.name ?? slot}`, label: c.name ?? slot, x: at.x, y: at.y, w: at.w, h: at.h };
    if (what === "table" && c.fit) out.font = fitFont(out); // the largest font that keeps it in h
    return out;
  });
}
const charts = (list, slots, where) => placed(list, slots, where, "chart");
const tables = (list, slots, where) => placed(list, slots, where, "table");

function parseArgs(argv) {
  const flags = {};
  const inputs = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith("--")) inputs.push(a);
    else if (a === "--no-lint") flags.lint = false;
    else if (a === "--motion") flags.motion = true;
    else if (a === "--blind") flags.blind = true;
    else if (a === "--preview") flags.preview = true;
    else if (["--out", "--locale", "--dpi"].includes(a)) flags[a.slice(2)] = argv[++i];
    else throw new Error(`unknown option ${a}`);
  }
  return { flags, inputs };
}

// Runs the deck spec: its slides, without rendering anything.
async function story(input, flags) {
  const mod = await loadSpec(input);
  if (typeof mod.default !== "function") throw new Error(`${input}: export default function (deck, kit) { ... }`);
  const o = mod.options ?? {};
  const locale = flags.locale ?? o.locale ?? "en";
  const deck = new Deck(locale);
  await mod.default(deck, { t: deck.t.bind(deck), locale });
  if (deck.slides.length === 0) throw new Error(`${input}: the deck has no slides`);
  return { o, brief: mod.brief ?? null, locale, deck };
}

// The style files, in the order they apply: the plugin's default, the user's, the project's.
const styleFiles = (dir) =>
  [
    path.join(PLUGIN_ROOT, "skills", "slides", "reference", "style.md"),
    path.join(os.homedir(), ".config", "chalk-talk", "style.md"),
    path.join(dir, "deck-style.md"),
  ].filter((f) => fs.existsSync(f));

// The template's title and text boxes per slide role, so the lint can check fit before building.
function templateBoxes(o, dir) {
  if (!fs.existsSync(PYTHON)) return null;
  const template = resolveTemplate(o.template, dir) ?? "-";
  try {
    return JSON.parse(python(["boxes", template, JSON.stringify(o.layouts ?? {}), String(o.master ?? 0)], true));
  } catch (e) {
    console.log(`  note: couldn't read the template's boxes (${String(e.message).split("\n")[0]}); titles aren't checked for fit`);
    return null;
  }
}

const rulesFor = (input) => parseRules(styleFiles(path.dirname(path.resolve(input))).map((f) => fs.readFileSync(f, "utf8")));

function warnStory(input, { o, brief, locale, deck }) {
  const dir = path.dirname(path.resolve(input));
  const rules = rulesFor(input);
  const notes = [];
  const list = storyLint(deck.slides, { brief, locale, boxes: templateBoxes(o, dir), rules, style: o.style ?? {}, notes });
  for (const w of list) console.log(`  story: ${w}`);
  for (const n of notes) console.log(`  note: ${n}`);
  return list.length;
}

async function build(input, flags) {
  const { o, brief, locale, deck } = await story(input, flags);
  const dir = path.dirname(path.resolve(input));
  const at = (p) => (p ? path.resolve(dir, p) : null);
  // "{locale}" in options.out or --out becomes the locale, so each language gets its own deck.
  const named = (flags.out ? path.resolve(flags.out) : at(o.out)) ?? path.join(dir, `${path.basename(input).replace(/\.m?js$/, "")}.pptx`);
  const out = named.replaceAll("{locale}", locale);
  const work = out.replace(/\.pptx$/, "") + ".build";
  const counts = { story: warnStory(input, { o, brief, locale, deck }), layout: 0, morph: 0, space: 0 };

  const plan = [];
  const drawn = []; // the text in each slide's drawings, for the writing rules and the fact check
  let session = null;
  // Draw specs render on the 1920x1080 deck canvas, into <work>/drawings.
  // A spec drawn more than once with different params gets a file of its own per use; its pictures
  // keep the spec's name, so the same part on adjacent slides still morphs.
  const uses = {};
  // A spec shown as several scenes (deck.scene with range) is drawn once.
  const rendered = new Map();
  const render = async (file, params) => {
    const spec = at(file);
    const key = JSON.stringify([spec, params ?? null]);
    if (rendered.has(key)) return rendered.get(key);
    const opts = (await loadSpec(spec)).options ?? {};
    if ((opts.preset ?? "deck") !== "deck") throw new Error(`${file}: slide drawings use the deck preset (1920x1080 slide pixels)`);
    session ??= await openExcalidraw({ scale: settings("deck").scale });
    const base = path.basename(spec).replace(/\.m?js$/, "");
    uses[spec] = (uses[spec] ?? 0) + 1;
    const drawFlags = {
      locale,
      out: path.join(work, "drawings"),
      ...(flags.lint === false ? { lint: false } : {}),
      ...(params ? { params, stem: `${base}~${uses[spec]}` } : {}),
    };
    const frames = await renderSpec(session.page, spec, drawFlags);
    counts.layout += frames.reduce((a, f) => a + (f.warnings?.length ?? 0), 0);
    rendered.set(key, { frames, opts });
    return { frames, opts };
  };
  const text = (s) => ({ takeaway: s.takeaway ?? null, limit: s.limit ?? null, source: s.source ?? null });
  const extra = (s) => ({ ...(s.subtitle ? { subtitle: s.subtitle } : {}), ...(s.fill ? { fill: s.fill } : {}), ...(s.boxes ? { boxes: s.boxes } : {}) });
  try {
    for (const s of deck.slides) {
      if (s.kind === "section" || s.kind === "cover" || s.kind === "closing") {
        plan.push({ kind: s.kind, title: s.title ?? null, transition: s.transition, ...extra(s), ...text(s) });
      } else if (s.kind === "agenda") {
        plan.push({ kind: "agenda", title: s.title, transition: s.transition, items: agendaItems(deck.slides), ...extra(s) });
      } else if (s.kind === "scene") {
        const { frames: all } = await render(s.spec, s.params);
        if (all[0].frame === null) throw new Error(`${s.spec}: a scene needs options.frames`);
        // range: [first, last] shows only those frames (counted from 1), so one spec can run as two
        // scenes with their own titles and steps, and its pieces morph across the boundary.
        let frames = all;
        if (s.range) {
          const [a, b] = s.range;
          if (!(Number.isInteger(a) && Number.isInteger(b) && a >= 1 && b >= a && b <= all.length)) {
            throw new Error(`${s.spec}: range [${a}, ${b}] doesn't fit its ${all.length} frame(s); frames count from 1`);
          }
          frames = all.slice(a - 1, b);
        }
        if (s.frames && s.frames.length !== frames.length) {
          throw new Error(`${s.spec}: shows ${frames.length} frame(s)${s.range ? ` (range ${s.range.join("–")})` : ""}, but the deck gives ${s.frames.length} frame line(s)`);
        }
        const sceneId = plan.length;
        // The last frame's words in full (repeats included), then words only earlier frames show.
        const last = frames[frames.length - 1].texts ?? [];
        const earlier = frames.slice(0, -1).flatMap((f) => f.texts ?? []).filter((x, k, a) => !last.includes(x) && a.indexOf(x) === k);
        drawn.push({ at: plan.length + 1, to: plan.length + frames.length, title: s.title, spec: s.spec, texts: [...last, ...earlier] });
        for (const [i, f] of frames.entries()) {
          if (!f.manifest) throw new Error(`${s.spec}: frame ${i + 1} has no parts; name them with d.part()`);
          plan.push({
            kind: "content",
            scene: sceneId,
            title: s.title,
            transition: s.transition ?? "morph",
            transitionSet: s.transition !== undefined,
            steps: s.steps ? { items: s.steps, active: Math.min(i, s.steps.length - 1), desc: s.frames?.[i] ?? null } : null,
            pictures: pictures(f),
            charts: charts(s.charts, f.slots, `${s.spec} frame ${i + 1}`),
            tables: tables(s.tables, f.slots, `${s.spec} frame ${i + 1}`),
            area: STEPS_AREA,
            ...text(s),
          });
        }
      } else {
        let f = null;
        if (s.draw) {
          const { frames } = await render(s.draw, s.params);
          if (frames.length > 1) throw new Error(`${s.draw}: has frames; use deck.scene() for a Morph build`);
          f = frames[0];
          drawn.push({ at: plan.length + 1, to: plan.length + 1, title: s.title, spec: s.draw, texts: f.texts ?? [] });
        }
        plan.push({
          kind: "content",
          title: s.title ?? null,
          transition: s.transition ?? "morph",
          transitionSet: s.transition !== undefined,
          pictures: f ? pictures(f) : [],
          charts: charts(s.charts, f?.slots, s.draw ?? `slide "${s.title}"`),
          tables: tables(s.tables, f?.slots, s.draw ?? `slide "${s.title}"`),
          area: PLAIN_AREA,
          ...text(s),
        });
      }
    }
    counts.space = warnSpace(plan) + warnTables(plan, o.style ?? {});
    const rules = { ...rulesFor(input), ...(brief?.glossary ? { glossary: brief.glossary } : {}) };
    for (const d of drawn) {
      for (const msg of drawingLint(d.texts, rules, locale)) {
        console.log(`  story: slide ${d.at}${d.to > d.at ? `–${d.to}` : ""}: drawing: ${msg}`);
        counts.story += 1;
      }
    }
    writeText(path.join(work, "text.md"), plan, drawn);
    const moves = transitions(plan);
    if (session) await checkMotion(session.page, moves);
    counts.morph = printTransitions(moves);
    if (flags.motion && moves.some((t) => !t.faded)) {
      session ??= await openExcalidraw({ scale: 1 });
      const files = await renderMotion(session.page.context().browser(), moves.filter((t) => !t.faded), path.join(work, "motion"));
      console.log(`  ${files.length} transition(s) halfway -> ${shown(path.dirname(files[0]))}/`);
    }
  } finally {
    await session?.close();
  }

  fs.mkdirSync(work, { recursive: true });
  const planFile = path.join(work, "deck.json");
  const doc = { out, template: resolveTemplate(o.template, dir), master: o.master ?? 0, eaFont: o.eaFont ?? null, layouts: o.layouts ?? {}, style: o.style ?? {}, slideNumbers: o.slideNumbers ?? false, slides: plan };
  fs.writeFileSync(planFile, `${JSON.stringify(doc, null, 1)}\n`);
  python([planFile]);
  console.log(`  plan: ${shown(planFile)}`);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  console.log(`  warnings: ${counts.story} story, ${counts.layout} layout, ${counts.space} space, ${counts.morph} Morph${total ? "" : " (clean)"}`);
}

// The content area: between the step bar (or the title band) and the takeaway.
const STEPS_AREA = { x: 89, y: 270, w: 1742, h: 580 };
const PLAIN_AREA = { x: 89, y: 190, w: 1742, h: 660 };

// A content slide whose drawing leaves much of the content area empty: the drawing is too small for
// the room it has, or a band of the slide carries nothing. A scene builds up, so it's judged once, by
// everything its frames draw.
function warnSpace(plan) {
  let n = 0;
  const objs = (s) => [...(s.pictures ?? []), ...(s.charts ?? []), ...(s.tables ?? [])];
  plan.forEach((s, i) => {
    if (s.kind !== "content" || !s.area) return;
    if (s.scene !== undefined && plan[i + 1]?.scene === s.scene) {
      // An earlier frame of a build: it may hold less, but the stage should already be laid out.
      const own = objs(s).filter((o) => o.w * o.h > 400);
      if (own.length) {
        const bottom = Math.min(s.area.y + s.area.h, Math.max(...own.map((o) => o.y + o.h)));
        const blank = s.area.y + s.area.h - bottom;
        if (blank > 0.35 * s.area.h) {
          console.log(`  space: slide ${i + 1}: this frame leaves the lowest ${Math.round(blank)} px of the content area empty: lay the whole stage out from the scene's first frame, and fill it as the scene builds`);
          n += 1;
        }
      }
      return;
    }
    const items = (s.scene !== undefined ? plan.filter((p) => p.scene === s.scene).flatMap(objs) : objs(s)).filter((o) => o.w * o.h > 400);
    if (!items.length) return;
    const a = s.area;
    const x1 = Math.max(a.x, Math.min(...items.map((o) => o.x)));
    const y1 = Math.max(a.y, Math.min(...items.map((o) => o.y)));
    const x2 = Math.min(a.x + a.w, Math.max(...items.map((o) => o.x + o.w)));
    const y2 = Math.min(a.y + a.h, Math.max(...items.map((o) => o.y + o.h)));
    const used = Math.max(0, x2 - x1) * Math.max(0, y2 - y1) / (a.w * a.h);
    const below = a.y + a.h - y2;
    const msgs = [];
    if (used < 0.45) msgs.push(`the drawing spans ${Math.round(used * 100)}% of the content area: scale it up or give it more to show`);
    else if (below > 0.3 * a.h) msgs.push(`the lowest ${Math.round(below)} px of the content area are empty: spread the drawing down or move it to the middle`);
    for (const m of msgs) {
      console.log(`  space: slide ${i + 1}: ${m}`);
      n += 1;
    }
  });
  return n;
}

// Every word on every slide, drawings included, for the fact check and the language check: the
// outline has the slide text, this adds what the scenes and diagrams say.
function writeText(file, plan, drawn) {
  const lines = [];
  plan.forEach((s, i) => {
    const d = drawn.find((x) => x.at === i + 1);
    const scene = drawn.find((x) => x.at <= i + 1 && x.to >= i + 1);
    if (scene && scene.at !== i + 1) return; // a scene's text is listed once, at its first frame
    const n = scene && scene.to > scene.at ? `${scene.at}–${scene.to}` : `${i + 1}`;
    lines.push(`## ${n}. ${(s.title ?? "").replace(/\n/g, " ")}`);
    for (const [k, v] of [["takeaway", s.takeaway], ["limit", s.limit], ["source", s.source]]) if (v) lines.push(`- ${k}: ${v}`);
    if (s.steps?.desc !== undefined) {
      const frames = plan.filter((p) => p.scene !== undefined && p.scene === s.scene).map((p) => p.steps?.desc).filter(Boolean);
      frames.forEach((f, k) => lines.push(`- frame ${k + 1}: ${f}`));
    }
    for (const c of chartLines(s)) lines.push(`- ${c}`);
    for (const t of s.tables ?? []) for (const r of [t.header, ...(t.rows ?? [])].filter(Boolean)) lines.push(`- table: | ${r.map((c) => String(c ?? "").replace(/\n/g, " / ")).join(" | ")} |`);
    const texts = ((d ?? scene)?.texts ?? []).map((t) => t.replace(/\n/g, " ")).filter(Boolean);
    if (texts.length) lines.push(`- drawing (${(d ?? scene).spec}): ${texts.join(" / ")}`);
    lines.push("");
  });
  fs.writeFileSync(file, `${lines.join("\n")}\n`);
  console.log(`  text: ${shown(file)} (every slide's words, drawings included)`);
}

// Tables placed in a drawing's slot: a table grows to fit its rows, so it can run into the takeaway.
function warnTables(plan, style) {
  let n = 0;
  const takeawayY = { ...STYLE.takeaway, ...(style.takeaway ?? {}) }.y;
  plan.forEach((s, i) => {
    // Column charts: a category label wider than its column's room gets rotated by the viewer.
    for (const c of s.charts ?? []) {
      if ((c.type ?? "column").startsWith("bar") || !c.categories?.length) continue;
      const room = (c.w * 0.85) / c.categories.length - 8;
      const wide = c.categories.find((k) => String(k).split("\n").some((line) => width(line, c.font ?? 12) > room));
      if (wide) {
        console.log(`  space: slide ${i + 1}: chart "${c.label}": the label "${String(wide).replace(/\n/g, " ")}" is wider than its column, so it'll be drawn slanted: break it with \\n, shorten it, or use a bar chart`);
        n += 1;
      }
    }
    for (const t of s.tables ?? []) {
      // A table grows to fit its rows: it can run over a drawing placed under it.
      const grown = { x: t.x, y: t.y, w: t.w, h: tableHeight(t) };
      for (const p of s.pictures ?? []) {
        if (p.y < t.y + 10 || p.y >= t.y + t.h) continue; // only drawings that start inside its box, below its top
        const inter = Math.max(0, Math.min(p.x + p.w, grown.x + grown.w) - Math.max(p.x, grown.x)) * Math.max(0, Math.min(p.y + p.h, grown.y + grown.h) - Math.max(p.y, grown.y));
        if (inter > 400) {
          console.log(`  space: slide ${i + 1}: table "${t.label}" grows to y ${Math.round(grown.y + grown.h)}, over the drawing "${p.label}" at y ${Math.round(p.y)}: fit: true, fewer rows, or move the drawing`);
          n += 1;
        }
      }
      if (t.slot) for (const msg of tableCellWarnings(t)) {
        console.log(`  space: slide ${i + 1}: ${msg}`);
        n += 1;
      }
      const bottom = t.y + tableHeight(t);
      const limitY = s.takeaway ? takeawayY - 8 : 1040;
      if (bottom > limitY) {
        console.log(`  space: slide ${i + 1}: table "${t.label}" runs to y ${Math.round(bottom)}, past ${s.takeaway ? "the takeaway" : "the slide"} at ${limitY + 8}: fewer rows, shorter cells, a smaller font or more width`);
        n += 1;
      }
    }
  });
  return n;
}

// Slide images through LibreOffice, with a font config that sees the system's fonts (without it,
// Hangul renders blank), and a contact sheet of the whole deck.
function renderDeck(file, flags) {
  const deck = path.resolve(file);
  if (!fs.existsSync(deck)) throw new Error(`${file}: no such deck`);
  const which = (cmd, extra = []) => [cmd, ...extra].find((c) => { try { execFileSync("/bin/sh", ["-c", `command -v "${c}"`], { stdio: "ignore" }); return true; } catch { return fs.existsSync(c); } });
  const soffice = which("soffice", ["/Applications/LibreOffice.app/Contents/MacOS/soffice"]);
  if (!soffice) throw new Error("LibreOffice (soffice) isn't installed: brew install --cask libreoffice");
  const pdftoppm = which("pdftoppm", ["/opt/homebrew/bin/pdftoppm"]);
  if (!pdftoppm) throw new Error("pdftoppm isn't installed: brew install poppler");
  const out = path.join(deck.replace(/\.pptx$/, "") + ".build", "render");
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const conf = path.join(HOME, "fonts.conf");
  const dirs = ["/System/Library/Fonts", "/System/Library/Fonts/Supplemental", "/Library/Fonts", path.join(os.homedir(), "Library", "Fonts"),
    "/usr/share/fonts", "/usr/local/share/fonts", path.join(os.homedir(), ".fonts")].filter((d) => fs.existsSync(d));
  fs.writeFileSync(conf, `<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<fontconfig>\n${dirs.map((d) => `  <dir>${d}</dir>`).join("\n")}\n  <cachedir>${path.join(HOME, "fc-cache")}</cachedir>\n</fontconfig>\n`);
  const profile = `file://${path.join(HOME, "lo-profile")}`;
  execFileSync(soffice, [`-env:UserInstallation=${profile}`, "--headless", "--convert-to", "pdf", "--outdir", out, deck], {
    stdio: "ignore", env: { ...process.env, FONTCONFIG_FILE: conf },
  });
  const pdf = path.join(out, path.basename(deck).replace(/\.pptx$/, ".pdf"));
  if (!fs.existsSync(pdf)) throw new Error(`LibreOffice wrote no PDF for ${file}`);
  execFileSync(pdftoppm, ["-jpeg", "-r", String(flags.dpi ?? 100), pdf, path.join(out, "s")]);
  const images = fs.readdirSync(out).filter((f) => /^s-\d+\.jpg$/.test(f)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  // pdftoppm pads the number to the page count's width; make it two digits at least.
  const named = images.map((f) => {
    const to = `s-${String(Number(f.match(/\d+/)[0])).padStart(2, "0")}.jpg`;
    if (to !== f) fs.renameSync(path.join(out, f), path.join(out, to));
    return path.join(out, to);
  });
  python(["contact", path.join(out, "contact.jpg"), ...named]);
  console.log(`${named.length} slides -> ${shown(out)}/ (s-01.jpg …, contact.jpg, ${path.basename(pdf)})`);
}

async function main() {
  const { flags, inputs } = parseArgs(process.argv.slice(2));
  if (inputs[0] === "layouts" && inputs.length === 2) {
    python(["layouts", path.resolve(inputs[1])]);
    if (!flags.preview) return null;
    // One slide per layout, rendered: pick layouts by eye.
    const out = path.join(HOME, "preview", `${path.basename(inputs[1]).replace(/\.(pptx|potx)$/, "")}-layouts.pptx`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    python(["preview", path.resolve(inputs[1]), out]);
    return renderDeck(out, flags);
  }
  if (inputs[0] === "diff" && inputs.length === 3) return python(["diff", path.resolve(inputs[1]), path.resolve(inputs[2])]);
  if (inputs[0] === "render" && inputs.length === 2) return renderDeck(inputs[1], flags);
  if (inputs[0] === "templates" && inputs.length === 1) return listTemplates();
  if (inputs[0] === "outline" && inputs.length === 2) {
    const st = await story(inputs[1], flags);
    console.log(outline(st.deck.slides, st.brief, { blind: !!flags.blind }));
    if (!flags.blind) warnStory(inputs[1], st);
    return;
  }
  if (inputs.length !== 1) {
    console.error("usage: slides.mjs <deck.mjs> [--out FILE.pptx] [--locale ko] [--no-lint] [--motion]  |  outline <deck.mjs> [--blind]  |  layouts <template.pptx> [--preview]  |  render <deck.pptx> [--dpi 100]  |  diff <generated.pptx> <edited.pptx>  |  templates");
    process.exit(1);
  }
  await build(inputs[0], flags);
}

main().catch(fail);
