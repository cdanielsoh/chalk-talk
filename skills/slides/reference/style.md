# Default house style

The user's own style overrides this file. Read, in order, and let later files win:

1. this file;
2. `~/.config/excalidraw-aws-arch/style.md`, the user's personal style, kept outside any repo;
3. `deck-style.md` next to the deck spec, the style of one project or audience.

Write new rules into the user's file, never here, and only after the user agrees. Learn them from `slides.mjs diff` (see the workflow in `SKILL.md`). A rule the story lint can check also gets a line in the file's `lint` block ([api.md](api.md#writing-rules)).

## Slides

- **Layout:** title band at the top, then the step bar and frame line (scenes), the drawing between y 270 and 850, the takeaway at y 870, and the source at the bottom right. The positions are in `style` in [api.md](api.md).
- **Colours:** blue `00B0F0` for the takeaway and the active step, red `E03131` for the limit line, grey `6B7280` for frame lines and sources. Charts use `74C0FC` and `1971C2` for two series.
- **Transitions:** Morph (1.5 s) on content slides, Fade on section dividers.
- **Drawings:** the draw skill's `deck` preset (Nunito, Hangul in the system gothic, transparent 3× PNG). Text at 22 px (11 pt), card titles 24 px, nothing under 20 px. Card titles and key numbers in bold. A drawing fills the content area.
- **Cover, agenda, closing:** the template's title-slide layout with the presenter's name and role, an agenda when there are four or more sections, and the template's closing layout.
- **Slide numbers:** off unless the user's template or style asks for them.
- **No speaker notes.**

## Text

- **Titles:** the slide's point, or a plain name for its subject. No slogans or puns.
- **Takeaway:** one line and one claim. Prefer the claim the evidence supports to a summary of what the slide shows.
- **Limit lines:** rare; start them with "Limit:" (`한계:`).
- **Terms:** the established technical term (metadata, filter, index) over a metaphor. AWS service, product and feature names stay in English in every language; Region and place names are said in the deck's language (도쿄 리전, 서울 리전). No code identifiers or option codes in titles, takeaways or frame lines, and no stand-in labels (조각 1, 값 A) in drawings.
- **Korean:** one register across titles, takeaways and frame lines. The story lint warns on a mix.
- **Numbers:** two significant digits unless the difference needs more, units on every number, and a source line for every slide that shows one.
