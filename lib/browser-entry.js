// Bundled by esbuild and loaded into headless Chromium by lib/harness.mjs. Exposes window.arch:
//   buildScene(skeleton, files)  -> .excalidraw JSON, text measured with the real Excalidraw fonts
//   renderSvg(scene, opts)       -> puts the scene's SVG (or one part's) into #out for a screenshot
import {
  convertToExcalidrawElements,
  exportToCanvas,
  exportToSvg,
  getCommonBounds,
  restore,
  serializeAsJSON,
} from "@excalidraw/excalidraw";

const FNV_OFFSET = 2166136261;
const FNV_PRIME = 16777619;

// Stable seeds keep the hand-drawn strokes identical between runs, and between a part and the whole.
function hash(str) {
  let h = FNV_OFFSET;
  for (const c of str) {
    h ^= c.codePointAt(0);
    h = Math.imul(h, FNV_PRIME);
  }
  return ((h >>> 0) % 2147483646) + 1;
}

// Load every font face the text needs before anything is measured. exportToCanvas registers
// Excalidraw's bundled fonts with document.fonts and loads the glyph subsets for the characters.
async function loadFonts(texts) {
  const byFamily = new Map();
  for (const [family, text] of texts) {
    const set = byFamily.get(family) ?? new Set();
    for (const c of text) if (c !== "\n") set.add(c);
    byFamily.set(family, set);
  }
  if (byFamily.size === 0) return;
  const probe = convertToExcalidrawElements(
    [...byFamily.entries()].map(([fontFamily, chars], i) => ({
      type: "text", x: 0, y: i * 40, text: [...chars].join("") || "a", fontFamily, fontSize: 20,
    })),
  );
  await exportToCanvas({ elements: probe, files: null, appState: {} });
  await document.fonts.ready;
}

export async function buildScene(skeleton, files) {
  // The last render's SVG embeds subsets of the fonts under their real family names; while it is in
  // the page, text would be measured against those subsets (missing glyphs fall back to another
  // font). Remove it before measuring.
  document.getElementById("out").innerHTML = "";
  await document.fonts.ready;
  const texts = [];
  for (const el of skeleton) {
    if (el.type === "text" && el.text) texts.push([el.fontFamily ?? 5, el.text]);
    if (el.label?.text) texts.push([el.label.fontFamily ?? 5, el.label.text]);
  }
  await loadFonts(texts);
  const elements = convertToExcalidrawElements(skeleton, { regenerateIds: false });
  // Anchors set by lib/diagram.mjs: centre or right-align free text now that its width is known.
  for (const el of elements) {
    const a = el.customData?.anchor;
    if (!a) continue;
    if (a.cx !== undefined) el.x = a.cx - el.width / 2;
    if (a.rx !== undefined) el.x = a.rx - el.width;
    if (a.cy !== undefined) el.y = a.cy - el.height / 2;
    delete el.customData.anchor;
    if (Object.keys(el.customData).length === 0) delete el.customData;
  }
  // Labels inside boxes and on arrows get random ids from the converter: name them after their
  // container, and put them in the container's part.
  const byId = new Map(elements.map((el) => [el.id, el]));
  for (const el of elements) {
    if (el.type !== "text" || !el.containerId) continue;
    const box = byId.get(el.containerId);
    const id = `${box.id}-label`;
    for (const ref of box.boundElements ?? []) if (ref.id === el.id) ref.id = id;
    el.id = id;
    if (box.customData?.part) el.customData = { ...el.customData, part: box.customData.part };
    if (box.customData?.hidden) el.customData = { ...el.customData, hidden: true };
    if (box.customData?.labelBold) el.customData = { ...el.customData, bold: true };
  }
  for (const el of elements) {
    el.seed = hash(el.id);
    el.versionNonce = hash(`${el.id}:v`);
    el.updated = 1;
  }
  const scene = JSON.parse(serializeAsJSON(elements, { viewBackgroundColor: "#ffffff", gridSize: 20 }, files ?? {}, "local"));
  scene.source = "https://excalidraw.com";
  return scene;
}

const GOTHIC = '"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';

// Line breaks for text that has to fit a width, measured as Excalidraw measures: canvas text in the
// element's font, with the browser's fallback for glyphs the font lacks (Hangul). Breaks at spaces,
// so Korean wraps between words; a single word wider than the line stays whole.
const FAMILY = { 1: "Virgil", 2: "Helvetica", 3: "Cascadia", 5: "Excalifont", 6: "Nunito", 8: "Comic Shanns" };

// Words to wrap at, with a short number (and its particle) kept on the word before it ("Tier 1",
// "Haiku 5.5", "Sonnet 5.5는").
const glued = (para) => para.split(" ").reduce((out, w) => {
  if (out.length && /^[\d.,~%]+[a-z%가-힣]{0,2}$/i.test(w) && w.length <= 6) out[out.length - 1] += ` ${w}`;
  else out.push(w);
  return out;
}, []);

export async function wrapLines(items) {
  // As in buildScene: the last render's SVG carries font subsets under the real family names, and
  // text measured while it's in the page falls back for glyphs the subset lacks.
  document.getElementById("out").innerHTML = "";
  await document.fonts.ready;
  await loadFonts(items.map((i) => [i.fontFamily, i.text]));
  const ctx = document.createElement("canvas").getContext("2d");
  return items.map(({ text, fontFamily, fontSize, maxWidth, bold }) => {
    ctx.font = `${bold ? "bold " : ""}${fontSize}px ${FAMILY[fontFamily] ?? "Nunito"}, Segoe UI Emoji`;
    const lines = [];
    for (const para of text.split("\n")) {
      let line = "";
      for (const word of glued(para)) {
        const next = line ? `${line} ${word}` : word;
        if (line && ctx.measureText(next).width > maxWidth) {
          lines.push(line);
          line = word;
        } else line = next;
      }
      lines.push(line);
    }
    return lines;
  });
}

// Bold, which Excalidraw text doesn't have: text with customData.bold gets font-weight 700 in the SVG
// (so in PNG and SVG; the .excalidraw file stays regular). exportToSvg writes no element ids, but it
// renders in element order, a container's label right after the container, one <text> per line.
// Returns false, changing nothing, when the <text> nodes don't line up with that order.
function applyBold(svg, elements) {
  const byId = new Map(elements.map((e) => [e.id, e]));
  const order = [];
  for (const el of elements) {
    if (el.type === "text" && el.containerId && byId.has(el.containerId)) continue; // drawn with its container
    order.push(el);
    for (const ref of el.boundElements ?? []) {
      const label = ref.type === "text" ? byId.get(ref.id) : null;
      if (label) order.push(label);
    }
  }
  const lines = order.filter((e) => e.type === "text").flatMap((e) => e.text.split("\n").map(() => e));
  const nodes = [...svg.querySelectorAll("text")];
  if (!lines.some((e) => e.customData?.bold)) return true;
  if (nodes.length !== lines.length) return false;
  nodes.forEach((n, i) => {
    if (lines[i].customData?.bold) n.setAttribute("font-weight", "700");
  });
  return true;
}

// opts: part (only that part's elements), background (white vs transparent), pad, hangul
// ("gothic" draws Hangul in the system gothic instead of Excalidraw's hand-drawn Xiaolai).
export async function renderSvg(scene, opts = {}) {
  const { elements: all, files } = restore(scene, null, null);
  const live = all.filter((e) => !e.isDeleted);
  const elements = opts.part ? live.filter((e) => e.customData?.part === opts.part) : live;
  if (elements.length === 0) throw new Error(`nothing to draw${opts.part ? ` in part "${opts.part}"` : ""}`);
  // Clear the last render first, as buildScene and wrapLines do: its SVG embeds a font subset, and a
  // Hangul-only part's subset is an empty Nunito face that makes the next load of Nunito fail.
  document.getElementById("out").innerHTML = "";
  await document.fonts.ready;
  await loadFonts(elements.filter((e) => e.type === "text").map((e) => [e.fontFamily, e.text]));
  const pad = opts.pad ?? 10;
  const [minX, minY] = getCommonBounds(elements);
  const svg = await exportToSvg({
    elements,
    files: files ?? {},
    exportPadding: pad,
    appState: { exportBackground: !!opts.background, viewBackgroundColor: "#ffffff", exportWithDarkMode: false, exportScale: 1 },
  });
  const bold = applyBold(svg, elements);
  if (opts.hangul === "gothic") {
    for (const t of svg.querySelectorAll("text")) {
      const ff = t.getAttribute("font-family") || "";
      t.setAttribute("font-family", `${ff.replace(/,?\s*Xiaolai/g, "")}, ${GOTHIC}`);
    }
  }
  const out = document.getElementById("out");
  out.innerHTML = "";
  out.appendChild(svg);
  svg.getBBox();
  await document.fonts.ready;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return {
    svg: svg.outerHTML,
    x: minX - pad,
    y: minY - pad,
    w: Number(svg.getAttribute("width")),
    h: Number(svg.getAttribute("height")),
    bold,
  };
}

window.arch = { buildScene, renderSvg, wrapLines };
window.__archReady = true;
