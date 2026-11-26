#!/usr/bin/env node
// Render an architecture diagram from one of three inputs:
//
//   draw.mjs <spec.mjs>           layout script using lib/diagram.mjs (see skills/draw/reference/api.md)
//                                 -> <name>.excalidraw, <name>.png [, .svg] [, <name>.parts/ with manifest.json]
//                                 With options.frames: one of each per frame, <name>.f1, <name>.f2, ...
//   draw.mjs <components.json>    the deck builders' format {pad, components: {name: [skeleton]}, files}
//                                 -> <out>/<name>.png|.svg|.excalidraw and manifest.json (default out: <dir>/render)
//   draw.mjs <file.excalidraw>    an existing drawing, e.g. after editing it on excalidraw.com
//                                 -> <name>.png [, .svg] [, parts]
//
// Options (a spec can set them in `export const options`; flags win):
//   --out DIR                 output directory (default: next to the input)
//   --name NAME               output base name (default: the input's)
//   --params JSON             the params a deck slide passes to the spec (kit.params)
//   --preset deck|doc         deck (default): Nunito, transparent 3x PNG, gothic Hangul
//                             doc: Excalifont, white 2x PNG, hand-drawn Hangul
//   --locale en,ko            locales to draw (default: the spec's options.locales, else en)
//   --scale N  --pad N  --font nunito|excalifont  --hangul gothic|handwritten
//   --transparent | --background   --svg | --no-svg   --lint | --no-lint
import fs from "node:fs";
import path from "node:path";
import { openExcalidraw } from "../lib/harness.mjs";
import { fail } from "../lib/home.mjs";
import { lint } from "../lib/lint.mjs";
import { loadSpec, renderScene, renderSpec, settings, shoot, writeScene } from "../lib/render.mjs";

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
    else if (a === "--params") flags.params = JSON.parse(argv[++i]); // what a deck slide passes as params
    else throw new Error(`unknown option ${a}`);
  }
  for (const k of ["scale", "pad"]) if (flags[k] !== undefined) flags[k] = Number(flags[k]);
  return { flags, inputs };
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
        ? settings(flags.preset, (await loadSpec(input)).options, flags).scale
        : settings(flags.preset, flags).scale);
      if (!session || session.scale !== want) {
        await session?.close();
        session = { ...(await openExcalidraw({ scale: want })), scale: want };
      }
      if (kind === ".mjs" || kind === ".js") await renderSpec(session.page, input, flags);
      else if (kind === ".json") await fromComponents(session.page, input, flags);
      else if (kind === ".excalidraw") await fromExcalidraw(session.page, input, flags);
      else throw new Error(`${input}: expected .mjs, .json or .excalidraw`);
    }
  } finally {
    await session?.close();
  }
}

main().catch(fail);
