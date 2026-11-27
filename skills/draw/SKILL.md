---
name: draw
description: Draw AWS architecture diagrams (and other box-and-arrow technical diagrams) in hand-drawn Excalidraw style with the official AWS Architecture Icons. Writes a small layout script, renders an editable .excalidraw file plus PNG/SVG, lints the layout and checks the image. Use when asked to draw, redraw or update an architecture diagram, an AWS diagram or an Excalidraw diagram, to build a diagram up across slides with Morph, or to re-render a components.json or .excalidraw file.
---

# Draw an architecture diagram in Excalidraw

This skill works in Codex and Claude Code. Resolve `<plugin-root>` from the real path of this `SKILL.md`: the plugin root is two directories above its containing directory, `skills/draw/`. Resolve symlinks before walking up. Claude Code also supplies `${CLAUDE_PLUGIN_ROOT}`. Use the absolute plugin root in the commands below, regardless of the current working directory.

Everything runs from the plugin's `bin/`:

| Command | What it does |
| --- | --- |
| `node "<plugin-root>/bin/setup.mjs"` | Once per machine. Installs Excalidraw, Playwright's Chromium and the full AWS icon package into `~/.cache/excalidraw-aws-arch`. Run it whenever `draw.mjs` says a package is missing. `--icons` refreshes only the icon package. |
| `node "<plugin-root>/bin/icons.mjs" <query> ...` | Finds icon names (`lambda`, `s3`, `"load balancer"`, `nat`). |
| `node "<plugin-root>/bin/draw.mjs" <spec.mjs> [--out DIR]` | Renders a spec to `<name>.excalidraw` and `<name>.png`, plus `<name>.parts/` when the spec uses parts, and prints lint warnings. |

The layout API is in [reference/api.md](reference/api.md). The worked example is [examples/agent-on-agentcore.mjs](examples/agent-on-agentcore.mjs): start every new diagram from it. For a slide scene or a results frame in a deck, start from the `slides` skill's examples instead (`chat-turn.mjs`, `latency.mjs`).

## Workflow

1. **Get the facts first.** List the components, the main flow (one path, read left to right), and the secondary flows: auth, memory, logs, artifacts. Decide the one thing the reader must take away. Take all of this from the user's sources (code, IaC, an earlier deck, notes) and don't add services that aren't there. If you're replacing an existing diagram, read it first. If a fact you need is missing, ask; don't guess.
2. **Pick the target.** Use preset `deck` (the default) for slides, and `doc` for docs, READMEs or workshop pages. See [Presets](#presets).
3. **Find the icons** with `icons.mjs`. Use `Arch_<Service>_64` for standalone services, `Res_<Service>_<Resource>_48` for resources (draw these with `size: 48`), and the `_32` service icons for group corners.
4. **Plan the grid before writing coordinates.**
   - Put the main flow on one centre line (`const ROW = ...`), each icon at `d.iconAt(name, cx, ROW)`.
   - Fix the columns (`cx`) next. Leave 150–220 px between icon centres in a row, so each arrow has room for a note.
   - Then draw the group boxes around their contents, with 20–40 px of margin and room for the 32 px title band.
   - Run the secondary flows above or below the main line, so they never cross it.
5. **Write the spec** (`<name>.mjs`) where the user keeps their diagrams: next to the deck specs or in a `diagrams/` folder. Never inside the plugin.
6. **Render**, then fix every lint warning. Each one is a real overlap, a text cut by a border, an arrow through a label or icon, or crossing arrows. The rare intended exception, such as an arrow that deliberately passes behind a group title, gets a comment in the spec.
7. **Look at the PNG** with the available image-viewing tool (`view_image` in Codex, `Read` in Claude Code), using the PNG's absolute path.
   - Arrows end about 4 px from the icon edges and their notes sit next to the right arrow.
   - Groups enclose their contents with even margins, and nothing touches a group title.
   - Spacing is consistent and the eye can follow the main flow.

   Fix and re-render; it usually takes 2–4 rounds. For a deck slide, also check that the drawing fills the slide's content area: y 270–850 under a step bar, y 190–850 without one, between the title band and the takeaway.
8. **Report** the paths (`.png`, `.excalidraw`, and `.parts/manifest.json` if there are parts), what the diagram shows, and anything you assumed.

## Conventions

These follow the AWS Architecture Icons PowerPoint toolkit, drawn by hand.

- **Group boxes** have square corners, a 32 px icon flush in the top-left corner (never resized) and the title beside it.
  - AWS Cloud (`d.awsCloud`): solid #232f3e.
  - Region (`d.region`): dashed #00a4a6.
  - VPC (`d.vpc`): #8c4fff.
  - Subnets, AZ, account, security group and corporate data center have their own helpers.
  - Service groups (`d.group(..., { icon: "Arch_Amazon-Elastic-Container-Service_32", title })`) take the category colour of their icon automatically.
- **Standalone icons** carry the official service name (`Amazon Bedrock`, `AWS Lambda`) and then the resource name or role in grey (`chat-handler`, `user pool`), centred under the icon. Split long names over two lines: `["Amazon", "API Gateway"]`.
- **Arrows:** blue solid arrows for the main flow, grey dashed arrows for secondary flows. Use straight lines and right angles, and end them 4 px from icon edges (`d.connect` does this).
  - Put short grey notes above horizontal arrows and to the right of vertical ones.
  - Use a two-headed arrow (`start: true`) only for real read/write pairs.
- **Legend:** add one row of `d.legend` when the diagram uses both kinds of arrow.
- **Builds and focus:** fade what belongs to another step (`opacity: FADED`). Put the yellow `d.marker` behind what is new or what the reader builds; it sits under everything in its own part, so the part keeps its stacking place.
- **Products without an AWS icon** (Slack, GitHub, Notion, a laptop): use the closest generic resource icon (`Res_Users_48_Light`, `Res_Git-Repository_48_Light`, `Res_Client_48_Light`, `Res_Mobile-client_48_Light`) with the product's name as its title, or a labelled box. Never draw a product's logo.
- **Shared icons.** Several services share one icon (AgentCore Runtime, Gateway, Memory and Identity all use `Arch_Amazon-Bedrock-AgentCore`). Title each with its own name, and draw what sets it apart: the tools behind Gateway, the records in Memory. Bedrock Knowledge Bases and models use the Bedrock icon. On an architecture slide, name the deployed pieces (the Lambda function, the tool, the table), not only the services.
- **Show only what the page or slide needs.** Never mention a talk or a deck inside the diagram.
- **Korean:** write every descriptive label as `t("English", "한국어")` and set `options.locales = ["en", "ko"]`.
  - Keep AWS service, product and feature names, resource names and console labels in English.
  - In the `deck` preset, Hangul renders in the system gothic. In `doc` it uses Excalidraw's hand-drawn Xiaolai.
- **Nunito has no arrow (→) or Greek glyphs.** Write the words or draw a real arrow. Use ` · ` as the separator.

## Presets

| | `deck` (default) | `doc` |
| --- | --- | --- |
| Use for | PowerPoint slides | Docs, READMEs, workshop pages |
| Canvas | 1920×1080 = the slide in pixels | Any size; start at (0, 0) |
| Font | Nunito, Hangul in the system gothic | Excalifont, Hangul hand-drawn |
| PNG | Transparent, 3× | White, 2× |
| Sizes | Icons 64, titles 24, text 22, subs 20 (nothing under 20 px, 10 pt on the slide), arrows 2.5 | Icons 48, titles 15, subs 14, arrows 2 |

Override any of these in `export const options` or on the command line, for example `--scale 1 --background --svg`.

## Slides and Morph builds

- **Whole decks:** to build slides, a Morph scene across several frames, or a results slide with a chart, use the `slides` skill. It writes the `.pptx` from these drawings.
- **Placement:** in the `deck` preset, scene coordinates are slide pixels. Place each PNG at its manifest `x, y, w, h`. One px is 6350 EMU, and 1920 px is 13.333 in.
- **Morph builds:** split the drawing with `d.part("name")`, one call per build step. Whatever is drawn before the first call is the part `base`.
  - Each part renders on its own to `<name>.parts/<part>.png`, and `<name>.parts/manifest.json` records its offset.
  - Put the parts on successive slides, keeping each shape's name the same from slide to slide, and give the slides a Morph transition. Parts are drawn with the same strokes as the full drawing, so a finished build matches it.
  - For pieces that move between slides, draw one spec with `options.frames` (see [reference/api.md](reference/api.md#parts)): a part drawn the same way renders identically in every frame.
- **Other generators:** projects that write Excalidraw skeleton JSON in another language, such as Python helpers that emit `{pad, components: {name: [elements]}, files}`, render with `draw.mjs components.json --out <dir>/render`.
  - Each component renders at its own scene coordinates to `<name>.png|.svg|.excalidraw`, and `manifest.json` records `{png, x, y, w, h}` per component for the slide builder to place.
  - Lint is off in this mode; turn it on with `--lint`.

## Editing by hand

- **Open in the editor:** the `.excalidraw` file opens at <https://excalidraw.com> (menu, then Open) or in the VS Code Excalidraw extension.
- **Re-render an edited file:** `draw.mjs <file.excalidraw> [--preset doc]`.
- **Carry edits back:** re-rendering the spec overwrites the `.excalidraw` file, so copy every editor change you keep back into the spec.
