#!/usr/bin/env python3
"""Write a .pptx from the deck plan that bin/slides.mjs makes, or list a template's layouts.

  build.py <plan.json>                    -> plan["out"]
  build.py layouts <template>             layout names and their placeholders
  build.py diff <generated> <edited>      what was changed by hand, as Markdown

Plan: {"out", "template" (null: python-pptx's blank deck, widened to 16:9), "eaFont", "layouts": {role: name},
"style": {...}, "slides": [slide, ...]}. A slide: {"kind": "content" | "section", "title",
"transition": "morph" | "fade" | null, "steps": {"items", "active", "desc"} | null,
"pictures": [{"name", "png", "x", "y", "w", "h"}], "charts": [chart, ...], "takeaway", "limit", "source"}.
A chart: {"name", "x", "y", "w", "h", "type": "column" | "bar", "categories", "series": [{"name", "values",
"color"}], "format" ("0.00"), "max", "min" (0), "font" (12), "labels" (true)}. A None value is a missing bar.

Coordinates are pixels on a 1920x1080 canvas, scaled to the template's slide width. Pictures keep their
"!!" names, so PowerPoint's Morph matches them from slide to slide. No speaker notes are written.
"""
import json
import sys

from lxml import etree
from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LABEL_POSITION
from pptx.enum.shapes import PP_PLACEHOLDER
from pptx.enum.text import PP_ALIGN
from pptx.opc.constants import RELATIONSHIP_TYPE as RT
from pptx.util import Emu, Pt

P = "http://schemas.openxmlformats.org/presentationml/2006/main"
A = "http://schemas.openxmlformats.org/drawingml/2006/main"
NS = {"p": P, "a": A}

TRANSITIONS = {
    # Morph with a fade fallback for viewers that don't know p159 (LibreOffice, older PowerPoint).
    "morph": """<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:p159="http://schemas.microsoft.com/office/powerpoint/2015/09/main">
  <mc:Choice Requires="p159"><p:transition xmlns:p="%(P)s" xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" spd="slow" p14:dur="%(dur)d"><p159:morph option="byObject"/></p:transition></mc:Choice>
  <mc:Fallback><p:transition xmlns:p="%(P)s" spd="slow"><p:fade/></p:transition></mc:Fallback>
</mc:AlternateContent>""",
    "fade": """<p:transition xmlns:p="%(P)s" spd="med"><p:fade/></p:transition>""",
}

# Where the text that isn't in the layout goes, in canvas pixels, and how it looks. A plan's "style"
# overrides any of it. The defaults suit a 16:9 template with a title band at the top and a footer
# strip under y = 1040.
STYLE = {
    "steps": {"x": 89, "y": 158, "w": 1714, "h": 46, "size": 14, "color": "ADB5BD", "active": "00B0F0", "sep": "  ›  "},
    "desc": {"x": 89, "y": 209, "w": 1714, "h": 46, "size": 13, "color": "6B7280"},
    "takeaway": {"x": 99, "y": 870, "w": 1719, "h": 58, "h2": 102, "size": 18, "color": "00B0F0", "limit": "E03131"},
    "source": {"x": 1009, "y": 991, "w": 828, "h": 30, "size": 11, "color": "6B7280"},
    "morphDuration": 1500,
    # Native charts: no legend or gridlines (the drawing around the chart carries the legend), value
    # labels on the bars, a light category axis.
    "chart": {"ink": "1E1E1E", "axis": "CED4DA", "gap": 55, "overlap": -10, "palette": ["74C0FC", "1971C2", "2F9E44", "F08C00", "9C36B5"]},
}
LAYOUTS = {"content": "Title Only", "section": "Section Header"}
TITLES = (PP_PLACEHOLDER.TITLE, PP_PLACEHOLDER.CENTER_TITLE)


def rgb(h):
    return RGBColor.from_string(h.lstrip("#").upper())


def merged(base, over):
    out = {k: (dict(v) if isinstance(v, dict) else v) for k, v in base.items()}
    for k, v in (over or {}).items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k].update(v)
        else:
            out[k] = v
    return out


def set_east_asian_font(prs, typeface):
    """Templates often leave the theme's East Asian font empty, so Hangul has nothing to render with."""
    for master in prs.slide_masters:
        theme = master.part.part_related_by(RT.THEME)
        root = etree.fromstring(theme.blob)
        for fonts in root.iter(f"{{{A}}}majorFont", f"{{{A}}}minorFont"):
            ea = fonts.find("a:ea", NS)
            if ea is None:
                ea = etree.SubElement(fonts, f"{{{A}}}ea")
                latin = fonts.find("a:latin", NS)
                if latin is not None:
                    latin.addnext(ea)
            ea.set("typeface", typeface)
            hang = fonts.find("a:font[@script='Hang']", NS)
            if hang is None:
                hang = etree.SubElement(fonts, f"{{{A}}}font", script="Hang")
                ext = fonts.find("a:extLst", NS)
                if ext is not None:
                    ext.addprevious(hang)  # schema order: latin, ea, cs, font*, extLst
            hang.set("typeface", typeface)
        theme._blob = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)


def widen(prs):
    """python-pptx's blank deck is 4:3. Make it 16:9 and stretch the master's and layouts' shapes
    horizontally to match, so titles and placeholders span the wider slide."""
    k = 12192000 / prs.slide_width
    prs.slide_width, prs.slide_height = Emu(12192000), Emu(6858000)
    master = prs.slide_masters[0]
    for part in [master] + list(master.slide_layouts):
        for xfrm in part._element.iter(f"{{{A}}}xfrm"):
            off, ext = xfrm.find("a:off", NS), xfrm.find("a:ext", NS)
            if off is not None:
                off.set("x", str(round(int(off.get("x")) * k)))
            if ext is not None:
                ext.set("cx", str(round(int(ext.get("cx")) * k)))
    # Content titles: a left-aligned 36 pt band at the top (y 40-140 px), clear of the step bar at 158.
    px = 12192000 / 1920
    for ph in master.placeholders:
        if ph.placeholder_format.type == PP_PLACEHOLDER.TITLE:
            ph.left, ph.top, ph.width, ph.height = Emu(round(89 * px)), Emu(round(40 * px)), Emu(round(1742 * px)), Emu(round(100 * px))
    style = master._element.find("p:txStyles/p:titleStyle/a:lvl1pPr", NS)
    if style is not None:
        style.set("algn", "l")
        rpr = style.find("a:defRPr", NS)
        if rpr is not None:
            rpr.set("sz", "3600")
    for layout in master.slide_layouts:
        if layout.name in ("Title Slide", "Section Header"):
            continue
        for ph in layout.placeholders:
            if ph.placeholder_format.type == PP_PLACEHOLDER.TITLE:
                xfrm = ph._element.spPr.find("a:xfrm", NS)
                if xfrm is not None:
                    ph._element.spPr.remove(xfrm)  # inherit the master's title band


class Builder:
    def __init__(self, plan):
        self.plan = plan
        self.style = merged(STYLE, plan.get("style"))
        template = plan.get("template")
        self.prs = Presentation(template) if template else Presentation()
        if not template:
            widen(self.prs)
        # Drop the template's own slides; masters, layouts, theme and embedded fonts stay.
        ids = self.prs.slides._sldIdLst
        for sld in list(ids):
            self.prs.part.drop_rel(sld.rId)
            ids.remove(sld)
        self.px = self.prs.slide_width / 1920
        self.layouts = {l.name: l for l in self.prs.slide_masters[0].slide_layouts}
        self.roles = {**LAYOUTS, **(plan.get("layouts") or {})}
        if plan.get("eaFont"):
            set_east_asian_font(self.prs, plan["eaFont"])

    def emu(self, v):
        return Emu(round(v * self.px))

    def layout(self, role):
        name = self.roles.get(role)
        if name not in self.layouts:
            raise SystemExit(f'error: layout "{name}" (for {role} slides) is not in the template. '
                             f"Layouts: {', '.join(self.layouts)}")
        return self.layouts[name]

    def textbox(self, slide, box, paras, name, align=None):
        tb = slide.shapes.add_textbox(self.emu(box["x"]), self.emu(box["y"]), self.emu(box["w"]), self.emu(box["h"]))
        tb.name = name
        tf = tb.text_frame
        tf.word_wrap = True
        for i, runs in enumerate(paras):
            p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
            if align:
                p.alignment = align
            for text, o in runs:
                r = p.add_run()
                r.text = text
                r.font.size = Pt(o["size"])
                r.font.color.rgb = rgb(o["color"])
                if o.get("bold"):
                    r.font.bold = True
        return tb

    def transition(self, slide, kind):
        if not kind:
            return
        if kind not in TRANSITIONS:
            raise SystemExit(f'error: unknown transition "{kind}" (morph, fade or null)')
        el = etree.fromstring(TRANSITIONS[kind] % {"P": P, "dur": self.style["morphDuration"]})
        # Schema order: cSld, clrMapOvr, transition, timing.
        sld = slide._element
        anchor = sld.find("p:clrMapOvr", NS)
        (anchor if anchor is not None else sld.find("p:cSld", NS)).addnext(el)

    def steps(self, slide, steps):
        st = self.style["steps"]
        runs = []
        for i, item in enumerate(steps["items"]):
            if i:
                runs.append((st["sep"], {"size": st["size"], "color": st["color"]}))
            runs.append((item, {"size": st["size"], "color": st["active"] if i == steps["active"] else st["color"]}))
        self.textbox(slide, st, [runs], "!!steps")
        if steps.get("desc"):
            de = self.style["desc"]
            self.textbox(slide, de, [[(steps["desc"], {"size": de["size"], "color": de["color"]})]], "!!steps_desc")

    def chart(self, slide, c):
        st = self.style["chart"]
        fmt = c.get("format", "0.00")
        font = c.get("font", 12)
        data = CategoryChartData()
        data.categories = c["categories"]
        for ser in c["series"]:
            if len(ser["values"]) != len(c["categories"]):
                raise SystemExit(f'error: chart {c["name"]}: series "{ser["name"]}" has {len(ser["values"])} values for {len(c["categories"])} categories')
            data.add_series(ser["name"], ser["values"], number_format=fmt)
        kind = XL_CHART_TYPE.BAR_CLUSTERED if c.get("type") == "bar" else XL_CHART_TYPE.COLUMN_CLUSTERED
        frame = slide.shapes.add_chart(kind, self.emu(c["x"]), self.emu(c["y"]), self.emu(c["w"]), self.emu(c["h"]), data)
        frame.name = c["name"]
        ch = frame.chart
        ch.has_legend = False
        ch.has_title = False
        ch.font.size = Pt(font)
        ch.font.color.rgb = rgb(st["ink"])
        plot = ch.plots[0]
        plot.gap_width = st["gap"]
        plot.overlap = st["overlap"] if len(c["series"]) > 1 else 0
        if c.get("labels", True):
            plot.has_data_labels = True
            labels = plot.data_labels
            labels.number_format, labels.number_format_is_linked = fmt, False
            labels.position = XL_LABEL_POSITION.OUTSIDE_END
            labels.font.size = Pt(font - 1)
        for i, (series, spec) in enumerate(zip(plot.series, c["series"])):
            series.format.fill.solid()
            series.format.fill.fore_color.rgb = rgb(spec.get("color") or st["palette"][i % len(st["palette"])])
            series.invert_if_negative = False
        values = ch.value_axis
        if c.get("max") is not None:
            values.maximum_scale = c["max"]
        values.minimum_scale = c.get("min", 0)
        values.has_major_gridlines = False
        values.visible = False
        cats = ch.category_axis
        cats.format.line.color.rgb = rgb(st["axis"])
        cats.tick_labels.font.size = Pt(font)
        cats.has_major_gridlines = False
        if c.get("type") == "bar":
            cats.reverse_order = True  # first category on top
        # python-pptx writes negative axis ids; the schema wants unsigned ints.
        for el in ch._chartSpace.xpath(".//c:axId | .//c:crossAx"):
            el.set("val", str(abs(int(el.get("val")))))
        return frame

    def takeaway(self, slide, text, limit):
        tk = self.style["takeaway"]
        paras = [[(text, {"size": tk["size"], "color": tk["color"], "bold": True})]]
        if limit:
            paras.append([(limit, {"size": tk["size"], "color": tk["limit"], "bold": True})])
        box = {**tk, "h": tk["h2"] if limit else tk["h"]}
        self.textbox(slide, box, paras, "!!takeaway")

    def add(self, s):
        slide = self.prs.slides.add_slide(self.layout(s["kind"]))
        if slide.shapes.title is not None and s.get("title"):
            slide.shapes.title.text = s["title"]
        if s.get("steps"):
            self.steps(slide, s["steps"])
        for pic in s.get("pictures", []):
            shape = slide.shapes.add_picture(pic["png"], self.emu(pic["x"]), self.emu(pic["y"]), self.emu(pic["w"]), self.emu(pic["h"]))
            shape.name = pic["name"]
        for c in s.get("charts", []):
            self.chart(slide, c)
        if s.get("takeaway"):
            self.takeaway(slide, s["takeaway"], s.get("limit"))
        if s.get("source"):
            so = self.style["source"]
            self.textbox(slide, so, [[(s["source"], {"size": so["size"], "color": so["color"]})]], "Source", PP_ALIGN.RIGHT)
        # Empty placeholders show "Click to add text" in the editor; remove them.
        for ph in list(slide.placeholders):
            if not ph.has_text_frame or not ph.text_frame.text.strip():
                ph._element.getparent().remove(ph._element)
        self.transition(slide, s.get("transition"))

    def build(self):
        for i, s in enumerate(self.plan["slides"], 1):
            seen = [p["name"] for p in s.get("pictures", []) + s.get("charts", [])]
            dup = {n for n in seen if seen.count(n) > 1}
            if dup:
                raise SystemExit(f"error: slide {i}: two objects named {', '.join(sorted(dup))}; Morph can't match them")
            self.add(s)
        self.prs.save(self.plan["out"])
        return len(self.plan["slides"])


def list_layouts(template):
    prs = Presentation(template)
    for mi, master in enumerate(prs.slide_masters):
        print(f"master {mi}" + (" (used for new slides)" if mi == 0 else ""))
        for layout in master.slide_layouts:
            phs = ", ".join(f"{ph.placeholder_format.type}".split(" ")[0].lower() for ph in layout.placeholders)
            print(f"  {layout.name}" + (f"  [{phs}]" if phs else ""))


def read_deck(path):
    """Per slide: title, takeaway and limit (the !!takeaway box's two paragraphs), frame line, the
    names of its "!!" objects, and whether it has speaker notes."""
    out = []
    for slide in Presentation(path).slides:
        info = {"title": "", "takeaway": "", "limit": "", "desc": "", "names": set(), "notes": False}
        for sh in slide.shapes:
            if sh.is_placeholder and sh.placeholder_format.type in TITLES and sh.has_text_frame:
                info["title"] = " ".join(sh.text_frame.text.split())
            if sh.name.startswith("!!"):
                info["names"].add(sh.name)
            if sh.name == "!!takeaway" and sh.has_text_frame:
                paras = [" ".join(p.text.split()) for p in sh.text_frame.paragraphs if p.text.strip()]
                info["takeaway"] = paras[0] if paras else ""
                info["limit"] = paras[1] if len(paras) > 1 else ""
            if sh.name == "!!steps_desc" and sh.has_text_frame:
                info["desc"] = " ".join(sh.text_frame.text.split())
        if slide.has_notes_slide and slide.notes_slide.notes_text_frame.text.strip():
            info["notes"] = True
        out.append(info)
    return out


def match(gen, edt):
    """Pair edited slides with generated ones: shared object names first, then title and text."""
    from difflib import SequenceMatcher

    def score(g, e):
        names = len(g["names"] & e["names"] - {"!!takeaway", "!!steps", "!!steps_desc"}) / max(1, len(g["names"] | e["names"]))
        text = SequenceMatcher(None, g["title"] + " " + g["desc"], e["title"] + " " + e["desc"]).ratio()
        return 0.6 * names + 0.4 * text
    pairs = sorted(((score(g, e), gi, ei) for gi, g in enumerate(gen) for ei, e in enumerate(edt)), reverse=True)
    used_g, used_e, m = set(), set(), {}
    for sc, gi, ei in pairs:
        if sc < 0.35 or gi in used_g or ei in used_e:
            continue
        used_g.add(gi)
        used_e.add(ei)
        m[ei] = gi
    # A slide with little to match on (a retitled section divider) still pairs up when both its
    # neighbours did: edited e-1, e+1 matched to generated g-1, g+1.
    for ei in range(len(edt)):
        if ei in m or ei - 1 not in m or ei + 1 not in m:
            continue
        g = m[ei - 1] + 1
        if m[ei + 1] == g + 1 and g not in m.values():
            m[ei] = g
    return m


def diff(gen_path, edt_path):
    gen, edt = read_deck(gen_path), read_deck(edt_path)
    m = match(gen, edt)
    print(f"# Hand edits: {len(gen)} generated slides -> {len(edt)} presented\n")
    cut = [i for i in range(len(gen)) if i not in m.values()]
    if cut:
        print("## Cut")
        for i in cut:
            print(f"- {i + 1}. {gen[i]['title'] or '(no title)'}")
        print()
    added = [i for i in range(len(edt)) if i not in m]
    if added:
        print("## Added")
        for i in added:
            print(f"- {i + 1}. {edt[i]['title'] or '(no title)'}")
        print()
    # Moved: matched slides outside the longest run that kept its order.
    order = [m[i] for i in sorted(m)]
    best = []
    for k, g in enumerate(order):
        run = max((b for b in best if b[-1] < g), key=len, default=[])
        best.append(run + [g])
    keep = set(max(best, key=len, default=[]))
    moved = [g for g in order if g not in keep]
    if moved:
        print("## Moved")
        for g in moved:
            e = next(ei for ei, gi in m.items() if gi == g)
            print(f"- {gen[g]['title']}: {g + 1} -> {e + 1}")
        print()
    rows = {"Titles": [], "Takeaways": [], "Limit lines": [], "Frame lines": []}
    for ei, gi in sorted(m.items()):
        g, e = gen[gi], edt[ei]
        for key, field in (("Titles", "title"), ("Takeaways", "takeaway"), ("Limit lines", "limit"), ("Frame lines", "desc")):
            if g[field] != e[field] and (g[field] or e[field]):
                rows[key].append(f"- {ei + 1}: {g[field] or '(none)'}\n  -> {e[field] or '(removed)'}")
    for key, items in rows.items():
        if items:
            print(f"## {key} ({len(items)} changed)")
            print("\n".join(items))
            print()
    print("## Counts")
    for label, f in (("speaker notes", "notes"), ("limit lines", "limit"), ("takeaways", "takeaway")):
        print(f"- {label}: {sum(1 for s in gen if s[f])} -> {sum(1 for s in edt if s[f])}")


def main(argv):
    if len(argv) == 3 and argv[1] == "layouts":
        list_layouts(argv[2])
        return
    if len(argv) == 4 and argv[1] == "diff":
        diff(argv[2], argv[3])
        return
    if len(argv) != 2:
        raise SystemExit(__doc__)
    with open(argv[1], encoding="utf-8") as f:
        plan = json.load(f)
    n = Builder(plan).build()
    print(f"{plan['out']} ({n} slides)")


if __name__ == "__main__":
    main(sys.argv)
