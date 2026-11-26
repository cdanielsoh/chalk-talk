# The story

A deck is an argument the audience follows without the presenter's notes. Settle it in the deck spec's text before drawing anything: changing a title or cutting a slide in text takes minutes, after drawing it means redrawing.

## The brief

Answer these before writing the first slide. Put them in `export const brief`.

- **Audience:** who they are and what they already know. It decides the vocabulary and how much mechanism to show.
- **The ask:** what they should decide, approve or understand at the end. Every slide either builds up to it or gets cut.
- **Length:** the slide budget. A 30-minute slot is about 20–25 slides with scenes counted frame by frame.
- **Language and register.** In Korean, pick one register (polite `-니다` or plain `-다`) for titles, takeaways and frame lines.
- **Material:** where every number and claim comes from. Each one gets a `source`.

## Arcs

Pick the arc from the ask.

**Evaluation and decision** (which option should we use?):
1. Today: how it works now, and the problem in one picture.
2. The test bed: what was measured, on what data, and its limits.
3. The options, side by side on one slide.
4. How answers are scored, shown on one concrete example.
5. The overview result: one chart that names the deciding factor.
6. One chapter per option, each a scene (how it works) and then a results slide. Order the chapters to build up to the winner.
7. What breaks the winner (a new failure mode), and the fix with its result.
8. Trade-offs: quality, speed, cost.
9. The architecture to build.
10. The decision, in one slide.

**System explainer** (how does this work?): the job it does, the parts on one stage, one request traced through them in a scene, what happens when something fails, what it costs and how it's operated.

**Proposal** (approve this plan): the need, what we'll build (one architecture picture), how it works (one scene), what it takes (time, people, cost), the risks with mitigations, the ask.

## Devices

- **One running example.** Trace the same concrete question or request through every option's scene. The audience compares mechanisms, not examples.
- **Same input, two outputs.** A contrast slide where two designs answer the same question differently explains a failure faster than a chart.
- **A fixed results frame.** Every results slide uses the same chart slot, legend and colours, so the eye goes straight to what changed.
- **Build up to the winner.** Present the weaker options first. The winner's chapter then answers the questions the earlier ones raised.
- **Name the deciding factor** in the overview result's title, and come back to it in each option's results.

## Slide rules

- **Titles** say the slide's point or name its subject plainly ("Current state: append-only knowledge base"). Use the established technical term over a metaphor of your own.
- **One takeaway per content slide**, one line, one claim. If it needs a second clause, the second clause is probably another slide or nothing.
- **A limit line** (`limit`) only when the limit changes how to read the result. Most slides have none.
- **Frame lines** say what changes in that frame, in the order the audience sees it.
- **No speaker notes.** If the presenter would have to say it, put it on the slide or cut it.
- **Sources** on every slide with a number: the run, the dataset, the date.

## Cutting

- Cut side investigations that don't change the decision: alternative test sets, per-category breakdowns, tools tried and dropped. Mention them in a sentence or leave them out.
- Leave out the appendix unless the user asks for one.
- Merge two slides that make the same point.
- When over budget, cut whole slides rather than shrinking text.

## The read-through test

Give a subagent only the `outline` output (titles, steps, frame lines, takeaways, limits) and ask: what does this deck recommend, and what are the two strongest pieces of evidence? If its answer doesn't match the brief's `ask`, fix the story: usually a missing overview, an option chapter without a result, or takeaways that describe instead of claim.
