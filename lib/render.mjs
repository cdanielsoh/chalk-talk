// Rendering shared by bin/draw.mjs and bin/slides.mjs: a spec, scene or part to .excalidraw, PNG and SVG.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { box, C, Diagram, FADED, FONTS, GROUP_ICON, PRESETS } from "./diagram.mjs";
import { iconFile } from "./icons.mjs";
import { emptyBoxes, lint } from "./lint.mjs";

export function settings(preset, ...layers) {
  const p = preset ?? layers.map((l) => l?.preset).find(Boolean) ?? "deck";
  if (!PRESETS[p]) throw new Error(`unknown preset "${p}" (deck or doc)`);
  return Object.assign({ svg: false, lint: true }, PRESETS[p], ...layers);
}

// Paths under the working directory print relative, others absolute.
export const shown = (p) => (path.resolve(p).startsWith(process.cwd() + path.sep) ? path.relative(process.cwd(), p) : path.resolve(p));
const r1 = (n) => Math.round(n * 10) / 10;

const pngSize = (file) => {
  const b = fs.readFileSync(file);
  return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`;
};

export const loadSpec = async (input) => import(pathToFileURL(path.resolve(input)).href);

// Render the scene (or one part) to PNG, and SVG when asked. Returns its placement in scene pixels.
export async function shoot(page, scene, o, base, part) {
  const r = await page.evaluate(([s, opts]) => window.arch.renderSvg(s, opts), [
    scene,
    { part, background: o.background, pad: o.pad, hangul: o.hangul },
  ]);
  const png = `${base}.png`;
  const tmp = `${base}.tmp.png`; // write, then rename, so a watching viewer never sees half a PNG
  await page.locator("#out svg").screenshot({ path: tmp, omitBackground: !o.background });
  fs.renameSync(tmp, png);
  if (o.svg) fs.writeFileSync(`${base}.svg`, r.svg);
  if (!r.bold) console.log(`  warning: ${path.basename(base)}: bold skipped (the SVG's text didn't line up with the elements)`);
  return { png, x: r.x, y: r.y, w: r.w, h: r.h };
}

// Empty text is dropped when the scene is drawn, so it doesn't make a part: a part whose only text is
// "" in one frame is simply absent from that frame.
const partsOf = (scene) => [...new Set(scene.elements.filter((e) => !e.isDeleted && !(e.type === "text" && !e.text)).map((e) => e.customData?.part).filter(Boolean))];

// Renders the whole scene, then each part on its own. Returns the whole render's placement and the
// parts manifest (null without parts), in drawing order: later parts sit on top.
export async function renderScene(page, scene, o, base) {
  fs.mkdirSync(path.dirname(base), { recursive: true });
  const m = await shoot(page, scene, o, base);
  console.log(`${shown(m.png)} ${pngSize(m.png)} (${r1(m.w)}x${r1(m.h)} scene px @${o.scale}x)`);
  const parts = partsOf(scene);
  let manifest = null;
  if (parts.length) {
    const dir = `${base}.parts`;
    fs.rmSync(dir, { recursive: true, force: true }); // a part dropped from the spec must not linger
    fs.mkdirSync(dir, { recursive: true });
    manifest = {};
    for (const p of parts) manifest[p] = await shoot(page, scene, o, path.join(dir, p), p);
    fs.writeFileSync(path.join(dir, "manifest.json"), `${JSON.stringify(manifest, null, 1)}\n`);
    console.log(`  ${parts.length} parts -> ${shown(dir)}/ (${parts.join(", ")})`);
  }
  const warnings = o.lint ? lint(scene, { minFont: o.minFont }) : [];
  for (const w of warnings) console.log(`  warning: ${w}`);
  return { whole: m, manifest, warnings };
}

export const writeScene = (file, scene) => fs.writeFileSync(file, `${JSON.stringify(scene, null, 1)}\n`);

// options.frames (a count, or an array of frame names) draws the spec once per frame, with `frame`
// (0-based) in the kit, to <name>.f1, <name>.f2, ... A part keeps its name from frame to frame.
const frameList = (frames) => {
  if (frames === undefined || frames === null) return [null];
  const list = Array.isArray(frames) ? frames : Array.from({ length: frames }, (_, i) => i + 1);
  if (list.length === 0) throw new Error("options.frames is empty");
  return list;
};

// Returns one entry per locale and frame: {locale, frame, frameName, name, base, whole, manifest, slots}.
export async function renderSpec(page, input, flags = {}) {
  const mod = await loadSpec(input);
  if (typeof mod.default !== "function") throw new Error(`${input}: export default function (d, kit) { ... }`);
  const o = settings(flags.preset, mod.options, flags);
  const name = flags.name ?? mod.options?.name ?? path.basename(input).replace(/\.m?js$/, "");
  // flags.stem: the file name when one spec renders twice with different params (the Morph name stays).
  const stemName = flags.stem ?? name;
  const declared = mod.options?.locales ?? ["en"];
  const locales = flags.locale ? flags.locale.split(",") : declared;
  const frames = frameList(mod.options?.frames);
  const out = flags.out ?? path.dirname(input);
  const results = [];
  const measure = (items) => page.evaluate((it) => window.arch.wrapLines(it), items);
  for (const locale of locales) {
    for (const [i, frameName] of frames.entries()) {
      const frame = frameName === null ? null : i;
      const d = new Diagram({ ...o, prefix: name, locale, measure });
      await mod.default(d, { C, FONTS, FADED, GROUP_ICON, box, t: d.t.bind(d), locale, frame, frameName, frames: frames.length, params: flags.params ?? {} });
      const built = d.build();
      const files = Object.fromEntries(built.icons.map((n) => [n, iconFile(n)]));
      const scene = await page.evaluate(([sk, f]) => window.arch.buildScene(sk, f), [built.skeleton, files]);
      const stem = declared.length > 1 || locale !== "en" ? `${stemName}.${locale}` : stemName;
      const base = path.join(out, frame === null ? stem : `${stem}.f${i + 1}`);
      fs.mkdirSync(out, { recursive: true });
      writeScene(`${base}.excalidraw`, scene);
      const { whole, manifest, warnings } = await renderScene(page, scene, o, base);
      // Empty boxes only on the finished drawing: a scene's earlier frames may set a stage to fill.
      if (o.lint && i === frames.length - 1) {
        for (const w of emptyBoxes(scene, built.slots)) {
          console.log(`  warning: ${w}`);
          warnings.push(w);
        }
      }
      const texts = scene.elements.filter((e) => e.type === "text" && !e.isDeleted && !e.customData?.hidden).map((e) => e.text);
      results.push({ locale, frame, frameName, name, base, whole, manifest, slots: built.slots, warnings, texts });
    }
  }
  return results;
}
