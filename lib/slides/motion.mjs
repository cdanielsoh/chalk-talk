// What Morph will do between adjacent slides, from the deck plan: a summary per transition, warnings,
// and (with --motion) a picture of each transition halfway through.
//
// Morph matches objects by name between a slide and the one before it, and only then. A matched
// picture holds (same place, same image), moves (same image, new place or size) or crossfades (new
// image); an unmatched one enters or leaves with a fade.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const hashes = new Map();
const hashOf = (file) => {
  if (!hashes.has(file)) hashes.set(file, crypto.createHash("sha1").update(fs.readFileSync(file)).digest("hex"));
  return hashes.get(file);
};

const objects = (s) => [
  ...(s.pictures ?? []).map((p) => ({ ...p, kind: "picture", key: hashOf(p.png) })),
  ...(s.charts ?? []).map((c) => ({ ...c, kind: "chart", key: JSON.stringify([c.type, c.categories, c.series]) })),
];
const centre = (o) => [o.x + o.w / 2, o.y + o.h / 2];
const near = (a, b) => Math.abs(a - b) < 0.5;
const samePlace = (a, b) => near(a.x, b.x) && near(a.y, b.y) && near(a.w, b.w) && near(a.h, b.h);

// A flight longer than this (slide pixels) probably crosses other content on its way.
const LONG_FLIGHT = 900;

export function transitions(plan) {
  const out = [];
  for (let i = 1; i < plan.length; i += 1) {
    const prev = plan[i - 1];
    const s = plan[i];
    if (s.transition !== "morph") continue;
    const before = new Map(objects(prev).map((o) => [o.name, o]));
    const after = objects(s);
    const t = { from: i, to: i + 1, holds: [], moves: [], crossfades: [], enters: [], leaves: [], warnings: [], pairs: [] };
    const label = (o) => o.label ?? o.name.replace(/^!!/, "");
    for (const o of after) {
      const p = before.get(o.name);
      if (!p) {
        t.enters.push(label(o));
        t.pairs.push({ to: o });
        continue;
      }
      before.delete(o.name);
      t.pairs.push({ from: p, to: o });
      if (p.key !== o.key) t.crossfades.push(label(o));
      else if (samePlace(p, o)) t.holds.push(label(o));
      else t.moves.push(label(o));
      const [x0, y0] = centre(p);
      const [x1, y1] = centre(o);
      if (Math.hypot(x1 - x0, y1 - y0) > LONG_FLIGHT) t.warnings.push(`${label(o)} flies ${Math.round(Math.hypot(x1 - x0, y1 - y0))} px; check it doesn't cross other content (--motion)`);
    }
    for (const p of before.values()) {
      t.leaves.push(label(p));
      t.pairs.unshift({ from: p });
    }
    // A frame that mostly rewrites pieces where they stand reads like a slide swap: the audience reads
    // the new text instead of watching something happen.
    const inPlace = t.pairs.filter(({ from, to }) => from && to && from.key !== to.key && samePlace(from, to)).map(({ to }) => label(to));
    const motion = t.moves.length + t.enters.length + (t.crossfades.length - inPlace.length);
    if (inPlace.length >= 2 && inPlace.length > motion) {
      t.warnings.push(`${inPlace.join(", ")} change in place and little moves: this frame reads like a slide swap. Show the step with motion (morph.md, "What the eye follows")`);
    }
    out.push(t);
  }
  return out;
}

// Long lists are shortened.
const short = (names) => (names.length > 8 ? `${names.slice(0, 7).join(", ")} +${names.length - 7}` : names.join(", "));

export function printTransitions(list) {
  for (const t of list) {
    const parts = [["holds", t.holds], ["moves", t.moves], ["crossfades", t.crossfades], ["enters", t.enters], ["leaves", t.leaves]]
      .filter(([, n]) => n.length)
      .map(([k, n]) => `${k} ${short(n)}`);
    console.log(`  morph ${t.from}→${t.to}: ${parts.join(" · ") || "nothing matched (a plain fade)"}`);
    for (const w of t.warnings) console.log(`    warning: ${w}`);
  }
}

const dataUrl = (file) => `data:image/png;base64,${fs.readFileSync(file).toString("base64")}`;
const lerp = (a, b, k) => a + (b - a) * k;
const rect = (o) => `left:${o.x}px;top:${o.y}px;width:${o.w}px;height:${o.h}px`;

// The slide halfway through each transition, at half size: matched pieces at their midpoint
// (crossfades as both images at half opacity), entering and leaving pieces at half opacity, and
// each move's path from its start (dashed box) to its end (solid box).
export async function renderMotion(browser, list, dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 0.5 });
  const files = [];
  try {
    for (const t of list) {
      const layers = [];
      const marks = [];
      const draw = (o, at, opacity) =>
        layers.push(o.kind === "chart"
          ? `<div class="chart" style="${rect(at)};opacity:${opacity}">${o.label ?? o.name}</div>`
          : `<img src="${dataUrl(o.png)}" style="${rect(at)};opacity:${opacity}">`);
      for (const { from, to } of t.pairs) {
        if (from && to) {
          const mid = { x: lerp(from.x, to.x, 0.5), y: lerp(from.y, to.y, 0.5), w: lerp(from.w, to.w, 0.5), h: lerp(from.h, to.h, 0.5) };
          if (from.key === to.key) draw(to, mid, 1);
          else {
            draw(from, mid, 0.5);
            draw(to, mid, 0.5);
          }
          if (!samePlace(from, to)) {
            const [x0, y0] = centre(from);
            const [x1, y1] = centre(to);
            marks.push(`<rect x="${from.x}" y="${from.y}" width="${from.w}" height="${from.h}" class="start"/>`,
              `<rect x="${to.x}" y="${to.y}" width="${to.w}" height="${to.h}" class="end"/>`,
              `<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}"/>`);
          }
        } else draw(from ?? to, from ?? to, 0.5);
      }
      const html = `<!doctype html><html><head><style>
        body { margin: 0; width: 1920px; height: 1080px; background: #fff; position: relative; overflow: hidden; font: 28px sans-serif; }
        img, .chart { position: absolute; }
        .chart { background: #e7f5ff; border: 2px solid #74c0fc; display: flex; align-items: center; justify-content: center; color: #1971c2; }
        svg { position: absolute; inset: 0; }
        rect { fill: none; stroke-width: 3; } .start { stroke: #f08c00; stroke-dasharray: 10 8; } .end { stroke: #2f9e44; }
        line { stroke: #f08c00; stroke-width: 3; }
        .tag { position: absolute; left: 24px; top: 16px; color: #6b7280; }
      </style></head><body>${layers.join("")}
        <svg viewBox="0 0 1920 1080">${marks.join("")}</svg>
        <div class="tag">morph ${t.from}→${t.to}, halfway · dashed: start · solid: end</div></body></html>`;
      await page.setContent(html, { waitUntil: "load" });
      const file = path.join(dir, `${String(t.from).padStart(2, "0")}-${String(t.to).padStart(2, "0")}.png`);
      await page.screenshot({ path: file });
      files.push(file);
    }
  } finally {
    await page.close();
  }
  return files;
}
