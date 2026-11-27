#!/usr/bin/env python3
"""Write a .pptx from the deck plan that bin/slides.mjs makes, or list a template's layouts.

  build.py <plan.json>                    -> plan["out"]
  build.py layouts <template>             layout names and their placeholders
  build.py boxes <template|-> <layouts>   title and text boxes per slide role, as JSON, for the story lint
  build.py diff <generated> <edited>      what was changed by hand, as Markdown
  build.py contact <out.jpg> <img>...     a contact sheet of slide images
  build.py preview <template> <out.pptx>  one slide per layout, placeholders labelled

Plan: {"out", "template" (null: python-pptx's blank deck, widened to 16:9), "eaFont", "layouts": {role: name},
"style": {...}, "slideNumbers" (true), "slides": [slide, ...]}. A slide: {"kind": "content" | "section" |
"cover" | "agenda" | "closing", "title", "subtitle", "fill": {placeholder idx: text}, "items" (agenda),
"transition": "morph" | "fade" | null, "steps": {"items", "active", "desc"} | null,
"pictures": [{"name", "png", "x", "y", "w", "h"}], "charts": [chart, ...], "tables": [table, ...], "takeaway",
"limit", "source"}. A table: {"name", "x", "y", "w", "h", "header", "rows", "widths", "font", "mark": [[row, col]],
"align"}.
A chart: {"name", "x", "y", "w", "h", "type": "column" | "bar", "categories", "series": [{"name", "values",
"color"}], "format" ("0.00"), "max", "min" (0), "font" (12), "labels" (true)}. A None value is a missing bar.

Coordinates are pixels on a 1920x1080 canvas, scaled to the template's slide width. Pictures keep their
"!!" names, so PowerPoint's Morph matches them from slide to slide. No speaker notes are written.
"""
import copy
import json
import sys

from lxml import etree
from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LABEL_POSITION, XL_MARKER_STYLE
from pptx.enum.shapes import PP_PLACEHOLDER
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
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
    "source": {"x": 709, "y": 991, "w": 1128, "h": 30, "size": 11, "color": "6B7280"},
    "morphDuration": 1500,
    # Native charts: no legend or gridlines (the drawing around the chart carries the legend), value
    # labels on the bars, a light category axis.
    "chart": {"ink": "1E1E1E", "axis": "CED4DA", "gap": 55, "overlap": -10, "palette": ["74C0FC", "1971C2", "2F9E44", "F08C00", "9C36B5"]},
    # Native tables: no fills, a bold header over a dark rule, light rules between rows; marked cells
    # (the winner in each column) bold in the accent colour.
    "table": {"size": 16, "ink": "1E1E1E", "head": "1E1E1E", "rule": "CED4DA", "headRule": "495057", "mark": "1971C2", "markFill": "E7F5FF"},
    # The agenda when its layout has no body placeholder: numbered section titles in the content area.
    "agenda": {"x": 99, "y": 270, "w": 1700, "h": 580, "size": 24, "color": "1E1E1E", "number": "00B0F0"},
}
LAYOUTS = {"content": "Title Only", "section": "Section Header", "cover": "Title Slide"}
# Roles without a layout of their own borrow one: the agenda a content layout, the closing a divider.
FALLBACK = {"agenda": "content", "closing": "section"}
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


CHART_TYPES = {
    "column": XL_CHART_TYPE.COLUMN_CLUSTERED, "bar": XL_CHART_TYPE.BAR_CLUSTERED,
    "column-stacked": XL_CHART_TYPE.COLUMN_STACKED, "bar-stacked": XL_CHART_TYPE.BAR_STACKED,
    "column-stacked100": XL_CHART_TYPE.COLUMN_STACKED_100, "bar-stacked100": XL_CHART_TYPE.BAR_STACKED_100,
    "line": XL_CHART_TYPE.LINE_MARKERS,
}
C_NS = "http://schemas.openxmlformats.org/drawingml/2006/chart"


def dark(h):
    r, g, b = (int(h.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 150


def light(h):
    """The colour mixed 55% with white, for a range bar behind its marker."""
    r, g, b = (int(h.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4))
    return "".join(f"{round(v + (255 - v) * 0.55):02X}" for v in (r, g, b))


def drop_label(series, k):
    dlbl = series.points[k].data_label._get_or_add_dLbl()
    for child in list(dlbl):
        if child.tag != f"{{{C_NS}}}idx":
            dlbl.remove(child)
    etree.SubElement(dlbl, f"{{{C_NS}}}delete").set("val", "1")


def log_axis(axis):
    scaling = axis._element.find(f"{{{C_NS}}}scaling")
    lb = etree.Element(f"{{{C_NS}}}logBase")
    lb.set("val", "10")
    scaling.insert(0, lb)


def error_bars(series, values, low, high, colour):
    """Custom asymmetric Y error bars from low to high around each value (python-pptx has no API)."""
    def lit(vals):
        pts = "".join(f'<c:pt idx="{i}"><c:v>{v:.6g}</c:v></c:pt>' for i, v in enumerate(vals))
        return f'<c:numLit><c:formatCode>General</c:formatCode><c:ptCount val="{len(vals)}"/>{pts}</c:numLit>'
    plus = [max(h - v, 0) for v, h in zip(values, high)]
    minus = [max(v - lo, 0) for v, lo in zip(values, low)]
    eb = etree.fromstring(
        f'<c:errBars xmlns:c="{C_NS}" xmlns:a="{A}"><c:errDir val="y"/><c:errBarType val="both"/><c:errValType val="cust"/>'
        f'<c:noEndCap val="1"/><c:plus>{lit(plus)}</c:plus><c:minus>{lit(minus)}</c:minus>'
        f'<c:spPr><a:ln w="76200" cap="flat"><a:solidFill><a:srgbClr val="{colour}"/></a:solidFill></a:ln></c:spPr></c:errBars>')
    series._element.find(f"{{{C_NS}}}cat").addprevious(eb)  # schema order: … dLbls, trendline, errBars, cat, val


def tidy_chart(ch):
    """Every category label shown (viewers otherwise skip some when crowded), value labels never wrap,
    and schema-valid axis ids (python-pptx writes negative ones; abs() keeps them under 2^31, which
    LibreOffice needs)."""
    cs = ch._chartSpace
    for ax in cs.iter(f"{{{C_NS}}}catAx"):
        for el in ax.findall(f"{{{C_NS}}}tickLblSkip"):
            ax.remove(el)
        skip = etree.Element(f"{{{C_NS}}}tickLblSkip")
        skip.set("val", "1")
        nm = ax.find(f"{{{C_NS}}}noMultiLvlLbl")
        (nm.addprevious(skip) if nm is not None else ax.append(skip))
    for lbl in list(cs.iter(f"{{{C_NS}}}dLbls")) + list(cs.iter(f"{{{C_NS}}}dLbl")):
        for body in lbl.iter(f"{{{A}}}bodyPr"):
            body.set("wrap", "none")
    for el in cs.xpath(".//c:axId | .//c:crossAx"):
        el.set("val", str(abs(int(el.get("val")))))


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


def set_lines(tf, text):
    """Text with "\n" as separate paragraphs, keeping the placeholder's own formatting."""
    lines = str(text).split("\n")
    tf.text = lines[0]
    for line in lines[1:]:
        tf.add_paragraph().text = line


def placeholder_list(slide):
    return ", ".join(f"{ph.placeholder_format.idx} ({str(ph.placeholder_format.type).split(' ')[0].lower()})" for ph in slide.placeholders) or "none"


def cell_rules(cell, bottom, width=1):
    """A bottom rule on a table cell and no other borders."""
    tcPr = cell._tc.get_or_add_tcPr()
    for tag in ("lnL", "lnR", "lnT", "lnB"):
        for el in tcPr.findall(f"{{{A}}}{tag}"):
            tcPr.remove(el)
    for tag in ("lnL", "lnR", "lnT", "lnB"):
        ln = etree.Element(f"{{{A}}}{tag}", w=str(int(width * 12700)))
        if tag == "lnB":
            fill = etree.SubElement(ln, f"{{{A}}}solidFill")
            etree.SubElement(fill, f"{{{A}}}srgbClr", val=bottom)
        else:
            etree.SubElement(ln, f"{{{A}}}noFill")
        tcPr.insert(["lnL", "lnR", "lnT", "lnB"].index(tag), ln)  # schema order: lnL, lnR, lnT, lnB, ..., fill


def overlaps(a, b):
    return a["x"] < b["x"] + b["w"] and b["x"] < a["x"] + a["w"] and a["y"] < b["y"] + b["h"] and b["y"] < a["y"] + a["h"]


def ph_attr(ph, path):
    """An attribute from the placeholder's own XML, else from the master placeholder it inherits from."""
    chain = [ph._element]
    try:
        base = ph._base_placeholder  # layout placeholder -> master placeholder
        if base is not None:
            chain.append(base._element)
    except AttributeError:
        pass
    for el in chain:
        v = el.xpath(path)
        if v:
            return v[0]
    return None


def ph_font_pt(ph, master):
    """The first-level font size a placeholder gives its text: its list style, the master
    placeholder's, then the master's title or body text style."""
    sz = ph_attr(ph, "./p:txBody/a:lstStyle/a:lvl1pPr/a:defRPr/@sz")
    if sz is None:
        kind = "titleStyle" if ph.placeholder_format.type in TITLES else ("otherStyle" if ph.placeholder_format.type in (
            PP_PLACEHOLDER.SLIDE_NUMBER, PP_PLACEHOLDER.DATE, PP_PLACEHOLDER.FOOTER) else "bodyStyle")
        v = master._element.xpath(f"./p:txStyles/p:{kind}/a:lvl1pPr/a:defRPr/@sz")
        sz = v[0] if v else "1800"
    return int(sz) / 100


def ph_spacing(ph, master):
    """The first-level paragraph spacing a placeholder gives its text: space after (pt) and line
    spacing (1.0 = single), from its list style, the master placeholder's, or the master text style."""
    kind = "titleStyle" if ph.placeholder_format.type in TITLES else "bodyStyle"
    def first(path):
        v = ph_attr(ph, "./p:txBody/a:lstStyle/a:lvl1pPr/" + path)
        if v is None:
            got = master._element.xpath(f"./p:txStyles/p:{kind}/a:lvl1pPr/" + path)
            v = got[0] if got else None
        return v
    after = first("a:spcAft/a:spcPts/@val")
    line = first("a:lnSpc/a:spcPct/@val")
    return (int(after) / 100 if after is not None else 0), (int(line) / 100000 if line is not None else 1.0)


def box_px(ph, px, master):
    """A placeholder's box in canvas pixels, its text inset, font size and paragraph spacing."""
    ins = ph_attr(ph, "./p:txBody/a:bodyPr/@lIns")
    inset = (int(ins) if ins is not None else 91440) / px
    after, line = ph_spacing(ph, master)
    return {"x": round(ph.left / px), "y": round(ph.top / px), "w": round(ph.width / px), "h": round(ph.height / px),
            "inset": round(inset, 1), "pt": ph_font_pt(ph, master), "after": after, "line": line}


def role_boxes(template, roles, master_index=0):
    """Per slide role: its layout's title, subtitle and text placeholders in canvas pixels, for the
    story lint to check text widths before anything is built."""
    prs = Presentation(template) if template else Presentation()
    if not template:
        widen(prs)
    px = prs.slide_width / 1920
    master = prs.slide_masters[master_index]
    layouts = {l.name: l for l in master.slide_layouts}
    names = {**LAYOUTS, **(roles or {})}
    out = {}
    for role in ("content", "section", "cover", "agenda", "closing"):
        name = names.get(role) or names.get(FALLBACK.get(role))
        layout = layouts.get(name)
        if layout is None:
            continue
        info = {"layout": name, "placeholders": {}}
        for ph in layout.placeholders:
            t = ph.placeholder_format.type
            b = box_px(ph, px, master)
            if t in TITLES:
                info["title"] = b
            elif t == PP_PLACEHOLDER.SUBTITLE:
                info["subtitle"] = b
            elif t == PP_PLACEHOLDER.SLIDE_NUMBER:
                info["number"] = b
            if t not in (PP_PLACEHOLDER.DATE, PP_PLACEHOLDER.FOOTER, PP_PLACEHOLDER.SLIDE_NUMBER):
                info["placeholders"][str(ph.placeholder_format.idx)] = {**b, "type": str(t).split(" ")[0].lower()}
        out[role] = info
    return out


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
        # A template can have several masters with the same layout names: options.master picks one.
        self.master = self.prs.slide_masters[plan.get("master") or 0]
        self.layouts = {l.name: l for l in self.master.slide_layouts}
        self.roles = {**LAYOUTS, **(plan.get("layouts") or {})}
        if plan.get("eaFont"):
            set_east_asian_font(self.prs, plan["eaFont"])

    def emu(self, v):
        return Emu(round(v * self.px))

    def layout(self, role):
        name = self.roles.get(role) or self.roles.get(FALLBACK.get(role))
        if name not in self.layouts:
            raise SystemExit(f'error: layout "{name}" (for {role} slides) is not in the template. '
                             f"Layouts: {', '.join(self.layouts)}. Set options.layouts.{role}.")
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
        """A native chart. Types: column, bar (horizontal), column-stacked, bar-stacked, column-stacked100,
        bar-stacked100, line (with an optional low/high range per point, drawn as bars through the
        markers). No legend, title or gridlines; value labels on; per-point colours; a log value axis."""
        st = self.style["chart"]
        kind = c.get("type", "column")
        if kind not in CHART_TYPES:
            raise SystemExit(f'error: chart {c["name"]}: unknown type "{kind}" ({", ".join(CHART_TYPES)})')
        fmt = c.get("format", "0.00")
        font = c.get("font", 12)
        stacked, line, horizontal = "stacked" in kind, kind == "line", kind.startswith("bar")
        data = CategoryChartData()
        data.categories = c["categories"]
        for ser in c["series"]:
            if len(ser["values"]) != len(c["categories"]):
                raise SystemExit(f'error: chart {c["name"]}: series "{ser["name"]}" has {len(ser["values"])} values for {len(c["categories"])} categories')
            data.add_series(ser["name"], ser["values"], number_format=fmt)
        frame = slide.shapes.add_chart(CHART_TYPES[kind], self.emu(c["x"]), self.emu(c["y"]), self.emu(c["w"]), self.emu(c["h"]), data)
        frame.name = c["name"]
        ch = frame.chart
        ch.has_legend = False
        ch.has_title = False
        ch.font.size = Pt(font)
        ch.font.color.rgb = rgb(st["ink"])
        plot = ch.plots[0]
        colours = [spec.get("color") or st["palette"][i % len(st["palette"])] for i, spec in enumerate(c["series"])]
        if not line:
            plot.gap_width = 40 if stacked else st["gap"]
            plot.overlap = 100 if stacked else (st["overlap"] if len(c["series"]) > 1 else 0)
        if c.get("labels", True):
            plot.has_data_labels = True
            labels = plot.data_labels
            labels.number_format, labels.number_format_is_linked = fmt, False
            labels.position = XL_LABEL_POSITION.CENTER if stacked else (XL_LABEL_POSITION.RIGHT if line else XL_LABEL_POSITION.OUTSIDE_END)
            labels.font.size = Pt(font - 1)
        for i, (series, spec) in enumerate(zip(plot.series, c["series"])):
            if line:
                series.smooth = False
                series.format.line.color.rgb = rgb(colours[i])
                series.format.line.width = Pt(2.5)
                series.marker.style = XL_MARKER_STYLE.CIRCLE
                series.marker.size = 8
                series.marker.format.fill.solid()
                series.marker.format.fill.fore_color.rgb = rgb(colours[i])
                series.marker.format.line.color.rgb = rgb(colours[i])
                if spec.get("low") is not None and spec.get("high") is not None:
                    error_bars(series, spec["values"], spec["low"], spec["high"], spec.get("rangeColor") or light(colours[i]))
                continue
            series.format.fill.solid()
            series.format.fill.fore_color.rgb = rgb(colours[i])
            series.invert_if_negative = False
            for k, pc in enumerate(spec.get("colors") or []):  # one colour per bar, e.g. to mark one category
                if pc:
                    pt = series.points[k]
                    pt.format.fill.solid()
                    pt.format.fill.fore_color.rgb = rgb(pc)
            if stacked and c.get("labels", True):
                dl = series.data_labels  # series-level labels don't inherit the plot's: set them in full
                dl.show_value = True
                dl.number_format, dl.number_format_is_linked = fmt, False
                dl.position = XL_LABEL_POSITION.CENTER
                dl.font.size = Pt(font - 1)
                dl.font.color.rgb = rgb("FFFFFF" if dark(colours[i]) else st["ink"])
                totals = [sum((x["values"][k] or 0) for x in c["series"]) for k in range(len(c["categories"]))]
                for k, v in enumerate(spec["values"]):  # no label on a sliver
                    if v is None or (totals[k] and v / totals[k] < c.get("labelMin", 0.06)):
                        drop_label(series, k)
        values = ch.value_axis
        if c.get("max") is not None:
            values.maximum_scale = c["max"]
        if c.get("min") is not None or not c.get("log"):
            values.minimum_scale = c.get("min", 0)
        values.has_major_gridlines = False
        if c.get("log"):
            log_axis(values)
        if line:  # a line needs its scale: a light value axis with faint gridlines
            values.has_major_gridlines = True
            values.major_gridlines.format.line.color.rgb = rgb("E9ECEF")
            values.tick_labels.font.size = Pt(font - 1)
            values.tick_labels.font.color.rgb = rgb("6B7280")
            values.tick_labels.number_format, values.tick_labels.number_format_is_linked = c.get("axisFormat", fmt), False
            values.format.line.fill.background()
            if c.get("step"):
                values.major_unit = c["step"]
        else:
            values.visible = False
        cats = ch.category_axis
        cats.format.line.color.rgb = rgb(st["axis"])
        cats.tick_labels.font.size = Pt(font)
        cats.has_major_gridlines = False
        if horizontal:
            cats.reverse_order = True  # first category on top
        tidy_chart(ch)
        return frame

    def takeaway(self, slide, text, limit):
        tk = self.style["takeaway"]
        paras = [[(text, {"size": tk["size"], "color": tk["color"], "bold": True})]]
        if limit:
            paras.append([(limit, {"size": tk["size"], "color": tk["limit"], "bold": True})])
        box = {**tk, "h": tk["h2"] if limit else tk["h"]}
        self.textbox(slide, box, paras, "!!takeaway")

    def fill(self, slide, s):
        """Title, subtitle and placeholders by idx ("fill": {idx: text}). A "\n" starts a new line."""
        if s.get("title"):
            if slide.shapes.title is None:
                print(f'  warning: {s["kind"]} slide: layout "{slide.slide_layout.name}" has no title placeholder, so "{s["title"]}" isn\'t shown')
            else:
                set_lines(slide.shapes.title.text_frame, s["title"])
        by_idx = {ph.placeholder_format.idx: ph for ph in slide.placeholders}
        if s.get("subtitle"):
            sub = next((ph for ph in slide.placeholders if ph.placeholder_format.type == PP_PLACEHOLDER.SUBTITLE), None)
            if sub is None:
                raise SystemExit(f'error: {s["kind"]} slide "{s.get("title")}": its layout has no subtitle placeholder; '
                                 f"use fill with one of: {placeholder_list(slide)}")
            set_lines(sub.text_frame, s["subtitle"])
        for idx, text in (s.get("fill") or {}).items():
            ph = by_idx.get(int(idx))
            if ph is None or not ph.has_text_frame:
                raise SystemExit(f'error: {s["kind"]} slide "{s.get("title")}": no text placeholder {idx}; '
                                 f"the layout has: {placeholder_list(slide)}")
            set_lines(ph.text_frame, text)

    def apply_boxes(self, slide, s):
        """boxes: a placeholder moved, resized or set in another size ({key: {x, y, w, h, pt}}), e.g. a
        two-line cover title in a wider box. Runs after every text is in, the agenda's items included."""
        by_idx = {ph.placeholder_format.idx: ph for ph in slide.placeholders}
        for key, b in (s.get("boxes") or {}).items():
            if key == "title":
                ph = slide.shapes.title
            elif key == "subtitle":
                ph = next((p for p in slide.placeholders if p.placeholder_format.type == PP_PLACEHOLDER.SUBTITLE), None)
            else:
                ph = by_idx.get(int(key))
            if ph is None:
                raise SystemExit(f'error: {s["kind"]} slide "{s.get("title")}": boxes.{key}: no such placeholder ({placeholder_list(slide)})')
            x, y, w, h = (b.get(k) for k in ("x", "y", "w", "h"))
            if any(v is not None for v in (x, y, w, h)):
                left, top, width, height = ph.left, ph.top, ph.width, ph.height  # inherited from the layout
                ph.left = self.emu(x) if x is not None else left
                ph.top = self.emu(y) if y is not None else top
                ph.width = self.emu(w) if w is not None else width
                ph.height = self.emu(h) if h is not None else height
            if b.get("pt"):
                for p in ph.text_frame.paragraphs:
                    for r in p.runs:
                        r.font.size = Pt(b["pt"])
            if b.get("after") is not None:  # space after each paragraph, in pt (the agenda's items)
                for p in ph.text_frame.paragraphs:
                    p.space_after = Pt(b["after"])

    def agenda(self, slide, items):
        """The section titles, numbered 01, 02, ..., in the layout's body placeholder, or in a text box."""
        body = next((ph for ph in slide.placeholders if ph.placeholder_format.type in (PP_PLACEHOLDER.BODY, PP_PLACEHOLDER.OBJECT)
                     and not ph.text_frame.text.strip()), None)
        ag = self.style["agenda"]
        if body is not None:
            tf = body.text_frame
            for i, item in enumerate(items):
                p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
                num = p.add_run()
                num.text = f"{i + 1:02d}   "
                num.font.bold = True
                num.font.color.rgb = rgb(ag["number"])
                p.add_run().text = item
            return
        paras = [[(f"{i + 1:02d}   ", {"size": ag["size"], "color": ag["number"], "bold": True}), (item, {"size": ag["size"], "color": ag["color"]})]
                 for i, item in enumerate(items)]
        tb = self.textbox(slide, ag, paras, "Agenda")
        for p in tb.text_frame.paragraphs:
            p.space_after = Pt(ag["size"] * 0.8)

    def table(self, slide, t):
        """A native table: header row, body rows, optional column widths (relative), marked cells."""
        st = self.style["table"]
        header, rows = t.get("header"), t["rows"]
        ncols = len(header or rows[0])
        for r in rows:
            if len(r) != ncols:
                raise SystemExit(f'error: table {t["name"]}: a row has {len(r)} cells for {ncols} columns')
        nrows = len(rows) + (1 if header else 0)
        frame = slide.shapes.add_table(nrows, ncols, self.emu(t["x"]), self.emu(t["y"]), self.emu(t["w"]), self.emu(t["h"]))
        frame.name = t["name"]
        tbl = frame.table
        # No table style: python-pptx's default is a banded blue one. Rules are drawn per cell.
        tbl._tbl.tblPr.find(f"{{{A}}}tableStyleId").text = "{2D5ABB26-0587-4C30-8999-92F81FD0307C}"
        tbl.first_row = bool(header)
        tbl.horz_banding = False
        widths = t.get("widths") or [1] * ncols
        total = sum(widths)
        for k, wgt in enumerate(widths):
            tbl.columns[k].width = self.emu(t["w"] * wgt / total)
        size = t.get("font", st["size"])
        marks = {(r, c) for r, c in (t.get("mark") or [])}
        align = t.get("align")
        all_rows = ([header] if header else []) + rows
        for ri, row in enumerate(all_rows):
            is_head = header and ri == 0
            body_ri = ri - (1 if header else 0)
            for ci, text in enumerate(row):
                cell = tbl.cell(ri, ci)
                cell.margin_left = cell.margin_right = self.emu(12)
                cell.margin_top = cell.margin_bottom = self.emu(6)
                cell.vertical_anchor = MSO_ANCHOR.MIDDLE
                marked = not is_head and (body_ri, ci) in marks
                set_lines(cell.text_frame, "" if text is None else str(text))
                # Without "align": the first column and prose left, short values (numbers, a word) centred.
                a = align[ci] if align else ("l" if ci == 0 or len(str(text or "")) > 14 else "c")
                for p in cell.text_frame.paragraphs:
                    p.alignment = {"l": PP_ALIGN.LEFT, "c": PP_ALIGN.CENTER, "r": PP_ALIGN.RIGHT}[a]
                    for r in p.runs:
                        r.font.size = Pt(size)
                        r.font.bold = bool(is_head or marked or ci == 0)
                        r.font.color.rgb = rgb(st["mark"] if marked else (st["head"] if is_head else st["ink"]))
                if marked:
                    cell.fill.solid()
                    cell.fill.fore_color.rgb = rgb(st["markFill"])
                else:
                    cell.fill.background()
                cell_rules(cell, bottom=(st["headRule"] if is_head else st["rule"]), width=2 if is_head else 1)
        return frame

    def slide_number(self, slide, layout):
        """The layout's slide-number placeholder, with the number field: python-pptx doesn't copy it."""
        src = next((ph for ph in layout.placeholders if ph.placeholder_format.type == PP_PLACEHOLDER.SLIDE_NUMBER), None)
        if src is None:
            return None
        sp = copy.deepcopy(src._element)
        txBody = sp.find(f"{{{P}}}txBody")
        if txBody is None:
            txBody = etree.SubElement(sp, f"{{{P}}}txBody")
            etree.SubElement(txBody, f"{{{A}}}bodyPr")
        for p in txBody.findall(f"{{{A}}}p"):
            txBody.remove(p)
        n = len(self.prs.slides)
        sp.find(f"{{{P}}}nvSpPr/{{{P}}}cNvPr").set("id", str(slide.shapes._next_shape_id))
        p = etree.SubElement(txBody, f"{{{A}}}p")
        fld = etree.SubElement(p, f"{{{A}}}fld", id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}", type="slidenum")
        etree.SubElement(fld, f"{{{A}}}rPr", lang="en-US")
        etree.SubElement(fld, f"{{{A}}}t").text = str(n)
        slide.shapes._spTree.append(sp)
        return box_px(src, self.px, self.master)

    def add(self, s):
        layout = self.layout(s["kind"])
        slide = self.prs.slides.add_slide(layout)
        self.fill(slide, s)
        if s["kind"] == "agenda":
            self.agenda(slide, s.get("items") or [])
        self.apply_boxes(slide, s)
        if s.get("steps"):
            self.steps(slide, s["steps"])
        for pic in s.get("pictures", []):
            shape = slide.shapes.add_picture(pic["png"], self.emu(pic["x"]), self.emu(pic["y"]), self.emu(pic["w"]), self.emu(pic["h"]))
            shape.name = pic["name"]
        for c in s.get("charts", []):
            self.chart(slide, c)
        for t in s.get("tables", []):
            self.table(slide, t)
        if s.get("takeaway"):
            self.takeaway(slide, s["takeaway"], s.get("limit"))
        # Empty placeholders show "Click to add text" in the editor; remove them.
        for ph in list(slide.placeholders):
            if not ph.has_text_frame or not ph.text_frame.text.strip():
                ph._element.getparent().remove(ph._element)
        number = self.slide_number(slide, layout) if self.plan.get("slideNumbers", True) and s["kind"] != "cover" else None
        if s.get("source"):
            so = dict(self.style["source"])
            if number and overlaps(so, number):
                # Right-aligned slide numbers sit at the right end of their box: end the source before them.
                right = number["x"] + number["w"] - number["inset"] - 3 * 0.6 * number["pt"] * 2 - 24
                so["w"] = right - so["x"]
            self.textbox(slide, so, [[(s["source"], {"size": so["size"], "color": so["color"]})]], "Source", PP_ALIGN.RIGHT)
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
    """Layout names, and each layout's placeholders: idx (for "fill"), type, box in canvas pixels, size."""
    prs = Presentation(template)
    px = prs.slide_width / 1920
    for mi, master in enumerate(prs.slide_masters):
        print(f"master {mi}" + (" (the default; options.master picks another)" if mi == 0 else f" (options.master: {mi})"))
        for layout in master.slide_layouts:
            print(f"  {layout.name}")
            for ph in sorted(layout.placeholders, key=lambda p: (p.top or 0, p.left or 0)):
                t = str(ph.placeholder_format.type).split(" ")[0].lower()
                if t in ("date", "footer"):
                    continue
                b = box_px(ph, px, master)
                # Hangul characters per line at the placeholder's size (1 pt = 2 px; 95% of the inner width).
                per_line = int((b["w"] - 2 * b["inset"]) * 0.95 / (b["pt"] * 2 * 1.05))
                lines = max(1, int(b["h"] / (b["pt"] * 2 * 1.1)))
                print(f"      {ph.placeholder_format.idx:>3} {t:<13} x {b['x']}, y {b['y']}, {b['w']}x{b['h']}, {b['pt']:g} pt, about {per_line} Hangul per line, {lines} line{'s' if lines > 1 else ''}")


def preview(template, out):
    """One slide per layout of the template's first master, each placeholder showing its idx, type and
    size, and the layout's name in its title, to pick layouts by eye (slides.mjs layouts --preview)."""
    prs = Presentation(template)
    ids = prs.slides._sldIdLst
    for sld in list(ids):
        prs.part.drop_rel(sld.rId)
        ids.remove(sld)
    master = prs.slide_masters[0]
    px = prs.slide_width / 1920
    for layout in master.slide_layouts:
        slide = prs.slides.add_slide(layout)
        named = False
        for ph in slide.placeholders:
            t = str(ph.placeholder_format.type).split(" ")[0].lower()
            if not ph.has_text_frame:
                continue
            label = f"{ph.placeholder_format.idx} {t} · {ph_font_pt(ph, master):g} pt"
            if ph.placeholder_format.type in TITLES:
                ph.text_frame.text = f"{layout.name}  ({label})"
                named = True
            else:
                ph.text_frame.text = label
        if not named:
            tb = slide.shapes.add_textbox(Emu(round(40 * px)), Emu(round(10 * px)), Emu(round(1840 * px)), Emu(round(40 * px)))
            tb.text_frame.text = f"{layout.name}  (no title placeholder)"
            tb.text_frame.paragraphs[0].runs[0].font.size = Pt(14)
    prs.save(out)


def contact(out, images, cols=6):
    """A contact sheet: the slide images in a grid, numbered, for one look at the whole deck."""
    from PIL import Image, ImageDraw
    ims = [Image.open(f).convert("RGB") for f in images]
    if not ims:
        raise SystemExit("error: no images")
    w = 480
    h = round(ims[0].height * w / ims[0].width)
    rows = (len(ims) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * (w + 8) + 8, rows * (h + 30) + 8), "white")
    draw = ImageDraw.Draw(sheet)
    for i, im in enumerate(ims):
        x, y = 8 + (i % cols) * (w + 8), 8 + (i // cols) * (h + 30)
        sheet.paste(im.resize((w, h)), (x, y + 22))
        draw.rectangle([x, y + 22, x + w - 1, y + 22 + h - 1], outline="#CED4DA")
        draw.text((x, y + 4), str(i + 1), fill="#495057")
    sheet.save(out, quality=85)


def read_deck(path):
    """Per slide: title, takeaway and limit (the !!takeaway box's two paragraphs), frame line, the
    names of its "!!" objects, and whether it has speaker notes."""
    out = []
    for slide in Presentation(path).slides:
        info = {"title": "", "takeaway": "", "limit": "", "desc": "", "source": "", "names": set(), "notes": False,
                "layout": slide.slide_layout.name}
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
            if sh.name == "Source" and sh.has_text_frame:
                info["source"] = " ".join(sh.text_frame.text.split())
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
    # A slide with little to match on (a retitled or translated section divider) still pairs up with
    # the generated slide in the same spot: both neighbours matched (e-1, e+1 to g-1, g+1), or one
    # neighbour matched and the layouts agree, which also covers the first and last slides.
    for _ in range(2):
        for ei in range(len(edt)):
            if ei in m:
                continue
            for g, both in ((m[ei - 1] + 1 if ei - 1 in m else None, m.get(ei + 1) == (m[ei - 1] + 2 if ei - 1 in m else None)),
                            (m[ei + 1] - 1 if ei + 1 in m else None, False)):
                if g is None or g < 0 or g >= len(gen) or g in m.values():
                    continue
                if both or gen[g]["layout"] == edt[ei]["layout"]:
                    m[ei] = g
                    break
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
    rows = {"Titles": [], "Takeaways": [], "Limit lines": [], "Frame lines": [], "Sources": []}
    for ei, gi in sorted(m.items()):
        g, e = gen[gi], edt[ei]
        for key, field in (("Titles", "title"), ("Takeaways", "takeaway"), ("Limit lines", "limit"), ("Frame lines", "desc"), ("Sources", "source")):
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
    if len(argv) in (4, 5) and argv[1] == "boxes":
        print(json.dumps(role_boxes(None if argv[2] == "-" else argv[2], json.loads(argv[3]), int(argv[4]) if len(argv) == 5 else 0)))
        return
    if len(argv) == 4 and argv[1] == "preview":
        preview(argv[2], argv[3])
        return
    if len(argv) >= 4 and argv[1] == "contact":
        contact(argv[2], argv[3:])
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
