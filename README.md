# excalidraw-aws-arch

A plugin for Codex and Claude Code that draws AWS architecture diagrams in hand-drawn [Excalidraw](https://excalidraw.com) style, with the official [AWS Architecture Icons](https://aws.amazon.com/architecture/icons/).

You describe the architecture. The agent then:

1. writes a short layout script;
2. renders it to an editable `.excalidraw` file and a PNG (SVG if you ask);
3. checks the layout for overlaps and crossing arrows;
4. looks at the image and iterates until it's clean.

![Example: a chat agent on Amazon Bedrock AgentCore](docs/preview.png)

## What you get

- **Real Excalidraw output.** The diagrams are rendered by the Excalidraw library itself, so the `.excalidraw` files open and edit on excalidraw.com. Text is measured with the real fonts, which keeps centred labels exact in English and Korean.
- **AWS toolkit conventions.** The diagrams follow the AWS Architecture Icons PowerPoint toolkit:
  - group boxes for AWS Cloud, Region, VPC, subnets and service groups, coloured by service category;
  - service names under the icons;
  - blue arrows for the main flow and grey dashed arrows for secondary flows.
- **Slides.** The `deck` preset uses a 1920×1080 canvas that maps 1:1 to slide pixels and renders transparent 3× PNGs. `d.part()` splits a diagram into build steps. Each step renders separately, with its offset recorded in a manifest, for PowerPoint Morph builds.
- **Docs.** The `doc` preset renders in Excalifont on a white background.
- **Two locales from one layout.** Write labels as `t("English", "한국어")`.
- **Other generators.** Excalidraw skeleton JSON written by scripts in other languages renders with the same command: either `{pad, components, files}` or a bare element array.

## Install

Requirements: Node.js 20 or later, `unzip`, and macOS or Linux. Building PowerPoint decks (`bin/slides.mjs`, in progress) also needs Python 3.10 or later; setup puts python-pptx in its own venv. Setup downloads about 480 MB, most of it Playwright's headless Chromium and the npm packages.

### Codex

From GitHub:

```bash
codex plugin marketplace add cdanielsoh/excalidraw-aws-arch
codex plugin add excalidraw-aws-arch@excalidraw-aws-arch
```

From a local clone, run these commands from the repository root:

```bash
codex plugin marketplace add "$PWD"
codex plugin add excalidraw-aws-arch@excalidraw-aws-arch
```

Start a new Codex chat after installation. Codex installs a cached copy of the plugin; reinstall after editing a local checkout, then start a new chat.

### Claude Code

From GitHub:

```bash
claude plugin marketplace add cdanielsoh/excalidraw-aws-arch
claude plugin install excalidraw-aws-arch@excalidraw-aws-arch
```

From a local clone, as a skills-directory plugin. Edits take effect in the next session, with no reinstall:

```bash
git clone https://github.com/cdanielsoh/excalidraw-aws-arch.git
ln -s "$PWD/excalidraw-aws-arch" ~/.claude/skills/excalidraw-aws-arch
```

### Runtime setup

The agent runs the one-time setup on first use if needed. You can also run it yourself from the repository root:

```bash
node bin/setup.mjs        # npm packages, Chromium, AWS icon package -> ~/.cache/excalidraw-aws-arch
```

Setup installs everything under `~/.cache/excalidraw-aws-arch`, or under `EXCALIDRAW_AWS_ARCH_HOME` if you set it, so plugin updates don't wipe it. Run `node bin/setup.mjs --icons` to pick up a new AWS icon release.

## Use

Ask Codex or Claude Code for a diagram, for example *"Draw the architecture of this repo's CDK app for a slide"*.

- **Codex:** select `excalidraw-aws-arch:draw` from the `$` skill picker, or include `$excalidraw-aws-arch:draw` in your prompt.
- **Claude Code:** invoke `/excalidraw-aws-arch:draw`.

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
| `assets/` | Plugin icon for the Codex plugin browser |
| `bin/` | `setup.mjs`, `draw.mjs`, `icons.mjs`, `slides.mjs` (decks; in progress) |
| `lib/` | `diagram.mjs` (layout DSL), `render.mjs` (spec to PNG and parts), `browser-entry.js` (runs in headless Chromium), `harness.mjs`, `lint.mjs`, `icons.mjs`, `home.mjs`; `slides/build.py` (python-pptx deck writer) |
| `package.json`, `package-lock.json` | The pinned runtime dependencies that setup installs |

## AWS icons

The icons are not included in this repository. `bin/setup.mjs` downloads the official icon package from <https://aws.amazon.com/architecture/icons/>, and specs refer to icons by their original file names (`Arch_AWS-Lambda_64`). AWS permits customers and partners to use the icons to create architecture diagrams; see that page for the terms.

## License

[MIT](LICENSE). The license covers this repository's code and docs, not the AWS icons, which setup downloads from AWS under AWS's own terms.
