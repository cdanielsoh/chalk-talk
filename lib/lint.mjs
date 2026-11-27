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
  const all = scene.elements.filter((e) => !e.isDeleted);
  const els = all.filter((e) => !e.customData?.hidden);
  const texts = els.filter((e) => e.type === "text");
  const images = els.filter((e) => e.type === "image");
  const rects = els.filter((e) => e.type === "rectangle" && e.strokeColor !== "transparent");
  const arrows = els.filter((e) => e.type === "arrow" || (e.type === "line" && e.points?.length >= 2));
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
  // A hidden piece is only hidden under an opaque cover: under a faded or translucent one it shows.
  const hiddenParts = new Map();
  all.forEach((e, i) => {
    if (!e.customData?.hidden) return;
    const r = rectOf(e);
    const cover = all.slice(i + 1).find((c) => !c.customData?.hidden && c.customData?.part !== e.customData?.part && (c.opacity ?? 100) < 100 && contains(rectOf(c), r));
    if (cover && !hiddenParts.has(e.customData.part)) hiddenParts.set(e.customData.part, cover.customData?.part ?? cover.id);
  });
  for (const [p, c] of hiddenParts) warnings.push(`hidden part "${p}" waits under "${c}", which is drawn faded, so it shows through: keep the cover opaque (fade only its labels, in a part of their own)`);
  // A hidden piece that nothing drawn later covers sits on top, in plain view. A box's label is drawn
  // with its box, wherever it sits in the element list.
  const index = new Map(all.map((e, i) => [e.id, i]));
  const order = (e) => (e.containerId && index.has(e.containerId) ? index.get(e.containerId) + 0.5 : index.get(e.id));
  const uncovered = new Set();
  for (const e of all) {
    if (!e.customData?.hidden || e.type === "arrow") continue;
    const r = rectOf(e);
    const covered = all.some((c) => order(c) > order(e) && !c.customData?.hidden && c.customData?.part !== e.customData?.part && c.type !== "text" && c.type !== "arrow" && contains(rectOf(c), shrink(r, 2)));
    if (!covered) uncovered.add(e.customData.part);
  }
  for (const p of uncovered) if (!hiddenParts.has(p)) warnings.push(`hidden part "${p}" isn't under anything drawn after it, so it shows: draw it before its cover, at the cover's place`);
  // Products that aren't AWS (a user, a laptop, a Git repository: the generic resource icons) drawn
  // inside an AWS Cloud or Region group read as running in AWS.
  const groups = images.filter((im) => /^(AWS-Cloud-logo|Region)_32$/.test(im.fileId)).map((im) => rects.find((r) => Math.abs(r.x - im.x) < 2 && Math.abs(r.y - im.y) < 2)).filter(Boolean);
  const outside = /^Res_(Users?|Client|Mobile-client|Git-Repository|Office-building|Corporate-data-center|Generic-application)/;
  for (const g of groups) {
    for (const im of images) {
      if (outside.test(im.fileId) && contains(rectOf(g), rectOf(im))) warnings.push(`${im.fileId} sits inside the AWS group at ${Math.round(g.x)}, ${Math.round(g.y)}: draw what isn't in AWS (users, clients, GitHub) outside the AWS Cloud and Region boxes`);
    }
  }
  if (o.minFont) {
    for (const t of texts) {
      if (t.fontSize < o.minFont - 0.01) warnings.push(`text under ${o.minFont} px (${o.minFont / 2} pt on a slide): ${label(t)} is ${t.fontSize} px`);
    }
  }
  return [...new Set(warnings)];
}

// Boxes with nothing in them, judged on a finished drawing (a scene's last frame): a big panel left
// empty reads as unfinished, and small blank cards standing in for documents read as generic. A
// slot (where a chart or table goes) counts as content.
export function emptyBoxes(scene, slots = {}) {
  const els = scene.elements.filter((e) => !e.isDeleted && !e.customData?.hidden);
  const rects = els.filter((e) => e.type === "rectangle" && e.strokeColor !== "transparent");
  const content = [
    ...els.filter((e) => e.type === "text" || e.type === "image" || e.type === "arrow" || e.type === "ellipse" || e.type === "diamond" || e.type === "line"),
    ...rects,
    ...Object.values(slots).map((b) => ({ x: b.x, y: b.y, width: b.w, height: b.h })),
  ];
  const inside = (r, e) => {
    const cx = e.x + (e.width ?? 0) / 2;
    const cy = e.y + (e.height ?? 0) / 2;
    return e !== r && cx > r.x && cx < r.x + r.width && cy > r.y && cy < r.y + r.height && (e.width ?? 0) * (e.height ?? 0) < r.width * r.height;
  };
  const labelled = (r) => (r.boundElements ?? []).some((b) => b.type === "text");
  const empty = rects.filter((r) => !labelled(r) && !content.some((e) => inside(r, e)));
  const out = [];
  // Big boxes whose content stops short: the lower part of a panel left blank.
  for (const r of rects.filter((x) => x.width >= 240 && x.height >= 160 && !empty.includes(x))) {
    const kids = content.filter((e) => inside(r, e));
    if (!kids.length) continue;
    const bottom = Math.max(...kids.map((e) => e.y + (e.height ?? 0)));
    const blank = (r.y + r.height - bottom) / r.height;
    if (blank > 0.4) out.push(`the lower ${Math.round(blank * 100)}% of the box at ${Math.round(r.x)}, ${Math.round(r.y)} (${Math.round(r.width)}x${Math.round(r.height)}) is empty: spread its content, add what belongs there, or shrink the box`);
  }
  const big = empty.filter((r) => r.width >= 240 && r.height >= 160);
  for (const r of big) out.push(`empty box at ${Math.round(r.x)}, ${Math.round(r.y)} (${Math.round(r.width)}x${Math.round(r.height)}): fill it with what it stands for, or remove it`);
  // Legend swatches and drawn bars (filled in their own stroke colour) aren't cards.
  const swatch = (r) => r.backgroundColor !== "transparent" && r.backgroundColor?.toLowerCase() === r.strokeColor?.toLowerCase();
  const cards = empty.filter((r) => !big.includes(r) && r.width >= 24 && r.height >= 24 && !swatch(r));
  if (cards.length >= 3) out.push(`${cards.length} blank cards stand in for things: give each its real name or value (a file, a record, a number), or draw fewer`);
  return out;
}
