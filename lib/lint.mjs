// Geometry checks on a finished scene: overlapping labels and icons, text cut by a box border,
// arrows running through labels or icons, and arrows crossing each other. Prints warnings from
// bin/draw.mjs; never fails the run.

const PAD = 1;

function rectOf(el) {
  return { x1: el.x, y1: el.y, x2: el.x + el.width, y2: el.y + el.height };
}

function shrink(r, d) {
  return { x1: r.x1 + d, y1: r.y1 + d, x2: r.x2 - d, y2: r.y2 - d };
}

function intersects(a, b) {
  return a.x1 < b.x2 - PAD && b.x1 < a.x2 - PAD && a.y1 < b.y2 - PAD && b.y1 < a.y2 - PAD;
}

function contains(outer, inner) {
  return inner.x1 >= outer.x1 && inner.x2 <= outer.x2 && inner.y1 >= outer.y1 && inner.y2 <= outer.y2;
}

function segments(arrow) {
  const pts = arrow.points.map(([px, py]) => [arrow.x + px, arrow.y + py]);
  const out = [];
  for (let i = 1; i < pts.length; i += 1) out.push([pts[i - 1], pts[i]]);
  return out;
}

function segHitsRect([[x1, y1], [x2, y2]], r) {
  // Axis-aligned segments only (the diagrams use right angles); sample diagonals.
  const steps = Math.max(2, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 2));
  for (let i = 0; i <= steps; i += 1) {
    const x = x1 + ((x2 - x1) * i) / steps;
    const y = y1 + ((y2 - y1) * i) / steps;
    if (x > r.x1 && x < r.x2 && y > r.y1 && y < r.y2) return true;
  }
  return false;
}

function segCross(a, b) {
  const [[ax1, ay1], [ax2, ay2]] = a;
  const [[bx1, by1], [bx2, by2]] = b;
  const d = (ax2 - ax1) * (by2 - by1) - (ay2 - ay1) * (bx2 - bx1);
  if (Math.abs(d) < 1e-9) return false;
  const t = ((bx1 - ax1) * (by2 - by1) - (by1 - ay1) * (bx2 - bx1)) / d;
  const u = ((bx1 - ax1) * (ay2 - ay1) - (by1 - ay1) * (ax2 - ax1)) / d;
  return t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98;
}

const label = (el) => (el.type === "text" ? JSON.stringify(el.text.replace(/\n/g, " ").slice(0, 40)) : `${el.type}:${el.fileId ?? el.id}`);

// o.minFont: the smallest text size that reads on the target (the deck preset's 20 px is 10 pt).
export function lint(scene, o = {}) {
  // Parts marked hidden (d.part(name, { hidden: true })) are covered on purpose.
  const els = scene.elements.filter((e) => !e.isDeleted && !e.customData?.hidden);
  const texts = els.filter((e) => e.type === "text");
  const images = els.filter((e) => e.type === "image");
  const rects = els.filter((e) => e.type === "rectangle" && e.strokeColor !== "transparent");
  const arrows = els.filter((e) => e.type === "arrow");
  const warnings = [];

  const solids = [...texts, ...images];
  for (let i = 0; i < solids.length; i += 1) {
    for (let j = i + 1; j < solids.length; j += 1) {
      if (intersects(rectOf(solids[i]), rectOf(solids[j]))) warnings.push(`overlap: ${label(solids[i])} and ${label(solids[j])}`);
    }
  }
  for (const t of texts) {
    const tr = rectOf(t);
    for (const r of rects) {
      if (t.containerId === r.id) continue;
      const rr = rectOf(r);
      if (intersects(tr, rr) && !contains(rr, tr)) warnings.push(`text cut by box border: ${label(t)}`);
    }
  }
  for (const a of arrows) {
    for (const s of segments(a)) {
      for (const t of texts) {
        if (t.containerId === a.id) continue;
        if (segHitsRect(s, shrink(rectOf(t), 1))) warnings.push(`arrow through text: ${label(t)}`);
      }
      for (const im of images) {
        if (segHitsRect(s, shrink(rectOf(im), 4))) warnings.push(`arrow through icon: ${label(im)}`);
      }
    }
  }
  for (let i = 0; i < arrows.length; i += 1) {
    for (let j = i + 1; j < arrows.length; j += 1) {
      const crosses = segments(arrows[i]).some((s) => segments(arrows[j]).some((u) => segCross(s, u)));
      if (crosses) warnings.push(`arrows cross: ${arrows[i].id} and ${arrows[j].id}`);
    }
  }
  if (o.minFont) {
    for (const t of texts) {
      if (t.fontSize < o.minFont - 0.01) warnings.push(`text under ${o.minFont} px (${o.minFont / 2} pt on a slide): ${label(t)} is ${t.fontSize} px`);
    }
  }
  return [...new Set(warnings)];
}
