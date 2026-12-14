# Morph moves

## How Morph decides

- Morph runs on a slide whose transition is Morph, between it and **the slide just before it**. Nothing carries across a slide in between: two results slides with the same chart, separated by a scene, don't animate.
- It matches objects by name. Names starting with `!!` are matched exactly; `slides.mjs` names every picture, chart and text box that way.
- A matched object animates from its old position, size and rotation to the new ones. If its image or text changed, it crossfades while it moves. An unmatched object fades in or out.
- Movement is a straight line, and the slide's z-order applies during the move.
- Morph plays in PowerPoint. LibreOffice and Keynote show the fade fallback.

So a scene is a set of named pieces on a stage, and every frame says where each piece is and what it looks like.

## What the eye follows

A scene works when the audience can watch the step happen, with no reading needed. The eye follows motion, so the story has to be carried by what moves.

1. **Follow one object.** Pick the thing the scene is about (the request, the document, the probe, the history being built) and let it travel through the process. The other pieces are the stage it passes.
2. **Show state changes as shapes, not words:** filling up, rising out of a source, splitting, getting stamped, dropping into a bin. A box whose paragraph is rewritten is not a state change the audience can see.
3. **Give space a meaning.** The process reads left to right, in the order the steps happen. A boundary the story depends on (what the system sees and what only the evaluator sees; inside the account and outside) is a visible line, with each side keeping its own pieces.
4. **At most one new short label per frame.** The explanation goes in the frame line under the step bar. Names (models, services) are small badges on the pieces, not headlines. In an architecture build-up, the components a frame adds carry their own names; the rule is about explanatory notes, so add one note per frame at most.
5. **Bring compared things together.** When the point is a comparison (the evidence and the reply, before and after), carry one next to the other. Plan the layout so that path is clear; don't drop the carry because its path crosses a box.

Two scenes that fail these, both from a real deck:

- **The table that rewrites itself.** Columns for "writes", "checks" and "pass rules" stay in place while their text changes every frame. Each transition is a crossfade of three paragraphs: a slide swap with extra steps. The thing being built hardly changes, and the scene's point turns up only in the last frame, as text. Instead: let the artifact (the history) be the stage and change visibly at each step, and let one probe travel through the checks.
- **The scattered workflow.** The input sits top left, the reference material top right, the reply in the middle and the verdict bottom left. The deciding evidence stays pinned in a corner far from the reply it disproves. Instead: lay the steps out left to right, draw the boundary between what the system sees and what the evaluator holds, and carry the evidence next to the reply.

`slides.mjs` warns when most matched pieces change in place and little moves ("reads like a slide swap"). The layout problems it can't see; check them in the storyboard.

## Build on one example

People understand a system fastest when one concrete case goes through it and every step adds one thing to what they have already seen. Plan the scenes around that case, not around the components: the audience then learns the system by watching one thing happen to it, and each new scene is a step further, not a fresh start.

1. **Choose the example once.** At the storyline, pick one request, question or document, from a real run where the material has one, and write its values sheet: what comes in, what it touches, what comes out. Every scene draws from that sheet. Switch to another example only when a chapter has a real run of its own, and say so in that scene's first frame line ([narrative.md](narrative.md), "One running example").
2. **Show the example before the machinery.** The first frame puts the input, and the outcome the audience should expect, on the stage. Every piece that comes after answers "what happens to this?".
3. **One mechanism per frame, on the same example.** Frame 1 is the simplest path that works, or today's path. Each later frame adds one mechanism to the same stage, and the example visibly changes because of it: a chip moves into the box that handles it, a bar fills, a stamp lands. The frame line names the mechanism; the drawing shows what it did to the example.
4. **Keep what has been learned on the stage.** A piece introduced in frame 2 holds in frame 3, dimmed if it's no longer the focus, instead of vanishing. The last frame is the whole picture, built in front of the audience. A piece leaves only when the story says it's gone.
5. **Zoom in instead of starting over.** A deep dive into one component starts from the overview's last frame: the component's box grows into the stage, and the deep dive's frames build inside it, on the same example. Draw the overview and the deep dive in one spec and show them as two scenes with `range`, so the box keeps its name and Morph resizes it across the boundary. Zoom back out in a last frame when the next scene continues the overview.
6. **One look per thing, deck-wide.** The example keeps its shape and colour in every scene and chart (the blue chip is always the prompt), and a recurring component keeps its place on the stage, so a later scene is recognisable at a glance.
7. **Hand over between scenes.** A scene's last frame and the next scene's first show the example in the same state. After a section divider, which fades, the next scene's first frame line says where the example was left.
8. **Before and after on the same example.** To show a fix, run the same example through the old path and then the new one, with the same pieces: only what the fix changes moves or changes its look.
9. **Results on the same example.** The results slide after a scene marks the example's own value (its bar, its row), and its numbers are the ones the scene showed, so the chart connects to what the audience just watched.

The worked example does this: [examples/chat-turn.mjs](../examples/chat-turn.mjs) traces one chat turn across the services in frames 1–4, then zooms into the runtime and times the same turn in frames 5–7, ending on the numbers the latency chart after it shows.

```js
// chat-turn.mjs: one spec, two scenes. The runtime part keeps its name, so Morph grows it from frame 4 to 5.
export const options = { frames: 7 };
export default function (d, kit) {
  return kit.frame >= 4 ? inside(d, kit) : overview(d, kit);
}

// deck.mjs: each range gets its own title, steps and frame lines.
deck.scene("chat-turn.mjs", { title: "One chat turn on AgentCore", steps, frames, range: [1, 4] });
deck.scene("chat-turn.mjs", { title: "Inside the runtime, the same turn timed", steps, frames, range: [5, 7] });
```

## The moves

Pick the move from what the audience should understand, not from what looks lively. Every move in a scene should mean something.

| To show | Move | In the scene spec |
| --- | --- | --- |
| What stays the same: the system, the workbench, the frame of reference | **Hold**: same part, drawn the same, same place | Draw the part identically in every frame. The step bar and takeaway hold by themselves. |
| Where something comes from | **Emerge from source**: the piece waits hidden under its source, then flies out | In the earlier frame, draw the piece at the source's position before the source (so it's under it), with `d.part(name, { hidden: true })`. In the next frame, draw it where it lands. |
| An operation: filtering, sorting, indexing, grouping | **Rearrange**: the same pieces move to a new layout | Same parts, new coordinates: a pile becomes a grid, a grid becomes a row. |
| A state change: opened, checked, dimmed, updated | **Change state**: same name, new look | Keep the part name and draw the new look (an opened card, a dimmed copy, new text). Morph crossfades it, and resizes it if the size changed. |
| The evidence behind an answer | **Carry**: the deciding piece travels to where it's used | Same part, from where it was found to the answer card. |
| Elimination | **Leave**: pieces that drop out | Don't draw them in the next frame. Dim them one frame earlier if the audience should see which ones lose. |
| A new actor | **Enter** | Draw it from the frame where the story needs it. Prefer entering next to what it connects to. |
| Where the audience is in a process | **Progress**: the step bar | `steps` on the scene; the frame's step is highlighted. Keep one step per frame. |
| Results that build up | **Chart build-up** | Adjacent slides with the same chart name: the categories or series grow from slide to slide. Only adjacent slides animate. |
| Detail inside one component | **Zoom** | The component's part grows into the stage in the next frame, and the detail is drawn inside it. Show the overview and the detail as two scenes of one spec with `range`. |

A good scene uses three or four kinds of move and runs 2–6 frames. Start from a frame that already shows the stage, so the first change is the story's first step.

## Making it work

- **Held pieces must be pixel-identical.** Draw them with the same calls and text in every frame. Element ids count within the part, so other parts don't disturb a held one. If the Morph summary says a piece "crossfades" when it should hold, something in it differs between frames.
- **One part per moving piece.** Morph moves pictures, and each part is one picture. Anything that moves on its own needs its own part; anything that only ever moves together can share one.
- **Z-order is drawing order.** Later parts sit on top, in every frame. To hide a piece under its source, draw it first.
- **Mind the flight path.** Morph flies a piece in a straight line, over whatever lies between. `slides.mjs` compares the pixels along the way with the pieces that stay on the slide (leaving out thin lines such as group borders, and pieces drawn above the flying one, which it passes behind) and warns when a flight runs over them; look at the `--motion` picture and move the start, the end or the route (for example, land the piece above an icon row, not across it). Several pieces crossing at once (a gather, a shuffle) get one note, since that's usually deliberate.
- **A cover that crossfades shows what's under it.** A piece waiting under another (hidden) shows through halfway when the cover changes its look on the same transition. Keep the cover identical, and give its changing text a part of its own on top (the example's agent box holds while its state line crossfades).
- **Keep the stacking order.** Morph takes the new slide's order at once, so two overlapping pieces that swap order make one jump over the other. Draw them in the same order in every frame.
- **Arrows belong to a part.** An arrow drawn after `d.part("tools")` comes and goes with the tools. Put a connector in the part that appears last of the two it joins.
- **Names are scoped by drawing.** Pictures are named `!!<spec>_<part>`, so two scenes can both have a `bench` without matching each other. To carry a piece across two scenes, draw both in one spec and give each scene its frames with `range`: the pieces keep their names, so Morph matches them across the boundary.
- **Section dividers fade.** Use them between chapters so the motion stops. Any slide whose Morph would carry nothing over (no picture, chart or table on both slides) gets a fade too, unless its `transition` is set to `"morph"` explicitly.
- **Two results slides can morph** when they draw the same spec with different `params`: the frame keeps its picture names and holds, and a chart with the same name animates to its new values.

## Checking

1. Before drawing: the storyboard comment at the top of the scene spec, one line per frame and piece, and where the running example enters the scene and where it leaves it.
2. After `draw.mjs`: every frame's PNG, and no layout warnings outside hidden parts.
3. After `slides.mjs --motion`: the Morph summary matches the storyboard line by line, and each `motion/` picture shows clear paths.
4. In PowerPoint: play the scene once at full speed.
