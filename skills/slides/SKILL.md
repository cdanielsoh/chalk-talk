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
| `node "<plugin-root>/bin/slides.mjs" outline <deck.mjs>` | The story alone: the argument map, then titles, steps, frame lines, tables, takeaways, limits, sources, with the story warnings. Draws nothing. `--blind` leaves out the brief and the argument, for the read-through test. |
| `node "<plugin-root>/bin/slides.mjs" <deck.mjs> [--motion] [--locale ko]` | Renders every drawing, prints what each Morph transition does, and writes the `.pptx`. `--motion` also writes each transition halfway through. Ends with a count of story, layout, space and Morph warnings. |
| `node "<plugin-root>/bin/slides.mjs" layouts <template.pptx> [--preview]` | The template's layouts, and each one's placeholders (idx, box, size), for `options.layouts` and a cover's `fill`. `--preview` also renders one slide per layout with its placeholders labelled, to pick layouts by eye. |
| `node "<plugin-root>/bin/slides.mjs" render <deck.pptx>` | Slide images (`s-01.jpg`, …) and `contact.jpg` of the whole deck through LibreOffice, with the fonts set up so Korean renders. |
| `node "<plugin-root>/bin/slides.mjs" diff <generated.pptx> <edited.pptx>` | What the user changed by hand: cuts, additions, moves, retitles, takeaway edits. |
| `node "<plugin-root>/bin/draw.mjs" <scene.mjs>` | One drawing on its own, every frame, with layout warnings. |

References: [reference/narrative.md](reference/narrative.md) (the story), [reference/morph.md](reference/morph.md) (the moves), [reference/style.md](reference/style.md) (the default house style), [reference/api.md](reference/api.md) (the deck spec). The worked example is [examples/deck.mjs](examples/deck.mjs) with its scene [examples/chat-turn.mjs](examples/chat-turn.mjs) and results frame [examples/latency.mjs](examples/latency.mjs).

## Workflow

The story comes first and is settled in text, where changing it is cheap. Drawing starts only after the user has seen the outline.

1. **Brief.** Find out who the audience is, what the deck asks them to decide or understand, the language and register, the length, the template, and who presents it (for the cover). Ask only for what you can't infer.
   - Pick the template's layouts with `slides.mjs layouts <template> --preview`: a cover, a divider, a content layout with a title band, an agenda with a body placeholder, and a closing (which may carry its own art and no title: `deck.closing({ fill })`).
   - Read the user's style before writing anything: `~/.config/excalidraw-aws-arch/style.md`, and `deck-style.md` next to the deck spec if present. They override [reference/style.md](reference/style.md), and their `lint` blocks turn on story checks.
   - Read all of the material, and note each document's date. Where documents disagree, the newest measurement wins and the older figure is history. Take the ask from the latest dated decision or recommendation, not from the oldest overview. Never invent a number.
   - Look for real runs to trace in the scenes: transcripts, logs, tool calls, an evaluated item with its answer. A scene built on a real run convinces; one built on a made-up example has to say so.
2. **Storyline.** Write the deck spec (`deck.mjs`, next to the user's material, never inside the plugin): `export const brief` with the `argument`, the claims the ask rests on, in order, the `options` the deck weighs (each gets a chapter), the `winner` among them, the `config` the ask recommends (the model, the option), and the `glossary`: every term from the material the slides will use, mapped to the word the presenter says ("hard set" → 고난도 문항, "root" → 루트, an arm's code → what it is); then every slide's title, steps, frame lines, takeaway, limit, source and `point` (the claim it supports). Each claim gets one results slide, in the recommended configuration; other tests of it are a line in a side panel or the source. The drawings don't need to exist yet. Build it from the arc and the default slides in [reference/narrative.md](reference/narrative.md): for an evaluation, explain each failure before its chart, contrast two answers to one question, show how far an automated step can be trusted, and end on an options × criteria table, then the decision. Start with `deck.cover()` (and `deck.agenda()` with four or more sections), and end with `deck.closing()`.
   - Run `slides.mjs outline deck.mjs` and fix every story warning: an untagged slide is a side investigation until it earns a claim, and a claim with only charts needs a slide that shows how it works or fails.
   - **Fact check.** Give a subagent the outline and the material (paths, not your summary) and ask it to check every number against the material, flag any figure an older document gives where a newer one measured it, check that each decision slide follows from the results slides before it, with the same configuration (model, option, region, cost basis), and check each recommendation against what the material rejects or warns against (its principles, rejected alternatives, open questions). Also check each scene's and diagram's claim against the benchmark result for the same component (a drawing that shows a fix working where the benchmark says it doesn't). Fix what it finds, and run the lint again.
   - **Language check** (for a deck not in English), after the fact fixes, so it reads the final wording: give a subagent `outline --blind` and the user's style file, and ask it to read every line aloud as the presenter would say it, and mark each one a native speaker wouldn't say in a talk: calques, configuration strings, fragments strung together. Tell it the style file's terms are fixed: it keeps the user's English terms and never trades them for Korean renderings. Rewrite the lines it marks, and run the lint again.
   - **Checkpoint:** show the user the outline and wait for their changes. This is where slides get cut, merged and reordered. Say which scenes trace a real run and which are illustrative, and ask for run logs that would ground the illustrative ones. Don't draw before the outline has passed both checks: a renamed term means redrawing.
3. **Storyboard each scene in words** before drawing it: what stays on the stage, and for each frame which piece holds, moves, changes state, enters or leaves ([reference/morph.md](reference/morph.md)). Put the storyboard in a comment at the top of the scene spec. Then check it against "What the eye follows" in morph.md:
   - What does the eye follow from frame to frame, and is that the thing the scene is about?
   - Does every move mean something the frame line says?
   - Does the layout read left to right in process order, with any boundary the story depends on drawn as a line?
   - Does each frame add at most one short explanatory label?
   - Are the things being compared brought next to each other?

   A storyboard where most pieces only rewrite their text is a table, not a scene; redo it. Under the storyboard, list the values sheet: every name and value the scene shows (a document's real file name and tier, the question as asked, the answer, a date), each with the material line it comes from. Use the real run's own values where the material has them, show every step the material documents (how the index is built as well as how it's queried), and give an illustrative scene a source that says so (`illustrative`, `예시`). For a long or central scene, show the storyboard to the user.
4. **Draw.** A scene is one draw spec with `options.frames`, drawn on the 1920×1080 canvas; every piece that moves or changes is its own `d.part()`. A results slide is a drawing with `d.slot("chart", ...)` for the native chart; a table slide needs no drawing. Render each drawing with `draw.mjs` (`--params '{…}'` for a drawing a slide passes params to), fix every layout warning, and look at the frames. A "blank cards" or "empty box" warning means the drawing shows placeholders: give each card its real name or value from the values sheet. Keep text at the preset's sizes (22 px is 11 pt on the slide; nothing under 20 px), and fill the content area: a small drawing in a big empty slide reads as unfinished.
5. **Build** with `slides.mjs deck.mjs --motion`, until its last line says `warnings: 0 story, 0 layout, 0 space, 0 Morph (clean)`.
   - Read the Morph summary against the storyboard. Each piece should do what the storyboard says. A piece that should hold but "crossfades" is drawn differently between frames; draw it identically.
   - Fix every Morph warning, and look at its `motion/` picture: a piece that runs over others needs a different start, end or route, or to be drawn under them; one that shows through a crossfade needs its cover to hold (put the changing text in its own part); a stacking swap needs the same drawing order in both frames. A "gather or shuffle" note is fine when the storyboard says so.
   - A `space` warning means the drawing leaves much of the content area empty, or a table runs into the takeaway: draw it bigger, or give it more to show; trim the table.
   - **Check the drawings' words.** The build writes `<out>.build/text.md`, every word on every slide with the drawings' text. Give a subagent that file and the material, and ask it to check every name, value and date in the scenes and diagrams against the material, and to mark any line a native speaker wouldn't say. The outline's checks never saw this text.
6. **Look at the slides.** Run `slides.mjs render out/deck.pptx`, look at `contact.jpg`, then at every slide image (100 dpi; `--dpi 150` to read small text). LibreOffice adds a space between Hangul and Latin words that PowerPoint doesn't; ignore it. Check:
   - each title fits its band, and the step bar sits under it;
   - each takeaway fits on one line;
   - the drawings stay between the step bar and the takeaway, with nothing overlapping, and the text is large enough to read from the back of the room.

   Then give a subagent only `<out>.build/text.md` (every word on the slides, drawings and chart values included, without the brief) and ask it what the deck recommends, and what the two strongest pieces of evidence are. If its answer doesn't match the brief's `ask`, fix the story, not the drawings.
7. **Hand over** the `.pptx` path, the slide count, which scenes are illustrative, and anything you assumed. Morph plays in PowerPoint; LibreOffice and Keynote fall back to a fade, so ask the user to play it in PowerPoint.
8. **Learn from the user's edits.** When the user comes back with the deck they presented, run `slides.mjs diff <generated.pptx> <edited.pptx>`. Turn the pattern behind the edits, not the individual edits, into rules for their `style.md`, with a `lint` line for any rule the story lint can check ([reference/api.md](reference/api.md#writing-rules)). Propose the rules and write them only after the user agrees.

## Rules that hold for every deck

- **No speaker notes.** The builder writes none. Everything the audience needs is on the slide: the title, the frame line and the takeaway.
- **One point per slide**, stated in the takeaway. A limit line only when the limit changes the decision.
- **Scenes explain, results prove.** A mechanism gets a Morph scene of 2–6 frames with a step bar; a number gets a native chart in a drawn frame; a choice between options gets a native table.
- **Every content slide supports a claim** of the brief's argument, and the deck states each claim in the order the argument makes it.
- **Keep the user's material and the template out of the plugin.** Specs, renders and decks live with the user's project.
