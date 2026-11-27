# Layout API (`lib/diagram.mjs`)

A spec is an ES module. `draw.mjs` imports it, creates one `Diagram` per locale, and calls the default export with the kit. The spec needs no imports; it may import its own helpers by relative path (`import { frame } from "./kit.mjs"`), for example a frame several slides share:

```js
export const options = { locales: ["en", "ko"] };    // optional; see "Options" below

export default function (d, { C, t, box, FADED, FONTS, GROUP_ICON, locale, params }) {
  d.awsCloud(250, 190, 1570, 660);
  const ROW = 420;
  const api = d.iconAt("Arch_Amazon-API-Gateway_64", 390, ROW, { title: ["Amazon", "API Gateway"] });
  const fn = d.iconAt("Arch_AWS-Lambda_64", 590, ROW, { title: "AWS Lambda", sub: "chat-handler" });
  d.connect(api, fn);
}
```

Wrapped text (`d.wrap`, `d.para`) breaks at spaces and keeps a short number with the word before it ("Tier 1", "Haiku 5.5"); a no-break space (`\u00a0`) keeps any other pair together.

Coordinates are scene pixels, with y increasing downwards. In the `deck` preset they are slide pixels on 1920×1080, where 1 px is 0.5 pt: text at the default 22 px is 11 pt, and the lint warns under 20 px (10 pt). `params` is what a deck slide passes with `params: {...}` (empty otherwise), so one spec can draw several variants of a slide.

## Options

`export const options = {...}` sets any of these. Command-line flags win over them.

| Key | Default (`deck` / `doc`) | |
| --- | --- | --- |
| `preset` | `"deck"` | Selects the defaults below |
| `locales` | `["en"]` | With more than one locale, outputs get a `.<locale>` suffix |
| `name` | spec file name | Output base name |
| `font` | `"nunito"` / `"excalifont"` | Also `"code"` (Cascadia) and `"helvetica"`, or a font id |
| `hangul` | `"gothic"` / `"handwritten"` | How Hangul is drawn in PNG and SVG; the `.excalidraw` file is unaffected |
| `background` | `false` / `true` | `false` renders a transparent PNG |
| `scale` | `3` / `2` | Device pixels per scene pixel |
| `pad` | `10` / `16` | Export padding |
| `svg` | `false` | Also write `.svg` |
| `lint` | `true` | Print layout warnings |
| `frames` | none | A count, or an array of frame names: draw the spec once per frame (see "Parts") |
| `iconSize`, `titleSize`, `subSize`, `textSize`, `noteSize`, `groupTitleSize`, `labelSize` | 64, 24, 20, 22, 20, 22, 22 / 48, 15, 14, 16, 14, 16, 16 | |
| `minFont` | `20` / none | The lint warns on text smaller than this |
| `flowWidth`, `secondaryWidth`, `strokeWidth`, `groupStrokeWidth` | 2.5, 2, 2, 2 / 2, 1.5, 1.5, 1.5 | |

Inside the spec, `d.o` holds the resolved options, for example `d.o.iconSize`.

## Boxes

Every drawing call returns a box:

- `{x, y, w, h, cx, cy, r, b, top, bottom, left, right, foot}`
- `top`, `bottom`, `left` and `right` are `[x, y]` side midpoints.
- `foot` is the lowest drawn point.
- For icons, `bottom` and `foot` sit under the labels, and the box also has `labelBottom` and `below` (6 px under the labels).
- Groups also return `inner`: the area under the title band, with a 16 px margin.

`box(x, y, w, h)` builds the same geometry for any region, for example to `connect` to part of a group.

## Text

| Call | |
| --- | --- |
| `d.text(x, y, s, o)` | `s`: a string or an array of lines. `o`: `size`, `color`, `font`, `opacity`, `align` (`"left"`, `"center"` = centred on x, `"right"` = right edge at x), `vcenter` (centred on y), `bold` (PNG and SVG only: Excalidraw text has no weights, so the `.excalidraw` file stays regular). Returns `{top, h, bottom}`. |
| `await d.para(x, y, s, o)` | `d.text` wrapped to `o.maxWidth`, measured with the real fonts. Breaks at spaces, so Korean wraps between words. The spec's default export must be `async`. Returns `{top, h, bottom}` for stacking the next block. |
| `await d.wrap(s, o)` | The wrapped lines alone (`o.maxWidth`, `size`, `font`, `bold`), for a box label: `label: await d.wrap(s, { maxWidth: w - 40 })` |
| `d.note(x, y, s, o)` | Small grey text, for labels next to arrows |
| `d.t(en, ko)`, or `t` from the kit | The label for the current locale |
| `d.width(s, size)` | A rough single-line width, for layout decisions. Centred and right-aligned text is placed exactly after real measurement, so prefer `align` to arithmetic with `width`. |

## Icons

| Call | |
| --- | --- |
| `d.icon(name, cx, top, o)` | Icon centred on `cx`, top edge at `top`. `o`: `title`, `sub` (strings or arrays), `size`, `titleSize`, `subSize`, `titleColor`, `subColor`, `opacity`. |
| `d.iconAt(name, cx, cy, o)` | The same, centred on `(cx, cy)`. Use it for icons on a flow line. |
| `d.image(name, x, y, size, o)` | A bare icon at its top-left corner |

Names are the official file names without `.svg`. An unknown name fails with suggestions.

## Shapes

| Call | |
| --- | --- |
| `d.rect(x, y, w, h, o)` | `o`: `stroke`, `fill`, `fillStyle`, `strokeWidth`, `dashed`, `round` (`false` = square corners), `label` (string or lines), `labelSize`, `labelColor` (default: the stroke colour, so a faint box gets a faint label), `labelAlign`, `labelBold`, `valign`, `font`, `opacity`, `roughness`, `under` (draw behind everything) |
| `d.chip(cx, cy, w, h, label, o)` | Rounded grey chip centred on `(cx, cy)`, for stages, versions and endpoints |
| `d.marker(x, y, w, h)` | Yellow highlight drawn behind everything |
| `d.slot(name, x, y, w, h)` | A named region that isn't drawn: where `bin/slides.mjs` places a native chart. The drawing owns the position. |
| `d.raw(element)` | Any Excalidraw element skeleton, as an escape hatch |

## Groups

`d.group(x, y, w, h, o)`:

- `o.icon`: a 32 px icon, and the source of the default line colour.
- `o.title`, `o.color`, `o.dashed`, `o.fill`, `o.strokeWidth`, `o.titleSize`, `o.opacity`.

Named groups take `(x, y, w, h, o)` and accept the same `o` overrides:

| Call | Style |
| --- | --- |
| `d.awsCloud` | Solid #232f3e, AWS Cloud logo |
| `d.region` | Dashed #00a4a6, Region icon, title "AWS Region" / "AWS 리전" |
| `d.az` | Dashed #00a4a6, no icon |
| `d.vpc` | #8c4fff, VPC icon |
| `d.publicSubnet` | #7aa116, subnet icon |
| `d.privateSubnet` | #00a4a6, subnet icon |
| `d.securityGroup` | #dd344c, no icon |
| `d.account` | #e7157b, account icon |
| `d.corporateDC` | #7d8998, data-center icon |
| `d.autoScaling` | Dashed #ed7100, Auto Scaling icon |

Service groups use `d.group` with the service's `_32` icon: `{ icon: "Arch_Amazon-Bedrock-AgentCore_32", title: "AgentCore Runtime" }`.

## Arrows

| Call | |
| --- | --- |
| `d.arrow(points, o)`, alias `d.flow` | Through absolute `[x, y]` points. `o`: `color`, `width`, `dashed`, `start` (`true` adds a head at the start), `end` (`null` for no head), `label` (a grey note above the arrow's longest horizontal segment, or to the right of a vertical one; never on the line), `opacity`. |
| `d.secondary(points, o)`, alias `d.dashedArrow` | Grey, dashed and thinner |
| `d.line(points, o)` | A grey connector without heads |
| `d.connect(a, b, o)` | From box `a` to box `b`, 4 px clear of each. Straight when the boxes share a row or a column; otherwise an elbow. |

`d.connect` options:

- `o.via`: `"hv"` (the default) leaves `a`'s side and enters `b`'s top or bottom; `"vh"` leaves `a`'s top or bottom and enters `b`'s side.
- `o.x` or `o.y` pins the straight line.
- `o.gap` changes the clearance.
- `o.secondary: true` draws a grey dashed arrow.
- It returns the points, so you can place a note next to them.

## Legend

`d.legend(x, y, items, o)` draws one row. Each item is `{kind, text, color?, width?}`, where `kind` is `"flow"`, `"secondary"`, `"built"` (the marker) or `"faded"`.

## Parts

`d.part(name)`: everything drawn after the call belongs to `name`. Whatever was drawn before the first call is the part `base`. Each part renders to `<name>.parts/<part>.png`, and `manifest.json` records each part as `{png, x, y, w, h}` in scene pixels, in drawing order (later parts on top).

`d.part(name, { hidden: true })` marks a part that is covered on purpose in this frame, such as a piece waiting under the source it comes out of in the next frame; the lint leaves it out.

With `options.frames`, the spec runs once per frame, with `frame` (0-based) and `frames` (the count) in the kit, and writes `<name>.f1`, `<name>.f2`, and so on. A part drawn the same way in two frames renders to an identical PNG wherever it sits, because element ids, and the hand-drawn strokes seeded from them, count within the part. That is what lets PowerPoint's Morph move a piece without flicker. `bin/slides.mjs` turns frames into slides; see the `slides` skill.

## Constants

| Constant | |
| --- | --- |
| `C` | Colours: `text`, `sub`, `muted`, `faint`, `accent` (main flow), `orange`, `red`, `green`, `purple`, `teal`, `marker`, `chip`, `white`; and the AWS colours `cloud`, `region`, `vpc`, `publicSubnet`, `privateSubnet`, `security`, `account`, `corporate`, `ai`, `compute`, `database`, `dev`, `mgmt`, `integration`, `network`, `analytics`, `storage` |
| `FADED` | `35`, the opacity for elements from another step |
| `FONTS` | `{virgil: 1, helvetica: 2, code: 3, excalifont: 5, nunito: 6, comic: 8}` |
| `GROUP_ICON` | `32` |
