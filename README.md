# chalk-talk

A plugin for Codex and Claude Code for chalk talks: explaining a technical system by drawing it. It builds PowerPoint decks whose scenes build up with Morph transitions, and draws AWS architecture diagrams in hand-drawn [Excalidraw](https://excalidraw.com) style with the official [AWS Architecture Icons](https://aws.amazon.com/architecture/icons/).

![A Morph scene built with the slides skill: an improvement loop assembled around a running agent, one step per frame](docs/slides-preview.gif)

*A Morph scene the slides skill built for a public talk, "AgentOps on Amazon Bedrock AgentCore", moved onto a blank template. The improvement loop is assembled around an agent that's already running, one step per frame, and the last frame shows the loop closing. GitHub can't play PowerPoint, so this GIF approximates Morph: pictures glide by name, and text crossfades.*

## Two skills

### Decks (`slides`)

You give the agent your material (results, design docs, code, an earlier deck) and say who the deck is for. The agent then:

1. writes the storyline first: the argument, each slide's title and takeaway, and one running example. You review that outline before anything is drawn;
2. checks every number against your material, and reads the wording as a native speaker would say it;
3. draws each mechanism as a Morph scene on that running example, one change per frame: pieces hold, move, change state, enter and leave, and a deep dive zooms into the overview instead of starting over;
4. puts results in native PowerPoint charts and tables, so the numbers stay editable;
5. writes the slides into your template, with no speaker notes: everything the audience needs is on the slide;
6. checks the build: every Morph transition, text that fits its box, drawings that fill the slide.

When you come back with the deck you actually presented, a diff against the generated one turns your hand edits into style rules for the next deck.

### Diagrams (`draw`)

You describe the architecture. The agent writes a short layout script, renders it to an editable `.excalidraw` file and a PNG (SVG if you ask), checks the layout for overlaps and crossing arrows, and looks at the image until it's clean. Every deck scene is drawn the same way.

![Example: a chat agent on Amazon Bedrock AgentCore](docs/preview.png)

- **Real Excalidraw output.** The diagrams are rendered by the Excalidraw library itself, so the `.excalidraw` files open and edit on excalidraw.com. Text is measured with the real fonts, which keeps centred labels exact in English and Korean.
- **AWS toolkit conventions.** The diagrams follow the AWS Architecture Icons PowerPoint toolkit:
  - group boxes for AWS Cloud, Region, VPC, subnets and service groups, coloured by service category;
  - service names under the icons;
  - blue arrows for the main flow and grey dashed arrows for secondary flows.
- **Slides and docs.** The `deck` preset uses a 1920×1080 canvas that maps 1:1 to slide pixels and renders transparent 3× PNGs; `d.part()` splits a diagram into build steps for Morph. The `doc` preset renders in Excalifont on a white background.
- **Two locales from one layout.** Write labels as `t("English", "한국어")`.
- **Other generators.** Excalidraw skeleton JSON written by scripts in other languages renders with the same command: either `{pad, components, files}` or a bare element array.

## Install

Requirements: Node.js 20 or later, `unzip`, and macOS or Linux. Building PowerPoint decks also needs Python 3.10 or later; setup puts python-pptx in its own venv, and skips it with a warning when there is no Python. Setup downloads about 480 MB, most of it Playwright's headless Chromium and the npm packages.

### Codex

From GitHub:

```bash
codex plugin marketplace add cdanielsoh/chalk-talk
codex plugin add chalk-talk@chalk-talk
```

From a local clone, run these commands from the repository root:

```bash
codex plugin marketplace add "$PWD"
codex plugin add chalk-talk@chalk-talk
```

Start a new Codex chat after installation. Codex installs a cached copy of the plugin; reinstall after editing a local checkout, then start a new chat.

### Claude Code

From GitHub:

```bash
claude plugin marketplace add cdanielsoh/chalk-talk
claude plugin install chalk-talk@chalk-talk
```

From a local clone, as a skills-directory plugin. Edits take effect in the next session, with no reinstall:

```bash
git clone https://github.com/cdanielsoh/chalk-talk.git
ln -s "$PWD/chalk-talk" ~/.claude/skills/chalk-talk
```

### Runtime setup

The agent runs the one-time setup on first use if needed. You can also run it yourself from the repository root:

```bash
node bin/setup.mjs        # npm packages, Chromium, AWS icon package, python-pptx -> ~/.cache/chalk-talk
```

Setup installs everything under `~/.cache/chalk-talk`, or under `CHALK_TALK_HOME` if you set it, so plugin updates don't wipe it. Run `node bin/setup.mjs --icons` to pick up a new AWS icon release.

## Use

### Decks

Ask for a deck, for example *"Turn these benchmark results into a 20-minute deck for the platform team, in our template"*, or invoke `/chalk-talk:slides` (Codex: `$chalk-talk:slides`).

The tools can also be run by hand:

```bash
node bin/slides.mjs outline deck.mjs                  # the story only: titles, steps, frame lines, takeaways
node bin/slides.mjs deck.mjs --motion                 # render, check every Morph transition, write the .pptx
node bin/slides.mjs render out/deck.pptx              # slide images and a contact sheet
node bin/slides.mjs templates                         # templates options.template can name
node bin/slides.mjs layouts corp-template.pptx        # layout names for options.layouts
node bin/slides.mjs diff generated.pptx edited.pptx   # what you changed by hand
```

A deck spec lists the slides. A scene is a draw spec with `options.frames`, and each `d.part()` in it becomes a picture that Morph matches from frame to frame. Adapted from the example deck: one spec shown as two scenes, so the second zooms into the first.

```js
export const options = { template: "acme-2026", out: "out/agentcore-turn.{locale}.pptx", eaFont: "Apple SD Gothic Neo" };

export default function (deck, { t }) {
  deck.cover(t("Chat agents on AgentCore", "AgentCore 위의 채팅 에이전트"));
  deck.section(t("How a chat turn runs", "채팅 한 턴이 도는 방식"));
  deck.scene("chat-turn.mjs", {
    title: t("One chat turn on AgentCore", "AgentCore에서의 채팅 한 턴"),
    steps: ["① Request", "② Reason", "③ Act", "④ Answer"],
    frames: ["The prompt comes in through API Gateway and Lambda", "…", "…", "…"],
    takeaway: t("The runtime holds the loop, and tools and memory are services it calls", "런타임은 루프만 맡고, 도구와 메모리는 호출하는 서비스입니다"),
    range: [1, 4],
  });
  deck.scene("chat-turn.mjs", {
    title: t("Inside the runtime, the same turn timed", "런타임 안에서 본 같은 턴"),
    steps: ["① Zoom in", "② Round 1", "③ Round 2"],
    frames: ["We zoom into the runtime and lay the same turn out in time", "…", "…"],
    takeaway: t("The turn waits mostly on the model, not on the tools", "한 턴은 도구보다 모델을 기다리는 시간이 대부분입니다"),
    range: [5, 7],
  });
  deck.slide({ title: t("Most of a turn is the model call", "한 턴의 대부분은 모델 호출입니다"), draw: "latency.mjs", charts: [/* a native chart in the drawing's slot */] });
  deck.closing(t("Thank you", "감사합니다"));
}
```

`options.template` takes a path, or the name of a template in a templates folder: your own in `~/.config/chalk-talk/templates/`, kept out of any repo (a company template, say), then the plugin's [`templates/`](templates/). Without one, the deck uses a blank 16:9 template.

See [`skills/slides/SKILL.md`](skills/slides/SKILL.md) for the workflow, [`skills/slides/reference/`](skills/slides/reference/) for the deck API, the Morph moves, the story and the default style, and [`skills/slides/examples/`](skills/slides/examples/) for the complete example deck.

### Diagrams

Ask for a diagram, for example *"Draw the architecture of this repo's CDK app for a slide"*.

- **Codex:** select `chalk-talk:draw` from the `$` skill picker, or include `$chalk-talk:draw` in your prompt.
- **Claude Code:** invoke `/chalk-talk:draw`.

The tools can also be run by hand:

```bash
node bin/icons.mjs lambda "load balancer" nat                # find icon names
node bin/draw.mjs my-arch.mjs                                # spec -> my-arch.excalidraw, my-arch.png
node bin/draw.mjs my-arch.mjs --preset doc --svg             # docs style, plus SVG
node bin/draw.mjs components.json --out render               # skeleton JSON from another generator
node bin/draw.mjs my-arch.excalidraw                         # re-render after editing on excalidraw.com
```

A spec is a small ES module that uses no imports:

```js
export const options = { locales: ["en", "ko"] };

export default function (d, { t }) {
  d.awsCloud(250, 190, 1570, 660);
  const ROW = 420;
  const api = d.iconAt("Arch_Amazon-API-Gateway_64", 390, ROW, { title: ["Amazon", "API Gateway"] });
  const fn = d.iconAt("Arch_AWS-Lambda_64", 590, ROW, { title: "AWS Lambda", sub: t("chat handler", "채팅 핸들러") });
  d.connect(api, fn);
}
```

See [`skills/draw/reference/api.md`](skills/draw/reference/api.md) for the API, and [`skills/draw/examples/agent-on-agentcore.mjs`](skills/draw/examples/agent-on-agentcore.mjs) for the full example above.

## Layout

| Path | Contents |
| --- | --- |
| `.codex-plugin/plugin.json` | Codex plugin manifest and display metadata |
| `.agents/plugins/marketplace.json` | Codex marketplace for local and Git installs |
| `.claude-plugin/` | Claude Code plugin manifest and a one-plugin marketplace |
| `skills/draw/` | Shared skill: `SKILL.md` (workflow and conventions), the API reference and the example |
| `skills/slides/` | The deck skill: `SKILL.md`, references (deck API, Morph moves, story, style) and an example deck |
| `templates/` | PowerPoint templates that can ship publicly, by name for `options.template` |
| `docs/` | The README's preview images |
| `assets/` | Plugin icon for the Codex plugin browser |
| `bin/` | `setup.mjs`, `draw.mjs`, `icons.mjs`, `slides.mjs` |
| `lib/` | `diagram.mjs` (layout DSL), `render.mjs` (spec to PNG and parts), `browser-entry.js` (runs in headless Chromium), `harness.mjs`, `lint.mjs`, `icons.mjs`, `home.mjs`; `slides/`: `build.py` (python-pptx deck writer and diff), `story.mjs` (outline and story lint), `motion.mjs` (Morph summary and previews) |
| `package.json`, `package-lock.json` | The pinned runtime dependencies that setup installs |

## AWS icons

The icons are not included in this repository. `bin/setup.mjs` downloads the official icon package from <https://aws.amazon.com/architecture/icons/>, and specs refer to icons by their original file names (`Arch_AWS-Lambda_64`). AWS permits customers and partners to use the icons to create architecture diagrams; see that page for the terms.

## License

[MIT](LICENSE). The license covers this repository's code and docs, not the AWS icons, which setup downloads from AWS under AWS's own terms.
