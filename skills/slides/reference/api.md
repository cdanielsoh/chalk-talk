# Deck spec API (`bin/slides.mjs`)

A deck spec is an ES module. `slides.mjs` imports it, calls the default export with a `deck` to fill, renders the drawings it names, and writes the `.pptx` with python-pptx. Specs, and the draw specs they name, may import their own helpers by relative path.

```js
export const brief = { title: "…", audience: "…", ask: "…", argument: ["claim 1", "claim 2"], arc: "evaluation", options: ["Keyword search", "Hybrid search"], config: ["Haiku 5.5"], length: 20 };
export const options = { template: "corp.pptx", layouts: { content: "Title Only", section: "Section Header Option 2", cover: "Title Slide 1B" }, eaFont: "Apple SD Gothic Neo", locale: "ko", out: "out/deck.pptx" };

export default function (deck, { t, locale }) {
  deck.cover(t("Chat agents on AgentCore", "AgentCore 위의 채팅 에이전트"), { fill: { 11: "Presenter", 12: "Role, Company" } });
  deck.agenda();
  deck.section(t("How a chat turn runs", "채팅 한 턴이 도는 방식"));
  deck.scene("chat-turn.mjs", { point: 1, title, steps: ["① …", "② …"], frames: ["what frame 1 shows", "…"], takeaway, limit, source });
  deck.slide({ point: 2, title, draw: "latency.mjs", charts: [{ name: "latency", slot: "chart", categories, series }], takeaway, limit, source });
  deck.slide({ point: 3, title, tables: [{ name: "options", x: 160, y: 300, w: 1600, h: 420, header, rows, mark }], takeaway, source });
  deck.closing(t("Thank you", "감사합니다"));
}
```

Paths in the spec are relative to the spec file.

## `brief`

| Key | |
| --- | --- |
| `title`, `audience`, `ask` | Printed at the top of the outline. `ask` is what the deck asks the audience to decide or do. |
| `argument` | The claims the ask rests on, in order. Each content slide's `point` names the claim (1-based) it supports. The outline lists each claim's slides; the lint warns on a slide without a point, a claim without slides, a claim shown only by charts, and a slide that goes back to an earlier claim. |
| `arc` | `"evaluation"`, `"explainer"` or `"proposal"` ([narrative.md](narrative.md)). An evaluation without an options table gets a warning. |
| `options` | The designs an evaluation weighs, by the names their dividers use (`["Keyword search", "Hybrid search"]`). The lint warns when one has no divider naming it, or its chapter lacks a slide of how it works or a results slide. |
| `winner` | The option the deck recommends; its chapter must have the most scene frames, and at least four. |
| `glossary` | `{ "<the material's word>": "<the presenter's word>" }`. The lint flags the left side anywhere on the slides, drawings and tables included (Latin words whole-word, any case). |
| `config` | The configuration the ask recommends, as the words the slides use for it (`["Haiku 5.5"]`). A results slide whose title, takeaway, source and chart labels mention none of them gets a warning: show the recommended configuration, or say which one it is. |
| `length` | The slide budget; the story lint warns when the deck is longer. |
| `over` | Why the deck runs over `length`, when the user's own rules force it (a divider per option). Up to 10% over becomes a note instead of a warning. |

## `options`

| Key | Default | |
| --- | --- | --- |
| `template` | none | A `.pptx` or `.potx`, by path (relative to the spec) or by name: a file in the user's `~/.config/chalk-talk/templates/` (kept out of any repo, for company and customer templates), else in the plugin's `templates/`. `slides.mjs templates` lists both. Its slides are dropped; masters, layouts, theme and embedded fonts stay. Without one, python-pptx's blank deck is widened to 16:9. |
| `layouts` | `{ content: "Title Only", section: "Section Header", cover: "Title Slide" }` | Layout names for each role: `content`, `section`, `cover`, `agenda` (default: the content layout) and `closing` (default: the section layout). List a template's with `slides.mjs layouts`. |
| `eaFont` | none | The theme's East Asian font. Set it for Korean (`"Apple SD Gothic Neo"`, `"Malgun Gothic"`): many templates leave it empty. |
| `locale` | `"en"` | The language `t(en, ko)` returns. `--locale` overrides it. |
| `out` | `<spec name>.pptx` | The deck. `{locale}` in it becomes the locale (`out/deck.{locale}.pptx`), so each language builds to its own file. Renders and the plan go to `<out>.build/` next to it. |
| `master` | `0` | Which slide master's layouts to use, when a template has several with the same names (`slides.mjs layouts` lists each). |
| `slideNumbers` | `false` | `true` adds the layout's slide-number placeholder to every slide but the cover; the source line then ends before the number. |
| `style` | see below | Overrides for positions, sizes and colours. |

## Slides

| Call | Slides | |
| --- | --- | --- |
| `deck.cover(title, o)` | 1 | The title slide. `o.subtitle` goes in the layout's subtitle; `o.fill` (`{ idx: text }`) fills other placeholders, such as the presenter's name and role (`slides.mjs layouts` lists each layout's idx). `"\n"` breaks a line. |
| `deck.agenda(o)` | 1 | The section titles, numbered `01`, `02`, …, in the layout's body placeholder (or a text box). `o.title` defaults to "Agenda" / "목차". |
| `deck.section(title, o)` | 1 | A chapter divider. Fade by default (`o.transition`), so the motion stops between chapters. `o.sub`: a divider inside a part (one option's chapter within the results), left off the agenda. |
| `deck.scene(spec, o)` | one per frame | A Morph build of a draw spec with `options.frames`. `o.steps`: the breadcrumb items, one per frame; the frame's item is highlighted. `o.frames`: one line per frame saying what changes. `o.range`: `[first, last]`, the frames to show, counted from 1, so one spec can run as two scenes with their own titles and steps (an overview, then a deep dive that zooms into it); the pieces keep their names and morph across the boundary, and the spec is drawn once. Also `point`, `title`, `takeaway`, `limit`, `source`, `charts`, `tables`, `params`, `transition`. |
| `deck.slide(o)` | 1 | A content, results or table slide. `o.draw`: a draw spec without frames, whose parts (or whole drawing) become pictures. `o.params`: passed to the drawing as `params` in its kit. `o.charts`: native charts; `o.tables`: native tables. Also `point`, `title`, `takeaway`, `limit`, `source`, `transition` (`"morph"` by default). |
| `deck.closing(title, o)` | 1 | The last slide: thanks, Q&A or contact details. `o.fill` as for the cover. The title is optional: `deck.closing({ fill })` for a layout that carries its own art and has no title placeholder. |

For a long Korean cover title, break it with `\n` where it reads and widen the box: `boxes: { title: { w: 1560, h: 260, pt: 48 } }`.

A box holds `floor(h / (2.2 × pt))` lines (two 60 pt lines need `h` ≥ 264), and about `0.95 × (w − insets) / (2.1 × pt)` Hangul characters per line; `slides.mjs layouts` prints both for every placeholder.

The cover, section, agenda and closing also take `boxes` (`{ title: { x, y, w, h, pt }, subtitle: {...}, <idx>: { ..., after } }`, `after` being the space after each paragraph in pt): the builder moves, resizes or resizes the text of those placeholders, and the fit check uses the new boxes. For a two-line cover title in a widened box, or a smaller agenda.

Pictures are named `!!<spec name>_<part>` (or `!!<spec name>` without parts); charts and tables `!!<name>`. Morph matches these names on adjacent slides. The step bar, frame line and takeaway are text boxes named `!!steps`, `!!steps_desc` and `!!takeaway`, so they morph as well. A spec drawn on two slides with different `params` keeps its picture names, so a frame the two share holds while the chart in it changes.

## Charts

```js
{ name: "found", slot: "chart", type: "column", categories: ["Keyword\nsearch", "Hybrid\nsearch"],
  series: [{ name: "Haiku", values: [0.62, 0.81], color: "74C0FC" }, { name: "Sonnet", values: [0.66, null], color: "1971C2" }],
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

## Tables

```js
{ name: "options", slot: "table", header: ["", "Keyword search", "Hybrid search"], rows: [["Answered right", "0.62", "0.81"], ["Seconds per answer", "3", "5"]],
  widths: [1.2, 1, 1], mark: [[0, 2]], font: 16, align: ["l", "c", "c"] }
```

- `slot` names a `d.slot()` in the slide's drawing; or give `x, y, w, h` in slide pixels. `h` is a minimum: rows share it and grow to fit their text, from the top of the box. A small `h` lets rows hug their text.
- `mark`: `[row, column]` cells (body rows, 0-based) in bold accent colour on a light fill, for the best value in each row.
- `fit: true`: the largest font, from `font` (16) down to 12 pt, at which the rows fit `h`. Use it for tables of sentences.
- Without `align`, the first column and cells over 14 characters are left-aligned, short values centred.
- No table style: a bold header over a dark rule, light rules between rows, the first column bold. A `\n` in a cell breaks the line.

## Draw specs for slides

Scenes and slide drawings are ordinary draw specs ([../../draw/reference/api.md](../../draw/reference/api.md)) in the `deck` preset, where coordinates are slide pixels. On top of that:

| | |
| --- | --- |
| `options.frames` | A count, or an array of frame names. The spec runs once per frame with `frame` (0-based) and `frames` in the kit. |
| `d.part(name)` | Everything drawn next belongs to the Morph object `name`. A part drawn the same way in two frames renders to an identical image wherever it sits. |
| `d.part(name, { hidden: true })` | The part is covered on purpose in this frame (it waits under what it comes out of); the layout lint leaves it out. |
| `d.slot(name, x, y, w, h)` | A region that isn't drawn, where a native chart or table goes. |
| `params` (in the kit) | What the slide passes with `params: {...}`; `draw.mjs <spec> --params '{"note": "…"}'` renders it on its own the same way. Its strings are slide words: the outline prints them and the writing rules check them (ids like `"slip"` and colour codes are left out). |
| `d.text(..., { bold: true })`, `d.rect(..., { labelBold: true })` | Bold in the PNG and SVG. The `.excalidraw` file stays regular, as Excalidraw has no weights. |

Keep drawings in the content area, between the step bar and the takeaway: y 270–850 on a scene slide, y 190–850 on a slide without steps. The build warns (`space`) when a drawing spans less than about half of it, or leaves its lowest third empty; a scene is judged by everything its frames draw, and each earlier frame warns when it leaves more than a third of the area empty (lay the stage out from the first frame).

## `style`

Positions are slide pixels on the 1920×1080 canvas, scaled to the template's width.

| Key | Default | |
| --- | --- | --- |
| `steps` | `x 89, y 158, w 1714, h 46`, 14 pt, `ADB5BD`, active `00B0F0`, separator `  ›  ` | The breadcrumb |
| `desc` | `x 89, y 209, w 1714, h 46`, 13 pt, `6B7280` | The frame line |
| `takeaway` | `x 99, y 870, w 1719`, h 58 (102 with a limit), 18 pt bold, `00B0F0`, limit `E03131` | |
| `source` | `x 709, y 991, w 1128, h 30`, 11 pt, `6B7280`, right-aligned | About 50 Hangul or 90 Latin characters |
| `morphDuration` | `1500` | Milliseconds |
| `chart` | ink `1E1E1E`, axis `CED4DA`, gap 55, overlap −10, palette `74C0FC 1971C2 2F9E44 F08C00 9C36B5` | |
| `table` | 16 pt, ink `1E1E1E`, rules `CED4DA` (header `495057`), marked cells `1971C2` on `E7F5FF` | |
| `agenda` | `x 99, y 270, w 1700, h 580`, 24 pt, numbers `00B0F0` | Only when the agenda layout has no body placeholder |

## Writing rules

The story lint always checks structure, fit, identifiers and numbers:

- **Fit:** titles, subtitles, filled placeholders and agenda items against the template's own boxes and font sizes (`build.py boxes`): too many lines, a short word alone on the last line, an agenda taller than its box, a title on a layout without a title placeholder. Takeaways, limits, frame lines, steps and sources against the builder's boxes (with `options.style`), and tables against the takeaway.
- **Identifiers:** snake_case, camelCase, file names, function calls, item ids (`Q042`) and option codes (`H2`) in titles, takeaways, limits, frame lines and steps.
- **Numbers:** a metric (`0.87`, `1.00`) in a results slide's title, takeaway or limit that isn't one of its chart's values, nor the difference of two; a metric in a table that no chart in the deck shows (unless the cell says it's derived: 유도값, 추정, derived); a chart whose values all sit at the ceiling, within 8% of each other (show tiles instead).
- **Evidence:** a claim with more than one results slide; more than three table slides; an agenda of more than five parts; the winner's chapter with fewer than four scene frames, or fewer than another chapter.
- **Drawings and tables:** the writing rules below run on the text inside drawings and table cells too (all but the title, register, parenthesis and identifier rules). The layout lint flags, on a drawing's last frame, an empty box, a big box whose lower 40% is blank, and three or more blank cards. The build flags a table cell that wraps with one short word alone, and a column chart's category label wider than its column (viewers slant it).

The rest are the user's: a style file turns them on in a `lint` block, one rule per line (`-rule` turns one off):

````md
```lint
register polite
no-clause-dashes
no-arrows
no-semicolons
no-title-colons
tilde-ranges
few-parens
short-dot-lists
no-translationese
```
````

| Rule | Warns on |
| --- | --- |
| `register polite` / `register plain` | A Korean title, takeaway, limit or frame line in the other register |
| `no-clause-dashes` | An en or em dash, or a spaced hyphen, between clauses |
| `no-arrows` | `→`, `->` and other arrows in a sentence |
| `no-semicolons` | A semicolon |
| `no-title-colons` | A colon in a title |
| `tilde-ranges` | A numeric range written with a dash (`0.42–0.89`) |
| `few-parens` | Parentheses in a title, or more than one pair in a line |
| `short-dot-lists` | Four or more items strung with middle dots |
| `no-translationese` | Two or more of ~에 대해, ~를 통해, ~에 의해 … in a line, or one in a title |
| `prefer <term> over <a>\|<b>` | A paraphrase where the style wants the term (`prefer 메타데이터 over 꼬리표\|태그`); one line per term |
| `identifiers` | On by default; `-identifiers` turns it off. Sources may carry item ids and option codes, but not file names, paths or § marks |
| `placeholders` | On by default: stand-in labels ("조각 1", "값 A", "문서 2/3", "chunk 1", "TBD") in slide text, drawings, tables and params |

Sources aren't checked: they are references, not prose.

## Output

- `<out>.build/drawings/`: every frame's `.excalidraw`, PNG and parts.
- `<out>.build/deck.json`: the plan handed to `lib/slides/build.py`.
- `<out>.build/motion/NN-MM.png` (with `--motion`): each Morph transition halfway, at half size. Matched pieces sit at their midpoint, crossfades show both images at half opacity, entering and leaving pieces are half transparent, and each move is drawn from its start (dashed orange) to its end (solid green).

- `<out>.build/render/` (with `slides.mjs render`): `s-01.jpg`, … and `contact.jpg`, through LibreOffice.
- `<out>.build/text.md`: every word on every slide, drawings, tables and chart values included, for the fact and language checks and the final read-through. The outline lists chart values too.

Every build prints the story warnings, the `space` warnings, then one line per Morph transition: what `holds`, `moves`, `crossfades`, `enters` and `leaves`. It warns, from the pixels of each piece:
- when a moving piece runs over pieces that stay on the slide (thin lines such as group borders don't count, nor pieces it's drawn under; several crossing at once get one note: a gather or shuffle is usually deliberate);
- when two overlapping pieces swap stacking order;
- when a piece enters or leaves under a piece that crossfades, so it shows through halfway;
- when most pieces change in place and little moves (the frame reads like a slide swap).

A gather or shuffle (several pieces crossing at once) prints as a note and doesn't count as a warning. A Morph that would carry nothing over (no picture, chart or table on both slides) becomes a fade, listed on one line; set `transition: "morph"` on the slide to keep Morph. The last line counts the warnings: `warnings: 0 story, 0 layout, 0 space, 0 Morph (clean)`.
