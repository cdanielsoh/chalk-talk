---
name: slides
description: Build PowerPoint decks that explain with drawings and Morph transitions. Works out the storyline from the user's material, draws Excalidraw-style scenes (with the official AWS icons) once per Morph frame, adds native charts for results, and writes the slides into the user's template. Use when asked to make, outline, restructure or rebuild a slide deck or presentation, to explain a concept or a system step by step across slides, to show results in a deck, to make a Morph build, or to learn from a deck the user edited by hand.
---

# Build a deck that explains with Morph

This skill works in Codex and Claude Code. Resolve `<plugin-root>` from the real path of this `SKILL.md`: the plugin root is two directories above its containing directory, `skills/slides/`. Resolve symlinks before walking up. Claude Code also supplies `${CLAUDE_PLUGIN_ROOT}`. Use the absolute plugin root in the commands below.

Drawings use the `draw` skill's layout API ([../draw/reference/api.md](../draw/reference/api.md)); read it before writing a scene.

| Command | What it does |
| --- | --- |
| `node "<plugin-root>/bin/setup.mjs"` | Once per machine. Installs the drawing tools, the AWS icons and python-pptx (in its own venv). |
| `node "<plugin-root>/bin/slides.mjs" outline <deck.mjs>` | The story alone: titles, steps, frame lines, takeaways, limits, sources, with the story warnings. Draws nothing. |
| `node "<plugin-root>/bin/slides.mjs" <deck.mjs> [--motion] [--locale ko]` | Renders every drawing, prints what each Morph transition does, and writes the `.pptx`. `--motion` also writes each transition halfway through. |
| `node "<plugin-root>/bin/slides.mjs" layouts <template.pptx>` | The template's layout names, for `options.layouts`. |
| `node "<plugin-root>/bin/slides.mjs" diff <generated.pptx> <edited.pptx>` | What the user changed by hand: cuts, additions, moves, retitles, takeaway edits. |
| `node "<plugin-root>/bin/draw.mjs" <scene.mjs>` | One drawing on its own, every frame, with layout warnings. |

References: [reference/narrative.md](reference/narrative.md) (the story), [reference/morph.md](reference/morph.md) (the moves), [reference/style.md](reference/style.md) (the default house style), [reference/api.md](reference/api.md) (the deck spec). The worked example is [examples/deck.mjs](examples/deck.mjs) with its scene [examples/chat-turn.mjs](examples/chat-turn.mjs) and results frame [examples/latency.mjs](examples/latency.mjs).

## Workflow

The story comes first and is settled in text, where changing it is cheap. Drawing starts only after the user has seen the outline.

1. **Brief.** Find out who the audience is, what the deck asks them to decide or understand, the language and register, the length and the template. Take the content from the user's material (results, docs, code, an earlier deck) and never invent numbers. Ask only for what you can't infer.
   - Read the user's style before writing anything: `~/.config/excalidraw-aws-arch/style.md`, and `deck-style.md` next to the deck spec if present. They override [reference/style.md](reference/style.md).
2. **Storyline.** Write the deck spec (`deck.mjs`, next to the user's material, never inside the plugin) with `export const brief` and every slide's title, steps, frame lines, takeaway, limit and source. The drawings don't need to exist yet. Use [reference/narrative.md](reference/narrative.md) for the arc and the devices.
   - Run `slides.mjs outline deck.mjs` and fix every story warning.
   - **Checkpoint:** show the user the outline and wait for their changes. This is where slides get cut, merged and reordered.
3. **Storyboard each scene in words** before drawing it: what stays on the stage, and for each frame which piece holds, moves, changes state, enters or leaves ([reference/morph.md](reference/morph.md)). Put the storyboard in a comment at the top of the scene spec. Then check it against "What the eye follows" in morph.md:
   - What does the eye follow from frame to frame, and is that the thing the scene is about?
   - Does every move mean something the frame line says?
   - Does the layout read left to right in process order, with any boundary the story depends on drawn as a line?
   - Does each frame add at most one short label?
   - Are the things being compared brought next to each other?

   A storyboard where most pieces only rewrite their text is a table, not a scene; redo it. For a long or central scene, show the storyboard to the user.
4. **Draw.** A scene is one draw spec with `options.frames`, drawn on the 1920×1080 canvas; every piece that moves or changes is its own `d.part()`. A results slide is a drawing with `d.slot("chart", ...)` for the native chart. Render each drawing with `draw.mjs`, fix every layout warning, and look at the frames.
5. **Build** with `slides.mjs deck.mjs --motion`.
   - Read the Morph summary against the storyboard. Each piece should do what the storyboard says. A piece that should hold but "crossfades" is drawn differently between frames; draw it identically.
   - Fix every Morph warning, and look at its `motion/` picture: a piece that runs over others needs a different start, end or route; one that shows through a crossfade needs its cover to hold (put the changing text in its own part); a stacking swap needs the same drawing order in both frames. A "gather or shuffle" note is fine when the storyboard says so.
6. **Look at the slides.** Convert to images (`soffice --headless --convert-to pdf`, then `pdftoppm -jpeg -r 60`) and view every slide. Check:
   - the title band is clear and the step bar sits under it;
   - each takeaway fits on one line;
   - the drawings stay between the step bar and the takeaway, with nothing overlapping.

   Then give a subagent only the `outline` output and ask it to state what the deck recommends and why. If it can't, fix the story, not the drawings.
7. **Hand over** the `.pptx` path, the slide count, and anything you assumed. Morph plays in PowerPoint; LibreOffice and Keynote fall back to a fade, so ask the user to play it in PowerPoint.
8. **Learn from the user's edits.** When the user comes back with the deck they presented, run `slides.mjs diff <generated.pptx> <edited.pptx>`. Turn the pattern behind the edits, not the individual edits, into rules for their `style.md`. Propose the rules and write them only after the user agrees.

## Rules that hold for every deck

- **No speaker notes.** The builder writes none. Everything the audience needs is on the slide: the title, the frame line and the takeaway.
- **One point per slide**, stated in the takeaway. A limit line only when the limit changes the decision.
- **Scenes explain, results prove.** A mechanism gets a Morph scene of 2–6 frames with a step bar; a number gets a native chart in a drawn frame.
- **Keep the user's material and the template out of the plugin.** Specs, renders and decks live with the user's project.
