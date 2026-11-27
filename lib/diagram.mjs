// Layout DSL for hand-drawn AWS architecture diagrams. A spec draws into one Diagram; bin/draw.mjs
// turns d.build() into Excalidraw elements (text measured with the real fonts), renders and lints.
//
// Conventions (the AWS Architecture Icons PowerPoint toolkit, drawn in Excalidraw):
//   - Group boxes have square corners, the 32 px group icon flush in the top-left corner (never
//     resized) and the title beside it. AWS Cloud is a solid #232f3e line, Region dashed #00a4a6,
//     VPC #8c4fff. Service groups (ECS, AgentCore Runtime, CodePipeline, ...) take the category
//     colour of their 32 px service icon.
//   - Standalone icons carry the service name, then the resource name, centred under them.
//   - Blue arrows show the main flow, grey dashed arrows secondary flows; straight lines and right
//     angles. Faded elements belong to another step; the yellow marker shows what is new here.

import { iconColor } from "./icons.mjs";

export const FONTS = { virgil: 1, helvetica: 2, code: 3, excalifont: 5, nunito: 6, comic: 8 };
const LINE_HEIGHT = { 1: 1.25, 2: 1.15, 3: 1.2, 5: 1.25, 6: 1.35, 8: 1.25 }; // Excalidraw 0.18 font metrics
export const GROUP_ICON = 32;
export const FADED = 35; // opacity for parts that belong to another step

export const C = {
  text: "#1e1e1e",
  sub: "#495057",
  muted: "#868e96",
  faint: "#adb5bd",
  accent: "#1971c2", // main flow
  orange: "#f08c00",
  red: "#e03131",
  green: "#2f9e44",
  purple: "#9c36b5",
  teal: "#0c8599",
  marker: "#ffec99",
  chip: "#f8f9fa",
  white: "#ffffff",
  // AWS group and category colours
  cloud: "#232f3e",
  region: "#00a4a6",
  vpc: "#8c4fff",
  publicSubnet: "#7aa116",
  privateSubnet: "#00a4a6",
  security: "#dd344c",
  account: "#e7157b",
  corporate: "#7d8998",
  ai: "#01a88d",
  compute: "#ed7100",
  database: "#c925d1",
  dev: "#c925d1",
  mgmt: "#e7157b",
  integration: "#e7157b",
  network: "#8c4fff",
  analytics: "#8c4fff",
  storage: "#7aa116",
};

export const PRESETS = {
  // Slides: a 1920x1080 canvas is the slide in pixels; transparent 3x PNG; Hangul in the system gothic.
  deck: {
    font: "nunito", hangul: "gothic", background: false, scale: 3, pad: 10,
    // 1 px is 0.5 pt on the slide: text at 22 px is 11 pt, and nothing under 20 px (10 pt).
    iconSize: 64, titleSize: 24, subSize: 20, textSize: 22, noteSize: 20, groupTitleSize: 22, labelSize: 22, minFont: 20,
    flowWidth: 2.5, secondaryWidth: 2, strokeWidth: 2, groupStrokeWidth: 2,
  },
  // Docs and workshop pages: white 2x PNG, Excalifont, Hangul in Excalidraw's hand-drawn Xiaolai.
  doc: {
    font: "excalifont", hangul: "handwritten", background: true, scale: 2, pad: 16,
    iconSize: 48, titleSize: 15, subSize: 14, textSize: 16, noteSize: 14, groupTitleSize: 16, labelSize: 16,
    flowWidth: 2, secondaryWidth: 1.5, strokeWidth: 1.5, groupStrokeWidth: 1.5,
  },
};

// Geometry of a placed box: edges, centre and the four side midpoints.
export function box(x, y, w, h, extra = {}) {
  return {
    x, y, w, h,
    cx: x + w / 2, cy: y + h / 2, r: x + w, b: y + h,
    top: [x + w / 2, y], bottom: [x + w / 2, y + h], left: [x, y + h / 2], right: [x + w, y + h / 2],
    foot: y + h, // lowest drawn point; below an icon's labels for icons
    ...extra,
  };
}

const joined = (s) => (Array.isArray(s) ? s.join("\n") : s);
const within = (v, lo, hi) => v >= lo && v <= hi;

export class Diagram {
  constructor({ prefix = "d", locale = "en", measure = null, ...options } = {}) {
    this.prefix = prefix;
    this.locale = locale;
    this.measure = measure; // async, from the renderer: real line breaks for d.wrap and d.para
    this.o = { ...PRESETS.deck, ...options };
    this.font = this.fontOf(this.o.font);
    this.els = [];
    this.under = [];
    this.icons = new Set();
    this.parts = [];
    this.current = null;
    this.n = 0;
    this.partN = {};
    this.slots = {};
  }

  // The label for the diagram's locale. AWS service, product and resource names stay English.
  t(en, ko) {
    return this.locale === "ko" && ko !== undefined ? ko : en;
  }

  // Everything drawn after this call belongs to the named part. Each part also renders on its own
  // (with its offset in a manifest), so a slide can build the diagram up with Morph.
  // o.hidden: the part is covered on purpose in this frame (it waits under what it comes out of in
  // the next frame), so the layout lint leaves it out.
  part(name, o = {}) {
    this.current = name;
    this.hidden = !!o.hidden;
    if (name && !this.parts.includes(name)) this.parts.push(name);
    return this;
  }

  fontOf(f) {
    return typeof f === "number" ? f : (FONTS[f] ?? FONTS.nunito);
  }

  lineHeight(font = this.font) {
    return LINE_HEIGHT[font] ?? 1.25;
  }

  // Rough single-line width, for layout decisions only; draw.mjs measures the real text.
  width(s, size = this.o.textSize, font = this.font) {
    const latin = font === FONTS.code ? 0.6 : font === FONTS.nunito ? 0.48 : 0.54;
    let w = 0;
    for (const ch of s) w += /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3\u4e00-\u9fff]/.test(ch) ? size : size * latin;
    return w;
  }

  // Ids seed the hand-drawn strokes. Inside a part they count within that part only, so a part drawn
  // the same way in two frames renders identically, whatever else the frame draws before it.
  id(kind) {
    if (this.current) {
      const n = (this.partN[this.current] ?? 0) + 1;
      this.partN[this.current] = n;
      return `${this.prefix}-${this.current}-${kind}-${n}`;
    }
    this.n += 1;
    return `${this.prefix}-${kind}-${this.n}`;
  }

  push(el, under = false) {
    if (this.current) el.customData = { ...el.customData, part: this.current, ...(this.hidden ? { hidden: true } : {}) };
    if (under && this.current) {
      // Under everything in its own part, not under every part: the part keeps its stacking place.
      const first = this.els.findIndex((e) => e.customData?.part === this.current);
      if (first < 0) this.els.push(el);
      else this.els.splice(first, 0, el);
    } else (under ? this.under : this.els).push(el);
    return el;
  }

  // Escape hatch: any Excalidraw skeleton element (https://docs.excalidraw.com, "Element skeleton").
  raw(el) {
    return this.push({ id: this.id(el.type ?? "el"), ...el });
  }

  // Free text. align "center" centres on x, "right" right-aligns on x; vcenter centres on y.
  // The anchor is applied after the text is measured, so centred labels are exact in any script.
  text(x, y, s, o = {}) {
    s = joined(s);
    const size = o.size ?? this.o.textSize;
    const font = this.fontOf(o.font ?? this.font);
    const el = {
      type: "text", id: this.id("text"), x, y, text: s, fontSize: size, fontFamily: font,
      strokeColor: o.color ?? C.text, textAlign: o.align ?? "left", verticalAlign: "top", opacity: o.opacity ?? 100,
    };
    const anchor = {};
    if (o.align === "center") anchor.cx = x;
    if (o.align === "right") anchor.rx = x;
    if (o.vcenter) anchor.cy = y;
    if (Object.keys(anchor).length) el.customData = { anchor };
    if (o.bold) el.customData = { ...el.customData, bold: true };
    this.push(el);
    const h = s.split("\n").length * size * this.lineHeight(font);
    const top = o.vcenter ? y - h / 2 : y;
    return { top, h, bottom: top + h };
  }

  // The lines of s broken to fit o.maxWidth, measured with the real fonts. Async: await it.
  // o: maxWidth (required), size, font, bold. Use the result as text or as a box label.
  async wrap(s, o = {}) {
    if (!this.measure) throw new Error("d.wrap and d.para need the renderer (draw.mjs or slides.mjs)");
    if (!o.maxWidth) throw new Error("d.wrap needs o.maxWidth");
    const [lines] = await this.measure([{
      text: joined(s), fontFamily: this.fontOf(o.font ?? this.font), fontSize: o.size ?? this.o.textSize, maxWidth: o.maxWidth, bold: !!o.bold,
    }]);
    return lines;
  }

  // d.text, wrapped to o.maxWidth. Async: const b = await d.para(x, y, s, { maxWidth: 400, size: 20 }).
  async para(x, y, s, o = {}) {
    return this.text(x, y, await this.wrap(s, o), o);
  }

  // Small grey label next to an arrow.
  note(x, y, s, o = {}) {
    return this.text(x, y, s, { size: this.o.noteSize, color: C.sub, ...o });
  }

  image(name, x, y, size, o = {}) {
    iconColor(name); // fails early, with suggestions, on an unknown icon name
    this.icons.add(name);
    this.push({ type: "image", id: this.id("icon"), x, y, width: size, height: size, fileId: name, status: "saved", opacity: o.opacity ?? 100 });
    return box(x, y, size, size);
  }

  // An AWS icon centred on cx, with the service name (title) and resource name (sub) under it.
  // Strings or arrays of lines. The returned box's bottom/foot sit below the labels.
  icon(name, cx, top, o = {}) {
    const s = o.size ?? this.o.iconSize;
    const g = this.image(name, cx - s / 2, top, s, o);
    let y = top + s + 6;
    if (o.title) y = this.text(cx, y, o.title, { size: o.titleSize ?? this.o.titleSize, color: o.titleColor, align: "center", opacity: o.opacity }).bottom;
    if (o.sub) y = this.text(cx, y + 1, o.sub, { size: o.subSize ?? this.o.subSize, color: o.subColor ?? C.sub, align: "center", opacity: o.opacity }).bottom;
    return { ...g, labelBottom: y, foot: y, bottom: [cx, y], below: [cx, y + 6] };
  }

  // The same, with the icon centred on (cx, cy): icons on one flow line, whatever their size.
  iconAt(name, cx, cy, o = {}) {
    return this.icon(name, cx, cy - (o.size ?? this.o.iconSize) / 2, o);
  }

  rect(x, y, w, h, o = {}) {
    const el = {
      type: "rectangle", id: this.id("box"), x, y, width: w, height: h,
      strokeColor: o.stroke ?? C.text, backgroundColor: o.fill ?? "transparent", fillStyle: o.fillStyle ?? "solid",
      strokeWidth: o.strokeWidth ?? this.o.strokeWidth, strokeStyle: o.dashed ? "dashed" : "solid",
      roughness: o.roughness ?? 1, roundness: o.round === false ? null : { type: 3 }, opacity: o.opacity ?? 100,
    };
    if (o.label !== undefined) {
      el.label = {
        text: joined(o.label), fontSize: o.labelSize ?? this.o.labelSize, fontFamily: this.fontOf(o.font ?? this.font),
        strokeColor: o.labelColor ?? o.stroke ?? C.text, textAlign: o.labelAlign ?? "center", verticalAlign: o.valign ?? "middle",
      };
      if (o.labelBold) el.customData = { labelBold: true };
    }
    this.push(el, o.under);
    return box(x, y, w, h);
  }

  // A rounded box centred on (cx, cy) with a centred label.
  chip(cx, cy, w, h, label, o = {}) {
    return this.rect(cx - w / 2, cy - h / 2, w, h, { fill: C.chip, stroke: C.sub, labelColor: C.text, label, ...o });
  }

  // An empty region with a name, not drawn: where a slide puts something native, such as a chart.
  // bin/slides.mjs reads it from the render, so the drawing owns the position.
  slot(name, x, y, w, h) {
    this.slots[name] = { x, y, w, h };
    return box(x, y, w, h);
  }

  // Yellow marker drawn behind everything: what is new, or what the reader builds, in this step.
  marker(x, y, w, h, o = {}) {
    return this.rect(x, y, w, h, { fill: C.marker, stroke: "transparent", strokeWidth: 1, under: true, ...o });
  }

  // AWS group box. o.icon: a 32 px group or service icon (its colour is the default line colour);
  // o.title, o.color, o.dashed, o.fill. Returns the box plus `inner`, the area under the title band.
  group(x, y, w, h, o = {}) {
    const color = o.color ?? (o.icon ? iconColor(o.icon) : C.corporate);
    this.rect(x, y, w, h, {
      stroke: color, strokeWidth: o.strokeWidth ?? this.o.groupStrokeWidth, dashed: o.dashed, round: false,
      fill: o.fill, opacity: o.opacity,
    });
    if (o.icon) this.image(o.icon, x, y, GROUP_ICON, { opacity: o.opacity });
    if (o.title) {
      // Centred on the corner icon, but never above the box's top edge when the title is taller.
      const size = o.titleSize ?? this.o.groupTitleSize;
      this.text(x + (o.icon ? GROUP_ICON + 8 : 10), y + Math.max(GROUP_ICON / 2, (size * 1.35) / 2 + 3), o.title, {
        size, color: o.titleColor ?? C.text, vcenter: true, opacity: o.opacity,
      });
    }
    return box(x, y, w, h, { inner: box(x + 16, y + GROUP_ICON + 16, w - 32, h - GROUP_ICON - 32) });
  }

  awsCloud(x, y, w, h, o = {}) {
    return this.group(x, y, w, h, { icon: "AWS-Cloud-logo_32", title: "AWS Cloud", color: C.cloud, ...o });
  }

  region(x, y, w, h, o = {}) {
    return this.group(x, y, w, h, { icon: "Region_32", title: this.t("AWS Region", "AWS 리전"), color: C.region, dashed: true, ...o });
  }

  az(x, y, w, h, o = {}) {
    return this.group(x, y, w, h, { title: this.t("Availability Zone", "가용 영역"), color: C.region, dashed: true, ...o });
  }

  vpc(x, y, w, h, o = {}) {
    return this.group(x, y, w, h, { icon: "Virtual-private-cloud-VPC_32", title: "VPC", color: C.vpc, ...o });
  }

  publicSubnet(x, y, w, h, o = {}) {
    return this.group(x, y, w, h, { icon: "Public-subnet_32", title: this.t("Public subnet", "퍼블릭 서브넷"), color: C.publicSubnet, ...o });
  }

  privateSubnet(x, y, w, h, o = {}) {
    return this.group(x, y, w, h, { icon: "Private-subnet_32", title: this.t("Private subnet", "프라이빗 서브넷"), color: C.privateSubnet, ...o });
  }

  securityGroup(x, y, w, h, o = {}) {
    return this.group(x, y, w, h, { title: this.t("Security group", "보안 그룹"), color: C.security, ...o });
  }

  account(x, y, w, h, o = {}) {
    return this.group(x, y, w, h, { icon: "AWS-Account_32", title: this.t("AWS account", "AWS 계정"), color: C.account, ...o });
  }

  corporateDC(x, y, w, h, o = {}) {
    return this.group(x, y, w, h, { icon: "Corporate-data-center_32", title: this.t("Corporate data center", "온프레미스 데이터 센터"), color: C.corporate, ...o });
  }

  autoScaling(x, y, w, h, o = {}) {
    return this.group(x, y, w, h, { icon: "Auto-Scaling-group_32", title: "Auto Scaling group", color: C.compute, dashed: true, ...o });
  }

  // Orthogonal arrow through absolute points. o: color, width, dashed, start/end ("arrow" | null), label.
  arrow(points, o = {}) {
    const [x0, y0] = points[0];
    const rel = points.map(([x, y]) => [x - x0, y - y0]);
    const xs = rel.map((p) => p[0]);
    const ys = rel.map((p) => p[1]);
    const el = {
      type: "arrow", id: this.id("arrow"), x: x0, y: y0,
      width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys), points: rel,
      strokeColor: o.color ?? C.accent, strokeWidth: o.width ?? this.o.flowWidth, strokeStyle: o.dashed ? "dashed" : "solid",
      roughness: 1, roundness: null, opacity: o.opacity ?? 100,
      startArrowhead: o.start === true ? "arrow" : (o.start ?? null), endArrowhead: o.end === undefined ? "arrow" : o.end,
    };
    this.push(el);
    // The label is a note beside the arrow's longest segment, never on the line: above a horizontal
    // segment, to the right of a vertical one (the house convention for arrow notes).
    if (o.label) {
      let best = null;
      for (let i = 1; i < points.length; i += 1) {
        const [[ax, ay], [bx, by]] = [points[i - 1], points[i]];
        const len = Math.hypot(bx - ax, by - ay);
        if (!best || len > best.len) best = { len, ax, ay, bx, by };
      }
      const size = this.o.noteSize;
      const lines = joined(o.label).split("\n").length;
      const h = lines * size * this.lineHeight(this.font);
      const style = { color: o.labelColor ?? C.sub, opacity: o.opacity };
      if (Math.abs(best.by - best.ay) < Math.abs(best.bx - best.ax)) this.note((best.ax + best.bx) / 2, Math.min(best.ay, best.by) - 6 - h, o.label, { ...style, align: "center" });
      else this.note(Math.max(best.ax, best.bx) + 10, (best.ay + best.by) / 2, o.label, { ...style, vcenter: true });
    }
    return points;
  }

  flow(points, o = {}) {
    return this.arrow(points, o);
  }

  // Secondary flow: grey, dashed, thinner.
  secondary(points, o = {}) {
    return this.arrow(points, { color: C.muted, dashed: true, width: this.o.secondaryWidth, ...o });
  }

  dashedArrow(points, o = {}) {
    return this.secondary(points, o);
  }

  // A plain connector without arrowheads.
  line(points, o = {}) {
    return this.arrow(points, { color: C.muted, width: 1.5, end: null, ...o });
  }

  // Arrow from box a to box b (boxes from icon/rect/chip/group/box). Straight when they share a row
  // or a column, otherwise an elbow: o.via "hv" (default) leaves a's side and enters b's top or
  // bottom; "vh" leaves a's top or bottom and enters b's side. o.x / o.y pin the straight line;
  // o.gap (4) is the space left at each end; o.secondary draws it grey and dashed.
  connect(a, b, o = {}) {
    const pts = route(a, b, o);
    return o.secondary ? this.secondary(pts, o) : this.arrow(pts, o);
  }

  // Legend row. items: [{kind: "flow" | "secondary" | "built" | "faded", text, color?}]
  legend(x, y, items, o = {}) {
    const size = o.size ?? this.o.noteSize;
    let cx = x;
    for (const it of items) {
      if (it.kind === "flow") this.arrow([[cx, y], [cx + 40, y]], it.color ? { color: it.color } : {});
      if (it.kind === "secondary") this.secondary([[cx, y], [cx + 40, y]]);
      if (it.kind === "built") this.marker(cx, y - 10, 40, 20);
      if (it.kind === "faded") this.rect(cx, y - 10, 40, 20, { stroke: C.muted, dashed: true, fill: C.chip, opacity: FADED });
      this.text(cx + 50, y, it.text, { size, color: C.sub, vcenter: true });
      cx += 50 + (it.width ?? this.width(it.text, size)) + 30;
    }
  }

  // Once a spec uses parts, whatever it drew before its first d.part() call is the part "base".
  build() {
    const skeleton = [...this.under, ...this.els];
    const parts = [...this.parts];
    const loose = skeleton.filter((el) => !el.customData?.part);
    if (parts.length && loose.length) {
      for (const el of loose) el.customData = { ...el.customData, part: "base" };
      parts.unshift("base");
    }
    return { skeleton, icons: [...this.icons].sort(), parts, slots: { ...this.slots } };
  }
}

function route(a, b, o) {
  const g = o.gap ?? 4;
  const rowsOverlap = a.y < b.b && b.y < a.b;
  const colsOverlap = a.x < b.r && b.x < a.r;
  const shared = (pa, lo, hi, pb, lo2, hi2) => {
    if (within(pa, lo2, hi2)) return pa;
    if (within(pb, lo, hi)) return pb;
    return (Math.max(lo, lo2) + Math.min(hi, hi2)) / 2;
  };
  if (rowsOverlap && (b.x >= a.r || b.r <= a.x)) {
    const y = o.y ?? shared(a.cy, a.y, a.b, b.cy, b.y, b.b);
    return b.x >= a.r ? [[a.r + g, y], [b.x - g, y]] : [[a.x - g, y], [b.r + g, y]];
  }
  if (colsOverlap && (b.y >= a.foot || b.foot <= a.y)) {
    const x = o.x ?? shared(a.cx, a.x, a.r, b.cx, b.x, b.r);
    return b.y >= a.foot ? [[x, a.foot + g], [x, b.y - g]] : [[x, a.y - g], [x, b.foot + g]];
  }
  if ((o.via ?? "hv") === "hv") {
    const right = b.cx > a.cx;
    const down = b.cy > a.cy;
    return [[right ? a.r + g : a.x - g, a.cy], [b.cx, a.cy], [b.cx, down ? b.y - g : b.foot + g]];
  }
  const down = b.cy > a.cy;
  const right = b.cx > a.cx;
  return [[a.cx, down ? a.foot + g : a.y - g], [a.cx, b.cy], [right ? b.x - g : b.r + g, b.cy]];
}
