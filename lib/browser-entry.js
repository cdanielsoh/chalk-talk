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

// opts: part (only that part's elements), background (white vs transparent), pad, hangul
// ("gothic" draws Hangul in the system gothic instead of Excalidraw's hand-drawn Xiaolai).
export async function renderSvg(scene, opts = {}) {
  const { elements: all, files } = restore(scene, null, null);
  const live = all.filter((e) => !e.isDeleted);
  const elements = opts.part ? live.filter((e) => e.customData?.part === opts.part) : live;
  if (elements.length === 0) throw new Error(`nothing to draw${opts.part ? ` in part "${opts.part}"` : ""}`);
  await loadFonts(elements.filter((e) => e.type === "text").map((e) => [e.fontFamily, e.text]));
  const pad = opts.pad ?? 10;
  const [minX, minY] = getCommonBounds(elements);
  const svg = await exportToSvg({
    elements,
    files: files ?? {},
    exportPadding: pad,
    appState: { exportBackground: !!opts.background, viewBackgroundColor: "#ffffff", exportWithDarkMode: false, exportScale: 1 },
  });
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
  };
}

window.arch = { buildScene, renderSvg };
window.__archReady = true;
