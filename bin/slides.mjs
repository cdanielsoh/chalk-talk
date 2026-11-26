#!/usr/bin/env node
// Build a PowerPoint deck from a deck spec, or list a template's layouts.
//
//   slides.mjs <deck.mjs> [--out FILE.pptx] [--locale ko] [--no-lint] [--motion]
//   slides.mjs outline <deck.mjs> [--locale ko]   the story only: titles, steps, frame lines, takeaways
//   slides.mjs layouts <template.pptx>
//   slides.mjs diff <generated.pptx> <edited.pptx>   what was changed by hand, to learn the house style
//
// A deck spec is an ES module without imports (see skills/slides/reference/api.md):
//
//   export const options = { template: "corp.pptx", layouts: { content: "Title Only" }, eaFont: "Apple SD Gothic Neo" };
//   export default function (deck, { t }) {
//     deck.section("RLM");
//     deck.scene("rlm.mjs", { title, steps: ["① …", "② …"], frames: ["what frame 1 shows", ...], takeaway });
//   }
//
// A scene is a draw spec with options.frames, rendered once per frame on the 1920x1080 deck canvas.
// Each part becomes a picture named "!!<scene>_<part>" at the part's place, so PowerPoint's Morph
// moves, resizes or crossfades it from frame to frame. Renders go to <out>.build/, next to the deck.
// Every build prints the story warnings and what each Morph transition does; --motion also writes
// each transition halfway through to <out>.build/motion/.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { PLUGIN_ROOT, PYTHON, SETUP, fail } from "../lib/home.mjs";
import { openExcalidraw } from "../lib/harness.mjs";
import { loadSpec, renderSpec, settings, shown } from "../lib/render.mjs";
import { checkMotion, printTransitions, renderMotion, transitions } from "../lib/slides/motion.mjs";
import { outline, storyLint } from "../lib/slides/story.mjs";

const BUILD = path.join(PLUGIN_ROOT, "lib", "slides", "build.py");

function python(args) {
  if (!fs.existsSync(PYTHON)) {
    console.error(`error: python-pptx is not installed. Run once: ${SETUP}`);
    process.exit(2);
  }
  execFileSync(PYTHON, [BUILD, ...args], { stdio: "inherit" });
}

class Deck {
  constructor(locale) {
    this.locale = locale;
    this.slides = [];
  }

  t(en, ko) {
    return this.locale === "ko" && ko !== undefined ? ko : en;
  }

  // A chapter divider. Fade by default, so the motion stops between chapters.
  section(title, o = {}) {
    this.slides.push({ kind: "section", title, transition: o.transition ?? "fade" });
  }

  // A Morph build: one slide per frame of the scene spec. o: title, steps (the breadcrumb items),
  // frames (one line per frame saying what it shows), takeaway, limit, source, transition.
  scene(spec, o = {}) {
    this.slides.push({ kind: "scene", spec, ...o });
  }

  // One content slide. o: title, draw (a draw spec without frames; its parts, or the whole drawing,
  // become pictures), charts ([{name, slot | x, y, w, h, type, categories, series, ...}]: native
  // charts, placed in the drawing's d.slot() or at the given pixels), takeaway, limit, source, transition.
  slide(o = {}) {
    this.slides.push({ kind: "slide", ...o });
  }
}

// A rendered frame's pictures: each part as "!!<spec>_<part>", or the whole drawing as "!!<spec>".
const pictures = (f) =>
  f.manifest
    ? Object.entries(f.manifest).map(([part, m]) => ({ name: `!!${f.name}_${part}`, label: part, png: path.resolve(m.png), x: m.x, y: m.y, w: m.w, h: m.h }))
    : [{ name: `!!${f.name}`, label: f.name, png: path.resolve(f.whole.png), x: f.whole.x, y: f.whole.y, w: f.whole.w, h: f.whole.h }];

// Native charts, placed in a slot of the drawing or at explicit pixels. The name is what Morph
// matches, so a chart that keeps its name on adjacent slides animates from one to the next.
function charts(list, slots, where) {
  return (list ?? []).map((c) => {
    const at = c.slot ? slots?.[c.slot] : c;
    if (!at || at.x === undefined) {
      const known = Object.keys(slots ?? {});
      throw new Error(`${where}: chart "${c.name ?? c.slot}" needs a slot from the drawing (${known.join(", ") || "none drawn"}) or x, y, w, h`);
    }
    if (!c.categories?.length || !c.series?.length) throw new Error(`${where}: chart "${c.name ?? c.slot}" needs categories and series`);
    const { slot, ...rest } = c;
    return { ...rest, name: `!!${c.name ?? slot}`, label: c.name ?? slot, x: at.x, y: at.y, w: at.w, h: at.h };
  });
}

function parseArgs(argv) {
  const flags = {};
  const inputs = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith("--")) inputs.push(a);
    else if (a === "--no-lint") flags.lint = false;
    else if (a === "--motion") flags.motion = true;
    else if (a === "--out" || a === "--locale") flags[a.slice(2)] = argv[++i];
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

const warnStory = (deck, brief, locale) => {
  for (const w of storyLint(deck.slides, { brief, locale })) console.log(`  story: ${w}`);
};

async function build(input, flags) {
  const { o, brief, locale, deck } = await story(input, flags);
  const dir = path.dirname(path.resolve(input));
  const at = (p) => (p ? path.resolve(dir, p) : null);
  // "{locale}" in options.out or --out becomes the locale, so each language gets its own deck.
  const named = (flags.out ? path.resolve(flags.out) : at(o.out)) ?? path.join(dir, `${path.basename(input).replace(/\.m?js$/, "")}.pptx`);
  const out = named.replaceAll("{locale}", locale);
  const work = out.replace(/\.pptx$/, "") + ".build";
  warnStory(deck, brief, locale);

  const plan = [];
  let session = null;
  // Draw specs render on the 1920x1080 deck canvas, into <work>/drawings.
  const render = async (file) => {
    const spec = at(file);
    const opts = (await loadSpec(spec)).options ?? {};
    if ((opts.preset ?? "deck") !== "deck") throw new Error(`${file}: slide drawings use the deck preset (1920x1080 slide pixels)`);
    session ??= await openExcalidraw({ scale: settings("deck").scale });
    const drawFlags = { locale, out: path.join(work, "drawings"), ...(flags.lint === false ? { lint: false } : {}) };
    return { frames: await renderSpec(session.page, spec, drawFlags), opts };
  };
  const text = (s) => ({ takeaway: s.takeaway ?? null, limit: s.limit ?? null, source: s.source ?? null });
  try {
    for (const s of deck.slides) {
      if (s.kind === "section") {
        plan.push(s);
      } else if (s.kind === "scene") {
        const { frames } = await render(s.spec);
        if (frames[0].frame === null) throw new Error(`${s.spec}: a scene needs options.frames`);
        if (s.frames && s.frames.length !== frames.length) {
          throw new Error(`${s.spec}: draws ${frames.length} frame(s), but the deck gives ${s.frames.length} frame line(s)`);
        }
        for (const [i, f] of frames.entries()) {
          if (!f.manifest) throw new Error(`${s.spec}: frame ${i + 1} has no parts; name them with d.part()`);
          plan.push({
            kind: "content",
            title: s.title,
            transition: s.transition ?? "morph",
            transitionSet: s.transition !== undefined,
            steps: s.steps ? { items: s.steps, active: Math.min(i, s.steps.length - 1), desc: s.frames?.[i] ?? null } : null,
            pictures: pictures(f),
            charts: charts(s.charts, f.slots, `${s.spec} frame ${i + 1}`),
            ...text(s),
          });
        }
      } else {
        let f = null;
        if (s.draw) {
          const { frames } = await render(s.draw);
          if (frames.length > 1) throw new Error(`${s.draw}: has frames; use deck.scene() for a Morph build`);
          f = frames[0];
        }
        plan.push({
          kind: "content",
          title: s.title ?? null,
          transition: s.transition ?? "morph",
          transitionSet: s.transition !== undefined,
          pictures: f ? pictures(f) : [],
          charts: charts(s.charts, f?.slots, s.draw ?? `slide "${s.title}"`),
          ...text(s),
        });
      }
    }
    const moves = transitions(plan);
    if (session) await checkMotion(session.page, moves);
    printTransitions(moves);
    if (flags.motion && moves.length) {
      session ??= await openExcalidraw({ scale: 1 });
      const files = await renderMotion(session.page.context().browser(), moves, path.join(work, "motion"));
      console.log(`  ${files.length} transition(s) halfway -> ${shown(path.dirname(files[0]))}/`);
    }
  } finally {
    await session?.close();
  }

  fs.mkdirSync(work, { recursive: true });
  const planFile = path.join(work, "deck.json");
  const doc = { out, template: at(o.template), eaFont: o.eaFont ?? null, layouts: o.layouts ?? {}, style: o.style ?? {}, slides: plan };
  fs.writeFileSync(planFile, `${JSON.stringify(doc, null, 1)}\n`);
  python([planFile]);
  console.log(`  plan: ${shown(planFile)}`);
}

async function main() {
  const { flags, inputs } = parseArgs(process.argv.slice(2));
  if (inputs[0] === "layouts" && inputs.length === 2) return python(["layouts", path.resolve(inputs[1])]);
  if (inputs[0] === "diff" && inputs.length === 3) return python(["diff", path.resolve(inputs[1]), path.resolve(inputs[2])]);
  if (inputs[0] === "outline" && inputs.length === 2) {
    const { brief, locale, deck } = await story(inputs[1], flags);
    console.log(outline(deck.slides, brief));
    return warnStory(deck, brief, locale);
  }
  if (inputs.length !== 1) {
    console.error("usage: slides.mjs <deck.mjs> [--out FILE.pptx] [--locale ko] [--no-lint] [--motion]  |  outline <deck.mjs>  |  layouts <template.pptx>  |  diff <generated.pptx> <edited.pptx>");
    process.exit(1);
  }
  await build(inputs[0], flags);
}

main().catch(fail);
