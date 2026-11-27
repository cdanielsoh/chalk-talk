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
  ...(s.tables ?? []).map((t) => ({ ...t, kind: "table", key: JSON.stringify([t.header, t.rows, t.mark]) })),
];
const centre = (o) => [o.x + o.w / 2, o.y + o.h / 2];
const near = (a, b) => Math.abs(a - b) < 0.5;
const samePlace = (a, b) => near(a.x, b.x) && near(a.y, b.y) && near(a.w, b.w) && near(a.h, b.h);

const label = (o) => o.label ?? o.name.replace(/^!!/, "");

// plan: the deck plan. A slide whose Morph would carry nothing over (no picture or chart matched)
// gets a fade instead, unless its transition was set to "morph" explicitly (s.transitionSet);
// then it's kept with a warning. Mutates plan[i].transition for the fade.
export function transitions(plan) {
  const out = [];
  for (let i = 1; i < plan.length; i += 1) {
    const prev = plan[i - 1];
    const s = plan[i];
    if (s.transition !== "morph") continue;
    const before = new Map(objects(prev).map((o, z) => [o.name, { ...o, z }]));
    const after = objects(s).map((o, z) => ({ ...o, z }));
    const t = { from: i, to: i + 1, holds: [], moves: [], crossfades: [], enters: [], leaves: [], warnings: [], pairs: [] };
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
    }
    for (const p of before.values()) {
      t.leaves.push(label(p));
      t.pairs.unshift({ from: p });
    }
    // Nothing carries over: Morph would just superimpose the two slides. A fade says the same honestly.
    const matched = t.holds.length + t.moves.length + t.crossfades.length;
    if (matched === 0 && (t.enters.length || t.leaves.length)) {
      if (!s.transitionSet) {
        s.transition = "fade";
        t.faded = true;
        out.push(t);
        continue;
      }
      t.warnings.push(`nothing carries over (${t.leaves.length} leave, ${t.enters.length} enter): Morph only superimposes the slides. Use a fade, or keep a piece on both`);
    }
    // A frame that mostly rewrites pieces where they stand reads like a slide swap: the audience reads
    // the new text instead of watching something happen.
    // Charts and tables don't count: Morph animates their values (a chart build-up), which is motion.
    const inPlace = t.pairs.filter(({ from, to }) => from && to && to.kind === "picture" && from.key !== to.key && samePlace(from, to)).map(({ to }) => label(to));
    const motion = t.moves.length + t.enters.length + (t.crossfades.length - inPlace.length);
    // Only within a scene: two results slides that share a frame are meant to look alike.
    const sameScene = s.scene !== undefined && s.scene === prev.scene;
    if (sameScene && inPlace.length >= 2 && inPlace.length > motion) {
      t.warnings.push(`${inPlace.join(", ")} change in place and little moves: this frame reads like a slide swap. Show the step with motion (morph.md, "What the eye follows")`);
    }
    out.push(t);
  }
  return out;
}

// Long lists are shortened.
const short = (names) => (names.length > 8 ? `${names.slice(0, 7).join(", ")} +${names.length - 7}` : names.join(", "));

// Prints one line per Morph transition with its warnings, and the fades on one line. Returns the
// number of warnings.
export function printTransitions(list) {
  let n = 0;
  const fades = [];
  for (const t of list) {
    if (t.faded) {
      fades.push(`${t.from}→${t.to}`);
      continue;
    }
    const parts = [["holds", t.holds], ["moves", t.moves], ["crossfades", t.crossfades], ["enters", t.enters], ["leaves", t.leaves]]
      .filter(([, k]) => k.length)
      .map(([k, names]) => `${k} ${short(names)}`);
    console.log(`  morph ${t.from}→${t.to}: ${parts.join(" · ") || "nothing matched (a plain fade)"}`);
    // A gather or shuffle is a note: fine when the storyboard asks for it, so it doesn't count.
    for (const w of t.warnings) {
      if (w.startsWith("note: ")) console.log(`    ${w}`);
      else {
        console.log(`    warning: ${w}`);
        n += 1;
      }
    }
  }
  if (fades.length) console.log(`  fade instead of Morph, as nothing carries over (set transition: "morph" to force it): ${fades.join(", ")}`);
  return n;
}

// Pixel checks, run in the browser on 1/4-scale alpha masks of every piece:
//  - a flight that runs over other content: the moving piece's opaque pixels land on another
//    piece's during the flight (at 1/4, 1/2, 3/4) clearly more than at its start or end, so pieces
//    that already sit inside a frame don't count;
//  - two pieces that swap stacking order while they overlap: Morph takes the new order at once, so
//    one jumps over the other;
//  - a piece entering or leaving under a piece that crossfades: it shows through halfway.
// Thin lines (group borders, rules, connectors under about 8 slide px) don't count as content a
// flight runs over, and a piece drawn under another passes behind it, which is fine.
// Adds warnings to the transitions in place.
const CROSS_MIN = 120; // overlapping pixels at 1/4 scale (about 1,900 slide pixels) worth a warning

export async function checkMotion(page, list) {
  const live = list.filter((t) => !t.faded);
  if (!live.length) return;
  const images = {};
  const piece = (o) => {
    if (!o) return null;
    if (o.kind === "picture") images[o.png] ??= dataUrl(o.png);
    return { src: o.kind === "picture" ? o.png : null, x: o.x, y: o.y, w: o.w, h: o.h, z: o.z };
  };
  // A piece that both moves and changes its picture: if it should stay put, something drawn in its
  // part changed size (an arrow, a label) and moved the picture's box.
  const resized = new Set(live.flatMap((t, k) => t.pairs.filter(({ from, to }) => from && to && from.key !== to.key && !samePlace(from, to)).map(({ to }) => `${k}:${label(to)}`)));
  const payload = live.map((t) => t.pairs.map(({ from, to }) => ({
    label: label(to ?? from),
    from: piece(from),
    to: piece(to),
    same: !!(from && to && from.key === to.key),
  })));
  const found = await page.evaluate(async ({ payload, images, CROSS_MIN }) => {
    const S = 0.25;
    const W = 480;
    const H = 270;
    const img = {};
    await Promise.all(Object.entries(images).map(([k, src]) => new Promise((ok) => {
      const im = new Image();
      im.onload = () => { img[k] = im; ok(); };
      im.onerror = ok;
      im.src = src;
    })));
    const cv = new OffscreenCanvas(W, H);
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    const at = (a, b, k) => (a && b ? { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, w: a.w + (b.w - a.w) * k, h: a.h + (b.h - a.h) * k } : a ?? b);
    const mask = (srcs, r) => {
      ctx.clearRect(0, 0, W, H);
      for (const s of srcs) {
        if (s && img[s]) ctx.drawImage(img[s], r.x * S, r.y * S, r.w * S, r.h * S);
        else if (!s) ctx.fillRect(r.x * S, r.y * S, r.w * S, r.h * S); // a chart: its box
      }
      const d = ctx.getImageData(0, 0, W, H).data;
      const raw = new Uint8Array(W * H);
      for (let i = 0; i < raw.length; i += 1) raw[i] = d[i * 4 + 3] > 24 ? 1 : 0; // low: a 2 px line is under a pixel at 1/4 scale
      // Keep a pixel only where at least 5 of its 3x3 neighbourhood is set: one-pixel lines (borders,
      // rules, connectors) drop out, filled shapes, icons and text blocks stay.
      const m = new Uint8Array(W * H);
      for (let y = 1; y < H - 1; y += 1) {
        for (let x = 1; x < W - 1; x += 1) {
          const i = y * W + x;
          if (!raw[i]) continue;
          const k = raw[i - W - 1] + raw[i - W] + raw[i - W + 1] + raw[i - 1] + raw[i] + raw[i + 1] + raw[i + W - 1] + raw[i + W] + raw[i + W + 1];
          m[i] = k >= 5 ? 1 : 0;
        }
      }
      return m;
    };
    const overlap = (a, b) => {
      let n = 0;
      for (let i = 0; i < a.length; i += 1) n += a[i] & b[i];
      return n;
    };
    // A piece at time k: matched pieces interpolate (a crossfade shows both images); entering pieces
    // sit at their end, leaving pieces at their start.
    const maskAt = (p, k) => mask(p.same ? [p.from.src] : [p.from?.src, p.to?.src].filter((s, i, a) => a.indexOf(s) === i && (s !== undefined)), at(p.from, p.to, k));
    const out = [];
    for (const pairs of payload) {
      const warn = [];
      const T = [0, 0.25, 0.5, 0.75, 1];
      const masks = pairs.map((p) => T.map((k) => maskAt(p, k)));
      const moving = pairs.map((p) => p.from && p.to && (Math.abs(p.from.x - p.to.x) > 0.5 || Math.abs(p.from.y - p.to.y) > 0.5 || Math.abs(p.from.w - p.to.w) > 0.5));
      // Only pieces on both slides count as obstacles: entering and leaving pieces are fading, so a
      // flight across them barely shows.
      const runs = [];
      const crossers = new Set();
      pairs.forEach((p, i) => {
        if (!moving[i]) return;
        const hits = {};
        let ends = 0;
        let flight = 0;
        pairs.forEach((q, j) => {
          if (j === i || !(q.from && q.to)) return;
          // Drawn under a piece that stays still, the flight passes behind it.
          if (!moving[j] && p.to.z < q.to.z) return;
          const o = T.map((_, k) => overlap(masks[i][k], masks[j][k]));
          const e = Math.max(o[0], o[4]);
          const f = Math.max(o[1], o[2], o[3]);
          ends += e;
          flight += f;
          if (f - e > CROSS_MIN / 3) {
            if (moving[j]) crossers.add(p.label).add(q.label);
            else hits[q.label] = f - e;
          }
        });
        if (flight - ends > CROSS_MIN && Object.keys(hits).length) {
          runs.push([p.label, Object.entries(hits).sort((a, b) => b[1] - a[1]).map(([n]) => n).slice(0, 4)]);
        }
      });
      // One piece over still content is a mistake to fix; several pieces moving across each other or
      // over the stage at once is usually a deliberate swap or gather, so it's one note, not a list.
      if (runs.length > 2 || crossers.size > 2) {
        const names = [...new Set([...runs.map(([n]) => n), ...crossers])];
        warn.push(`note: ${names.length} pieces cross other content on their way (${names.slice(0, 6).join(", ")}${names.length > 6 ? ", …" : ""}): fine for a deliberate gather or shuffle; otherwise stagger them across frames (--motion)`);
      } else {
        for (const [n, over] of runs) warn.push(`${n} runs over ${over.join(", ")} on its way: move it around them, change its start or end, or draw it under them`);
        if (crossers.size === 2) warn.push(`${[...crossers].join(" and ")} cross each other on their way: fine for a swap; otherwise move one around the other`);
      }
      // Stacking swaps between pieces on both slides that overlap during the move.
      const both = pairs.map((p, i) => [p, i]).filter(([p]) => p.from && p.to);
      for (let a = 0; a < both.length; a += 1) {
        for (let b = a + 1; b < both.length; b += 1) {
          const [p, i] = both[a];
          const [q, j] = both[b];
          if (Math.sign(p.from.z - q.from.z) === Math.sign(p.to.z - q.to.z)) continue;
          if (!moving[i] && !moving[j]) continue;
          const o = Math.max(...T.map((_, k) => overlap(masks[i][k], masks[j][k])));
          if (o > CROSS_MIN / 2) {
            const [hi, lo] = p.to.z > q.to.z ? [p, q] : [q, p];
            warn.push(`${hi.label} jumps above ${lo.label} (they swap stacking order while they overlap): draw them in the same order in both frames`);
          }
        }
      }
      // Pieces entering or leaving under a piece that crossfades show through it halfway.
      pairs.forEach((p, i) => {
        if (p.from && p.to) return;
        const z = (p.to ?? p.from).z;
        const side = p.to ? "to" : "from";
        pairs.forEach((q, j) => {
          if (!(q.from && q.to) || q.same || q[side].z <= z) return;
          const k = side === "to" ? 4 : 0;
          if (overlap(masks[i][k], masks[j][k]) > CROSS_MIN / 2) {
            warn.push(`${p.label} ${p.to ? "enters" : "leaves"} under ${q.label} while ${q.label} crossfades, so it shows through halfway: bring it in a frame earlier or later, or keep ${q.label} identical`);
          }
        });
      });
      out.push(warn);
    }
    return out;
  }, { payload, images, CROSS_MIN });
  live.forEach((t, k) => {
    for (const w of found[k]) {
      const who = w.match(/^(\S+) runs over/)?.[1];
      t.warnings.push(who && resized.has(`${k}:${who}`)
        ? `${w}. ${who} also changes its picture: if it shouldn't move, something in its part changed size (an arrow, a label); give that its own part`
        : w);
    }
  });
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
        layers.push(o.kind !== "picture"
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
