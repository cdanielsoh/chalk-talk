# The story

A deck is an argument the audience follows without the presenter's notes. Settle it in the deck spec's text before drawing anything: changing a title or cutting a slide in text takes minutes, after drawing it means redrawing.

## The brief

Answer these before writing the first slide. Put them in `export const brief`.

- **Audience:** who they are and what they already know. It decides the vocabulary and how much mechanism to show.
- **The ask:** what they should decide, approve or understand at the end. Every slide either builds up to it or gets cut. Take it from the latest dated recommendation in the material.
- **The argument:** the claims the ask rests on, in the order the deck makes them, each a sentence the audience could repeat ("Today's keyword search misses questions asked in other words", "Hybrid search with re-ranking finds them", "Acronyms break every design that relies on the index alone", …). Usually 5–9. Every content slide names the claim it supports (`point`); the outline lists each claim's slides, so a claim argued by ten slides or by none shows at once.
- **The arc:** `evaluation`, `explainer` or `proposal` (below).
- **The options** (`options`): for an evaluation, the alternatives the deck weighs, by the names the dividers use. Each one gets its chapter; the lint checks. The `winner`'s chapter gets more scene frames than any other option's, at least four. A fix added to the winner (a query rewriter on top of hybrid search) is not an option: it gets its own chapter under "what breaks the winner", and the winner stays the option that won.
- **The glossary** (`glossary`): before drafting, map every term the material uses that the slides will need to the word the presenter would say in the room: test-set and arm codes, English jargon a Korean engineer wouldn't use, internal names. Seed it with the customer's own words from the material (their role names, and what they call their own systems and teams), and place names in the deck's language ("Tokyo" → 도쿄). The lint flags the material's word wherever it appears, drawings included.
- **Length:** the slide budget (`length`; `over` gives the reason when the user's own rules force up to 10% more), with scenes counted frame by frame, and the cover, agenda, dividers and closing counted too. Without one, a 30-minute slot is about 20–25 slides; the user's budget wins over that default. The user's story rules (a divider for every option, the cuts they made) win over the budget: a few slides over is better than an option nobody explains. Say so at the checkpoint.
- **Language and register.** In Korean, pick one register (polite `-니다` or plain `-다`) for titles, takeaways and frame lines.
- **Material:** where every number and claim comes from. Each one gets a `source`. Note each document's date: when two disagree, the newer measurement wins.

## Arcs

Pick the arc from the ask. Each arc lists its default slides; drop one only for a reason you can state.

**Evaluation and decision** (which option should we use?):
1. Cover, then the agenda.
2. Today (three or four slides), named neutrally, before any failure: who uses it and what's in it (the situation), how knowledge comes in and changes, and how it's searched now, showing the cause as well as the symptom (what today's search returns for one question, with the counts the material gives: how many results, from which sources). Then the problem, ideally one real question going wrong. Every problem a later chapter solves is planted here: if chapter 7 fixes questions full of acronyms, the opening already shows one that today's search can't match.
3. The test bed: what was measured, on what data, and its limits.
4. The options, side by side on one slide.
5. How answers are scored, shown on one concrete example (one question, two answers, the marks each gets).
6. The overview result: one chart that names the deciding factor in its title.
7. One chapter per option, built up to the winner: a scene of how it works on the running example, then its one results slide. A side test (another model, a larger corpus, a variant, a per-type split) is one line on the results slide's side panel or a limit, not a slide of its own, unless it changes the decision. When an option is the customer's own tool, show what was tuned in it and what the tuning bought, so they know what they could do themselves.
8. What breaks the winner, in three slides: how it fails (a taxonomy of the failure, each kind with a real value from the material: "upload limit 50 MB → 200 MB", not "value A → value B"; where the material has none for a kind, the test's own documented example, else the kind described in words), the chart, and the same question answered two ways, real, on a slide of its own (one design answers 50 MB, the other 200 MB). A result that flips the ranking always gets its paired example.
9. The fix: a scene of how it works, drawing the rule that decides the outcome as the material states it (the page edited later wins; an official policy outranks a team wiki; a page that moved keeps its history), its one results slide in the recommended configuration, and how far its automated step can be trusted (the extraction, classifier or judge it relies on, measured). Scores near the ceiling (148/148, 1.00, 0.99) read better as number tiles than as bars of the same height.
10. Trade-offs: one options × criteria table, the measured value in each cell and the best in each row marked. Every number in it is on a results slide before it.
11. The architecture to build, checked against the material's own architecture: every component it names is drawn or deliberately left out; both paths (answering, and ingesting or syncing) are drawn and told apart in a legend; the models appear; a status marker says what it is ("제안 설계 · 미배포"); anything the material marks untested is marked so on the slide, and a choice it leaves open (a store, a trigger) is shown as open.
12. The decision, in one slide: three to five short decisions as a list, each with its evidence in one line under it ("정답률 +0.12, 두 채점 모델 모두 동의"), each one a choice an earlier slide showed, in the same configuration, ending with the first next step. A separate plan or next-steps slide only when the brief asks for one. At most three table slides in the deck: more reads like a document.

Operational findings (sync timing, scale, cost at volume) get one slide at most, or a line on the architecture, unless the ask is about them. The agenda lists at most five parts, each named by the question it answers; option dividers inside a part are `{ sub: true }`.
13. Closing.

**System explainer** (how does this work?): cover; the job it does; the parts on one stage; one request traced through them in a scene; what happens when something fails; what it costs and how it's operated; closing.

**Proposal** (approve this plan): cover; the need; what we'll build (one architecture picture); how it works (one scene); what it takes (time, people, cost, as a table); the risks with mitigations; the ask; closing.

## Devices

- **The mechanism's documented specifics.** Before storyboarding a mechanism, list what the material says about it concretely (chunk size, the metadata file and its filter, what is left out of the context, what the final answer cites) and draw those, so the scene shows this system, not a generic one. The lint flags stand-in labels ("조각 1", "값 A", "chunk 1").
- **Real names on every card.** A document in a scene is its real file name and tier, a record its real date and value, from the values sheet. A blank card standing in for "a document" reads as generic; the build warns when three or more are blank. Anything invented for the example (an extra record, a question's wording) is covered by the source's "illustrative" note, by name if the rest is real.
- **Section titles name the chapter's question or subject** ("왜 약어 질문에서 틀리는지", "검색 결과가 갈리는 지점", "하이브리드 검색"), so the agenda reads as the argument. A question in the "-는지" form has no register, so it fits a polite deck.
- **One running example, from a real run.** Trace the same concrete question or request through every option's scene, with the run's own values: the question as asked, the documents it found, the answer it gave. The audience compares mechanisms, not examples. When the material has no run to trace, say so at the outline checkpoint and mark the scene's source as illustrative. When each chapter has a real run of a different question, use the real runs: a real run beats one shared invented example. Keep one question across chapters only when it is real in most of them. Build on the example instead of restating it: the first scene shows it plainly, each later scene adds one layer to it, and a deep dive zooms into the overview's box rather than starting over ([morph.md](morph.md), "Build on one example").
- **Same input, two outputs.** A contrast slide where two designs answer the same question differently explains a failure faster than a chart.
- **A fixed results frame.** Every results slide uses the same chart slot, legend and colours, so the eye goes straight to what changed. A series keeps one meaning across the deck (light = the cheap reader, dark = the strong one); vary the categories, not the series. A colour means one thing in every scene and chart (if orange is "a team wiki page" in the scenes, it isn't "the old test" in a chart).
- **Every track the material reports.** When results exist for two readers (a cheap and a strong model) or two judges, chart both, with the recommended one marked, so the audience sees the choice was tested. One track only where the other wasn't run.
- **Side panels that carry the reading.** A results slide's panel says why the winner won and what remains ("이긴 이유", "남은 문제"), filling its box; a half-empty panel is room for the side tests that didn't earn a slide.
- **Build up to the winner.** Present the weaker options first. The winner's chapter then answers the questions the earlier ones raised.
- **Name the deciding factor** in the overview result's title, and come back to it in each option's results.
- **The trust slide.** When the recommendation leans on an automated step (extracting decisions, classifying documents, an LLM judge), show how accurate that step is, measured, before asking anyone to rely on it.
- **The options table.** Options as columns, the criteria the decision weighs as rows (quality, speed, cost, operations, constraints such as region), measured values in the cells and the best in each row marked. It is the slide the decision is read from.

## Slide rules

- **Titles** say the slide's point or name its subject plainly ("Today's helpdesk search"). Use the established technical term over a metaphor of your own. No code identifiers (`hit_at_5`, `search_wiki`, `Q042`) or option codes (`H2`) in titles, takeaways or frame lines: say what they mean ("found in the top five", "the wiki search tool", "hybrid search"). Codes belong in chart labels and sources.
- **One takeaway per content slide**, one line, one claim. If it needs a second clause, the second clause is probably another slide or nothing.
- **A limit line** (`limit`) only when the limit changes how to read the result. Most slides have none.
- **Frame lines** say what changes in that frame, in the order the audience sees it.
- **No speaker notes.** If the presenter would have to say it, put it on the slide or cut it.
- **Sources** on every slide with a number: the run, the dataset, the date. The source line holds about 50 Hangul or 90 Latin characters: name the dataset, n and date ("헬프데스크 질문 300개, Opus 채점, 2026-11-09"), not the file or section.
- **Derived figures** say so on the slide ("계산값", "derived"), with what they come from in the source: a figure computed across tests, or a gap measured on one setup applied to another. A plain difference of two numbers the slide shows ("0.27 높습니다") needs no label.

## Consistency

Before the checkpoint, read the outline as the audience will, once for each of these:

- **One value per number.** A figure that appears on two slides has the same value, unit and basis on both.
- **The decision follows from the evidence.** Every choice on the decision slide (option, model, region, routing) is the one its results slide supports, in the same configuration. If a later chapter changes a recommendation (a smaller model is enough), update every earlier slide that stated it.
- **Credit the right system.** A number in a takeaway belongs to the system the slide is about, not a sibling variant measured in the same test.
- **The newest measurement.** An estimate is replaced by the measurement that came after it; a planning figure is labelled as one.
- **A measured headline.** A takeaway or a decision leads with a measured number, never a computed one; a computed figure can support it, labelled.
- **One configuration per piece of evidence.** Each decision cites one results slide and one series in exactly the configuration it recommends (variant, test, reader, judge, region, cost basis); each column of the options table is one configuration. Never headline a bar for a variant the deck doesn't recommend. Recommend what was measured. A variant measured as a paired difference against a measured arm is measured: chart the arm under its own name and say the variant's result beside it ("재순위 없이도 정답률 차이 없음, 비용 약 1/3"), never labelling the arm's bar as the variant. When the latest dated conclusion says two variants tie, recommend the one it prefers (usually the cheaper, deterministic one). Never recommend a component the material's own principles reject (§ "rejected alternatives", "what not to build") without answering that on the slide; in a run without the user, follow the material's recommendation. Only a variant with no measurement at all goes to the next steps.
- **The test the decision rests on leads.** When the material has a primary test and an independent re-test, the results slide shows the one the decision rests on; the other is a line in its panel ("별도 질문 150개에서도 같은 순서").
- **Two tracks in one takeaway.** Lead with the recommended configuration's value and give the other by name ("Haiku에서 +0.10, Sonnet에서 +0.15"), not a range across both.
- **Two tests on one slide.** The source names the test the chart shows; a panel line citing another test names it in the line ("별도 질문 150개에서도 같은 순서").
- **Say small differences in words.** A difference the test calls not significant is "차이 없음" or "같은 수준", not "−0.022".
- **What the material rejected.** A recommendation the material's own principles or rejected alternatives argue against (a store it calls the wrong kind, an option it ruled out) either answers that on the slide or isn't the recommendation.

The story lint checks what a program can: a metric in a takeaway that isn't in the slide's chart, repeated titles, missing points. The rest needs the fact-check subagent (SKILL.md, step 2).

## Cutting

- Cut side investigations that don't change the decision: alternative test sets, per-category breakdowns, tools tried and dropped, variants of the winner, scale tests that change nothing. Mention them in a line on the main results slide, or leave them out. A slide with no `point` is a candidate.
- Spend the slides saved on the explainers: how it works, how it fails, why it can be trusted.
- Leave out the appendix unless the user asks for one.
- Merge two slides that make the same point.
- When over budget, cut whole slides rather than shrinking text, and cut inside chapters before cutting a chapter: a scene to two frames, a side test to a panel line, two results slides to one. Every option on the options slide keeps its chapter (its divider, a scene of how it works, its results slide); an option the audience saw listed and then never explained reads as hidden.

## The read-through test

Give a subagent only the `outline --blind` output (titles, steps, frame lines, tables, takeaways, limits, without the brief and the argument) and ask: what does this deck recommend, and what are the two strongest pieces of evidence? If its answer doesn't match the brief's `ask`, fix the story: usually a missing overview, an option chapter without a result, or takeaways that describe instead of claim.
