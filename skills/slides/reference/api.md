# Deck spec API (`bin/slides.mjs`)

A deck spec is an ES module without imports. `slides.mjs` imports it, calls the default export with a `deck` to fill, renders the drawings it names, and writes the `.pptx` with python-pptx.

```js
export const brief = { title: "…", audience: "…", ask: "…", length: 20 };   // optional; read by `outline` and the story lint
export const options = { template: "corp.pptx", layouts: { content: "Title Only", section: "Section Header Option 2" }, eaFont: "Apple SD Gothic Neo", locale: "ko", out: "out/deck.pptx" };

export default function (deck, { t, locale }) {
  deck.section(t("How a chat turn runs", "채팅 한 턴이 도는 방식"));
  deck.scene("chat-turn.mjs", { title, steps: ["① …", "② …"], frames: ["what frame 1 shows", "…"], takeaway, limit, source });
  deck.slide({ title, draw: "latency.mjs", charts: [{ name: "latency", slot: "chart", categories, series }], takeaway, limit, source });
}
```

Paths in the spec are relative to the spec file.

## `brief`

| Key | |
| --- | --- |
| `title`, `audience`, `ask` | Printed at the top of the outline. `ask` is what the deck asks the audience to decide or do. |
| `length` | The slide budget; the story lint warns when the deck is longer. |

## `options`

| Key | Default | |
| --- | --- | --- |
| `template` | none | A `.pptx` or `.potx`. Its slides are dropped; masters, layouts, theme and embedded fonts stay. Without one, python-pptx's blank deck is widened to 16:9. |
| `layouts` | `{ content: "Title Only", section: "Section Header" }` | Layout names for each role. List a template's with `slides.mjs layouts`. |
| `eaFont` | none | The theme's East Asian font. Set it for Korean (`"Apple SD Gothic Neo"`, `"Malgun Gothic"`): many templates leave it empty. |
| `locale` | `"en"` | The language `t(en, ko)` returns. `--locale` overrides it. |
| `out` | `<spec name>.pptx` | The deck. `{locale}` in it becomes the locale (`out/deck.{locale}.pptx`), so each language builds to its own file. Renders and the plan go to `<out>.build/` next to it. |
| `style` | see below | Overrides for positions, sizes and colours. |

## Slides

| Call | Slides | |
| --- | --- | --- |
| `deck.section(title, o)` | 1 | A chapter divider. Fade by default (`o.transition`), so the motion stops between chapters. |
| `deck.scene(spec, o)` | one per frame | A Morph build of a draw spec with `options.frames`. `o.steps`: the breadcrumb items, one per frame; the frame's item is highlighted. `o.frames`: one line per frame saying what changes. Also `title`, `takeaway`, `limit`, `source`, `charts`, `transition`. |
| `deck.slide(o)` | 1 | A content or results slide. `o.draw`: a draw spec without frames, whose parts (or whole drawing) become pictures. `o.charts`: native charts. Also `title`, `takeaway`, `limit`, `source`, `transition` (`"morph"` by default). |

Pictures are named `!!<spec name>_<part>` (or `!!<spec name>` without parts); charts `!!<chart name>`. Morph matches these names on adjacent slides. The step bar, frame line and takeaway are text boxes named `!!steps`, `!!steps_desc` and `!!takeaway`, so they morph as well.

## Charts

```js
{ name: "tier_basis", slot: "chart", type: "column", categories: ["B0\ngrep", "A1\nManaged KB"],
  series: [{ name: "Haiku", values: [0.77, 0.91], color: "74C0FC" }, { name: "Sonnet", values: [0.72, null], color: "1971C2" }],
  format: "0.00", max: 1, min: 0, font: 12, labels: true }
```

- `slot` names a `d.slot()` in the slide's drawing; or give `x, y, w, h` in slide pixels.
- `type`:
  - `"column"` (default) or `"bar"` (horizontal, first category on top): clustered, value labels outside the bars.
  - `"column-stacked"`, `"bar-stacked"`, `"column-stacked100"`, `"bar-stacked100"`: stacked, labels inside each segment (white on dark colours); a segment under `labelMin` of its total (default 0.06) gets no label.
  - `"line"`: markers and a line, with a light value axis and faint gridlines. Per series, `low` and `high` (one per point) draw a range bar through each marker, e.g. the lowest to highest run around a mean. `axisFormat` and `step` set the axis labels.
- No legend, title or gridlines (a line keeps faint ones), a light category axis, every category labelled. Draw the legend in the frame around the chart: viewers lay a chart's own legend out differently.
- Per series, `colors` (one per category, `null` for the series colour) marks single bars, e.g. the winner.
- `log: true` puts the value axis on a log scale, for values that span orders of magnitude.
- `null` is a missing bar, for a result that isn't in yet.
- A `\n` in a category breaks the label. Value labels never wrap.

## Draw specs for slides

Scenes and slide drawings are ordinary draw specs ([../../draw/reference/api.md](../../draw/reference/api.md)) in the `deck` preset, where coordinates are slide pixels. On top of that:

| | |
| --- | --- |
| `options.frames` | A count, or an array of frame names. The spec runs once per frame with `frame` (0-based) and `frames` in the kit. |
| `d.part(name)` | Everything drawn next belongs to the Morph object `name`. A part drawn the same way in two frames renders to an identical image wherever it sits. |
| `d.part(name, { hidden: true })` | The part is covered on purpose in this frame (it waits under what it comes out of); the layout lint leaves it out. |
| `d.slot(name, x, y, w, h)` | A region that isn't drawn, where a native chart goes. |
| `d.text(..., { bold: true })`, `d.rect(..., { labelBold: true })` | Bold in the PNG and SVG. The `.excalidraw` file stays regular, as Excalidraw has no weights. |

Keep drawings between the step bar and the takeaway: y 270–850 on a scene slide, y 190–850 on a slide without steps.

## `style`

Positions are slide pixels on the 1920×1080 canvas, scaled to the template's width.

| Key | Default | |
| --- | --- | --- |
| `steps` | `x 89, y 158, w 1714, h 46`, 14 pt, `ADB5BD`, active `00B0F0`, separator `  ›  ` | The breadcrumb |
| `desc` | `x 89, y 209, w 1714, h 46`, 13 pt, `6B7280` | The frame line |
| `takeaway` | `x 99, y 870, w 1719`, h 58 (102 with a limit), 18 pt bold, `00B0F0`, limit `E03131` | |
| `source` | `x 1009, y 991, w 828, h 30`, 11 pt, `6B7280`, right-aligned | |
| `morphDuration` | `1500` | Milliseconds |
| `chart` | ink `1E1E1E`, axis `CED4DA`, gap 55, overlap −10, palette `74C0FC 1971C2 2F9E44 F08C00 9C36B5` | |

## Output

- `<out>.build/drawings/`: every frame's `.excalidraw`, PNG and parts.
- `<out>.build/deck.json`: the plan handed to `lib/slides/build.py`.
- `<out>.build/motion/NN-MM.png` (with `--motion`): each Morph transition halfway, at half size. Matched pieces sit at their midpoint, crossfades show both images at half opacity, entering and leaving pieces are half transparent, and each move is drawn from its start (dashed orange) to its end (solid green).

Every build prints the story warnings, then one line per Morph transition: what `holds`, `moves`, `crossfades`, `enters` and `leaves`. It warns, from the pixels of each piece:
- when a moving piece runs over pieces that stay on the slide (several crossing at once get one note: a gather or shuffle is usually deliberate);
- when two overlapping pieces swap stacking order;
- when a piece enters or leaves under a piece that crossfades, so it shows through halfway;
- when most pieces change in place and little moves (the frame reads like a slide swap).

A Morph that would carry nothing over (no picture or chart on both slides) becomes a fade and prints `fade N→M`; set `transition: "morph"` on the slide to keep Morph.
