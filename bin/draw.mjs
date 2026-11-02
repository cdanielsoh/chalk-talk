#!/usr/bin/env node
// Render an architecture diagram from one of three inputs:
//
//   draw.mjs <spec.mjs>           layout script using lib/diagram.mjs (see skills/draw/reference/api.md)
//                                 -> <name>.excalidraw, <name>.png [, .svg] [, <name>.parts/ with manifest.json]
//   draw.mjs <components.json>    the deck builders' format {pad, components: {name: [skeleton]}, files}
//                                 -> <out>/<name>.png|.svg|.excalidraw and manifest.json (default out: <dir>/render)
//   draw.mjs <file.excalidraw>    an existing drawing, e.g. after editing it on excalidraw.com
//                                 -> <name>.png [, .svg] [, parts]
//
// Options (a spec can set them in `export const options`; flags win):
//   --out DIR                 output directory (default: next to the input)
//   --name NAME               output base name (default: the input's)
//   --preset deck|doc         deck (default): Nunito, transparent 3x PNG, gothic Hangul
//                             doc: Excalifont, white 2x PNG, hand-drawn Hangul
//   --locale en,ko            locales to draw (default: the spec's options.locales, else en)
//   --scale N  --pad N  --font nunito|excalifont  --hangul gothic|handwritten
//   --transparent | --background   --svg | --no-svg   --lint | --no-lint
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { box, C, Diagram, FADED, FONTS, GROUP_ICON, PRESETS } from "../lib/diagram.mjs";
import { openExcalidraw } from "../lib/harness.mjs";
import { fail } from "../lib/home.mjs";
import { iconFile } from "../lib/icons.mjs";
import { lint } from "../lib/lint.mjs";

function parseArgs(argv) {
  const flags = {};
  const inputs = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith("--")) inputs.push(a);
    else if (a === "--transparent") flags.background = false;
    else if (a === "--background") flags.background = true;
    else if (a === "--svg" || a === "--lint") flags[a.slice(2)] = true;
    else if (a === "--no-svg" || a === "--no-lint") flags[a.slice(5)] = false;
    else if (["--out", "--name", "--preset", "--locale", "--scale", "--pad", "--font", "--hangul"].includes(a)) flags[a.slice(2)] = argv[++i];
    else throw new Error(`unknown option ${a}`);
  }
  for (const k of ["scale", "pad"]) if (flags[k] !== undefined) flags[k] = Number(flags[k]);
  return { flags, inputs };
}

function settings(preset, ...layers) {
  const p = preset ?? layers.map((l) => l?.preset).find(Boolean) ?? "deck";
  if (!PRESETS[p]) throw new Error(`unknown preset "${p}" (deck or doc)`);
  return Object.assign({ svg: false, lint: true }, PRESETS[p], ...layers);
}

// Paths under the working directory print relative, others absolute.
const shown = (p) => (path.resolve(p).startsWith(process.cwd() + path.sep) ? path.relative(process.cwd(), p) : path.resolve(p));
const r1 = (n) => Math.round(n * 10) / 10;

const pngSize = (file) => {
  const b = fs.readFileSync(file);
  return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`;
};

// Render the scene (or one part) to PNG, and SVG when asked. Returns its placement in scene pixels.
async function shoot(page, scene, o, base, part) {
  const r = await page.evaluate(([s, opts]) => window.arch.renderSvg(s, opts), [
    scene,
    { part, background: o.background, pad: o.pad, hangul: o.hangul },
  ]);
  const png = `${base}.png`;
  const tmp = `${base}.tmp.png`; // write, then rename, so a watching viewer never sees half a PNG
  await page.locator("#out svg").screenshot({ path: tmp, omitBackground: !o.background });
  fs.renameSync(tmp, png);
  if (o.svg) fs.writeFileSync(`${base}.svg`, r.svg);
  return { png, x: r.x, y: r.y, w: r.w, h: r.h };
}

const partsOf = (scene) => [...new Set(scene.elements.filter((e) => !e.isDeleted).map((e) => e.customData?.part).filter(Boolean))];

async function renderScene(page, scene, o, base) {
  fs.mkdirSync(path.dirname(base), { recursive: true });
  const m = await shoot(page, scene, o, base);
  console.log(`${shown(m.png)} ${pngSize(m.png)} (${r1(m.w)}x${r1(m.h)} scene px @${o.scale}x)`);
  const parts = partsOf(scene);
  if (parts.length) {
    const dir = `${base}.parts`;
    fs.mkdirSync(dir, { recursive: true });
    const manifest = {};
    for (const p of parts) manifest[p] = await shoot(page, scene, o, path.join(dir, p), p);
    fs.writeFileSync(path.join(dir, "manifest.json"), `${JSON.stringify(manifest, null, 1)}\n`);
    console.log(`  ${parts.length} parts -> ${shown(dir)}/ (${parts.join(", ")})`);
  }
  if (o.lint) for (const w of lint(scene)) console.log(`  warning: ${w}`);
}

const writeScene = (file, scene) => fs.writeFileSync(file, `${JSON.stringify(scene, null, 1)}\n`);

async function fromSpec(page, input, flags) {
  const mod = await import(pathToFileURL(path.resolve(input)).href);
  if (typeof mod.default !== "function") throw new Error(`${input}: export default function (d, kit) { ... }`);
  const o = settings(flags.preset, mod.options, flags);
  const name = flags.name ?? mod.options?.name ?? path.basename(input).replace(/\.m?js$/, "");
  const declared = mod.options?.locales ?? ["en"];
  const locales = flags.locale ? flags.locale.split(",") : declared;
  const out = flags.out ?? path.dirname(input);
  for (const locale of locales) {
    const d = new Diagram({ ...o, prefix: name, locale });
    await mod.default(d, { C, FONTS, FADED, GROUP_ICON, box, t: d.t.bind(d), locale });
    const built = d.build();
    const files = Object.fromEntries(built.icons.map((n) => [n, iconFile(n)]));
    const scene = await page.evaluate(([sk, f]) => window.arch.buildScene(sk, f), [built.skeleton, files]);
    const base = path.join(out, declared.length > 1 || locale !== "en" ? `${name}.${locale}` : name);
    fs.mkdirSync(out, { recursive: true });
    writeScene(`${base}.excalidraw`, scene);
    await renderScene(page, scene, o, base);
  }
}

// The deck builders' components.json (or a bare skeleton array): one scene per component, rendered
// at its own scene coordinates, with the offsets in manifest.json for placing it on a slide.
async function fromComponents(page, input, flags) {
  const spec = JSON.parse(fs.readFileSync(input, "utf8"));
  const name = flags.name ?? path.basename(input, ".json");
  const components = Array.isArray(spec) ? { [name]: spec } : (spec.components ?? { [name]: spec.elements });
  const o = settings(flags.preset, { svg: true, lint: false, pad: spec.pad ?? 8 }, flags);
  const out = flags.out ?? path.join(path.dirname(input), "render");
  fs.mkdirSync(out, { recursive: true });
  const manifest = {};
  for (const [comp, skeleton] of Object.entries(components)) {
    const scene = await page.evaluate(([sk, f]) => window.arch.buildScene(sk, f), [skeleton, spec.files ?? {}]);
    writeScene(path.join(out, `${comp}.excalidraw`), scene);
    manifest[comp] = await shoot(page, scene, o, path.join(out, comp));
    if (o.lint) for (const w of lint(scene)) console.log(`  ${comp}: warning: ${w}`);
    process.stdout.write(".");
  }
  fs.writeFileSync(path.join(out, "manifest.json"), JSON.stringify(manifest, null, 1));
  console.log(`\n${Object.keys(manifest).length} components -> ${out}`);
}

async function fromExcalidraw(page, input, flags) {
  const scene = JSON.parse(fs.readFileSync(input, "utf8"));
  const o = settings(flags.preset, flags);
  const name = flags.name ?? path.basename(input, ".excalidraw");
  await renderScene(page, scene, o, path.join(flags.out ?? path.dirname(input), name));
}

async function main() {
  const { flags, inputs } = parseArgs(process.argv.slice(2));
  if (inputs.length === 0) {
    console.error("usage: draw.mjs <spec.mjs | components.json | file.excalidraw> [...] [options]  (see the header of this file)");
    process.exit(1);
  }
  const scale = flags.scale ?? null;
  // One browser per device scale; inputs that don't fix one use their preset's.
  const jobs = inputs.map((input) => ({ input, kind: path.extname(input) }));
  let session = null;
  try {
    for (const { input, kind } of jobs) {
      const want = scale ?? (kind === ".mjs" || kind === ".js"
        ? settings(flags.preset, (await import(pathToFileURL(path.resolve(input)).href)).options, flags).scale
        : settings(flags.preset, flags).scale);
      if (!session || session.scale !== want) {
        await session?.close();
        session = { ...(await openExcalidraw({ scale: want })), scale: want };
      }
      if (kind === ".mjs" || kind === ".js") await fromSpec(session.page, input, flags);
      else if (kind === ".json") await fromComponents(session.page, input, flags);
      else if (kind === ".excalidraw") await fromExcalidraw(session.page, input, flags);
      else throw new Error(`${input}: expected .mjs, .json or .excalidraw`);
    }
  } finally {
    await session?.close();
  }
}

main().catch(fail);
