# PowerPoint templates

`options.template` in a deck spec takes a path, relative to the spec, or the name of a template in one of two folders:

1. `~/.config/chalk-talk/templates/`: your own templates, outside any repo. Put company and customer templates here: their masters, logos and embedded fonts are usually not yours to publish.
2. This folder: templates that can ship with the plugin, under licences that allow it.

A name is the file name without `.pptx` or `.potx`, and your folder wins when both have the same name:

```js
export const options = { template: "acme-2026", layouts: { content: "Title Only", section: "Section Header" } };
```

`node bin/slides.mjs templates` lists what both folders hold, and `node bin/slides.mjs layouts <file> --preview` shows a template's layouts, so you can pick `options.layouts`. Without `options.template`, a deck uses python-pptx's blank deck, widened to 16:9.

Only add a template here if you made it or its licence allows redistribution: no company masters, logos or fonts such as Amazon Ember.
