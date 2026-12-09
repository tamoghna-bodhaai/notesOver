"""Worksheet -> DOCX via pandoc (LaTeX becomes native Word equations / OMML), one column, with the school's branding.
Ported from bitsatgen render/docx.py: the branding half (header/footer bands, masthead, watermark) is unchanged."""
from __future__ import annotations

import re
import tempfile
from pathlib import Path

import cairosvg
import pypandoc
from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Mm, Pt, RGBColor

from . import brand as branding
from .figures import figure_svg
from .html import VARIANTS, _escape_stars, is_choice
from .models import Band, Brand, Worksheet

_TAGS = re.compile(r"</?[a-z][^>]*>", re.I)
LINES_MARK = "ANSWERLINESMARK"
TITLE_STYLES = ("Title", "Heading 1", "Subtitle")


class _Media:
    def __init__(self, root: Path):
        self.root = root
        self.n = 0

    def png(self, svg: str, scale: float = 2.0) -> Path | None:
        self.n += 1
        p = self.root / f"fig{self.n}.png"
        try:
            cairosvg.svg2png(bytestring=svg.encode(), write_to=str(p), scale=scale, background_color="white")
        except Exception:  # a malformed figure must not sink the whole document
            return None
        return p


def _text(md: str | None) -> str:
    """Prepare question / answer / step markdown for pandoc."""
    if not md:
        return ""
    return _TAGS.sub("", _escape_stars(md)).strip()


def build_markdown(paper: Worksheet, variant: str, media: _Media) -> tuple[str, int]:
    """The document as pandoc markdown, and how many title paragraphs open it (centred, masthead goes above)."""
    out = [f"# {paper.title}", ""]
    title_paras = 1
    if paper.subtitle:
        out += [paper.subtitle, ""]
        title_paras += 1
    if variant != "worksheet":
        out += [f"*{VARIANTS[variant]}*", ""]
        title_paras += 1
    if paper.student_line and variant == "worksheet":
        out += ["Name \\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_\\_ "
                "  Class \\_\\_\\_\\_\\_\\_\\_   Roll no. \\_\\_\\_\\_\\_\\_   Date \\_\\_\\_\\_\\_\\_\\_\\_", ""]
    show_headings = len(paper.sections) > 1 or any(s.heading for s in paper.sections)
    for s in paper.sections:
        if show_headings and s.heading:
            out += ["", f"## {s.heading}", ""]
        if variant == "answer_key":
            out += ["| Q | Answer |", "|---|---|"]
            for q in s.questions:
                ans = _text(q.answer).replace("\n", " ").replace("|", "\\|") if q.answer else "*Not solved yet*"
                out.append(f"| **{q.n}** | {ans} |")
            out.append("")
            continue
        for q in s.questions:
            out += [f"**{q.n}.** {_text(q.text)}", ""]
            svg = figure_svg(q.figure)
            if svg:
                p = media.png(svg)
                out += [f"![]({p}){{width=80mm}}" if p else "*[figure unavailable]*", ""]
            if variant == "worksheet" and paper.answer_space and not is_choice(q.text):
                out += [f"{LINES_MARK}5", ""]
            if variant == "solutions":
                if q.answer:
                    out += [f"**Answer:** {_text(q.answer)}", ""]
                if q.steps:
                    out += ["**Solution:**", ""] + [f"{i}. {_text(st)}" for i, st in enumerate(q.steps, 1)] + [""]
                if not q.answer and not q.steps:
                    out += ["*Solution not ready yet.*", ""]
            out.append("")
    return "\n".join(out), title_paras


def _page(sect) -> None:
    for el in list(sect):
        if el.tag in (qn("w:pgSz"), qn("w:pgMar")):
            sect.remove(el)
    sz = OxmlElement("w:pgSz")
    sz.set(qn("w:w"), str(int(Mm(210).twips)))
    sz.set(qn("w:h"), str(int(Mm(297).twips)))
    sect.append(sz)
    mar = OxmlElement("w:pgMar")
    for k, v in (("top", 16), ("bottom", 16), ("left", 14), ("right", 14), ("header", 8), ("footer", 8), ("gutter", 0)):
        mar.set(qn(f"w:{k}"), str(int(Mm(v).twips)))
    sect.append(mar)


def _font(style, name: str) -> None:
    """Set a style's font everywhere Word looks, dropping pandoc's theme fonts (which win over font.name)."""
    style.font.name = name
    rpr = style.element.get_or_add_rPr()
    fonts = rpr.find(qn("w:rFonts"))
    if fonts is None:
        fonts = OxmlElement("w:rFonts")
        rpr.append(fonts)
    for attr in ("asciiTheme", "hAnsiTheme", "eastAsiaTheme", "cstheme"):
        fonts.attrib.pop(qn(f"w:{attr}"), None)
    for attr in ("ascii", "hAnsi", "cs"):
        fonts.set(qn(f"w:{attr}"), name)


def _layout(docx_path: Path, title_paras: int) -> None:
    """Times, A4, centred title block, and ruled answer space where the markdown left a marker."""
    doc = Document(str(docx_path))
    normal = doc.styles["Normal"]
    _font(normal, "Times New Roman")
    normal.font.size = Pt(11)
    names = [s.name for s in doc.styles]
    for name in ("Body Text", "First Paragraph", "Compact"):
        if name in names:
            st = doc.styles[name]
            _font(st, "Times New Roman")
            st.font.size = Pt(11)
            st.paragraph_format.space_after = Pt(4)
            st.paragraph_format.space_before = Pt(0)
    for name, size in (("Title", 15), ("Heading 1", 15), ("Heading 2", 12)):
        if name in names:
            st = doc.styles[name]
            _font(st, "Times New Roman")
            st.font.size = Pt(size)
            st.font.bold = True
            st.font.color.rgb = RGBColor(0x11, 0x11, 0x11)
    for p in doc.paragraphs[:title_paras]:
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    for p in list(doc.paragraphs):
        if p.text.startswith(LINES_MARK):
            n = int(p.text[len(LINES_MARK):] or 5)
            p.text = ""
            for _ in range(n):
                line = OxmlElement("w:p")
                p._p.addprevious(line)
                ppr = OxmlElement("w:pPr")
                spacing = OxmlElement("w:spacing")
                spacing.set(qn("w:before"), "260")
                spacing.set(qn("w:after"), "0")
                ppr.append(spacing)
                ind = OxmlElement("w:ind")
                ind.set(qn("w:left"), str(int(Mm(8).twips)))
                ppr.append(ind)
                bdr = OxmlElement("w:pBdr")
                # Word joins neighbouring paragraphs with the same border into one box: "between" keeps every line.
                for side in ("bottom", "between"):
                    el = OxmlElement(f"w:{side}")
                    for k, v in (("val", "single"), ("sz", "4"), ("space", "1"), ("color", "9A9A9A")):
                        el.set(qn(f"w:{k}"), v)
                    bdr.append(el)
                ppr.append(bdr)
                line.append(ppr)
            p._p.getparent().remove(p._p)
    body = doc.element.body
    final = body.find(qn("w:sectPr"))
    if final is None:
        final = OxmlElement("w:sectPr")
        body.append(final)
    _page(final)
    # Answer key: a narrow number column. Pandoc splits pipe-table columns evenly; Word and LibreOffice read the grid.
    for table in doc.tables:
        widths = (Mm(14), Mm(166))
        for gc, w in zip(table._tbl.tblGrid.findall(qn("w:gridCol")), widths):
            gc.set(qn("w:w"), str(int(w.twips)))
        for row in table.rows:
            for cell, w in zip(row.cells, widths):
                cell.width = w
        tbl_pr = table._tbl.tblPr
        layout = tbl_pr.find(qn("w:tblLayout"))
        if layout is None:
            layout = OxmlElement("w:tblLayout")
            tbl_pr.append(layout)
        layout.set(qn("w:type"), "fixed")
    doc.save(str(docx_path))


def write_docx(paper: Worksheet, variant: str, dest: Path) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        media = _Media(Path(tmp))
        md, title_paras = build_markdown(paper, variant, media)
        pypandoc.convert_text(
            md, "docx",
            format="markdown+tex_math_dollars+pipe_tables+hard_line_breaks-implicit_figures-fancy_lists-raw_html",
            outputfile=str(dest), extra_args=["--resource-path", tmp],
        )
    _layout(dest, title_paras)
    _apply_brand(dest, paper, variant)


# ------------------------------------------------------------------ branding: header / footer / masthead / watermark
_GREY = RGBColor(0x44, 0x44, 0x44)


def _rgb(hex_: str) -> RGBColor:
    return RGBColor.from_string(hex_.lstrip("#").upper())


def _field(par, instr: str) -> None:
    """A Word field (PAGE, NUMPAGES) that Word fills in when the page is laid out."""
    fld = OxmlElement("w:fldSimple")
    fld.set(qn("w:instr"), instr)
    r = OxmlElement("w:r")
    rpr = OxmlElement("w:rPr")
    sz = OxmlElement("w:sz")
    sz.set(qn("w:val"), "15")
    rpr.append(sz)
    r.append(rpr)
    t = OxmlElement("w:t")
    t.text = "1"
    r.append(t)
    fld.append(r)
    par._p.append(fld)


def _rule(par, side: str, color: str) -> None:
    ppr = par._p.get_or_add_pPr()
    bdr = OxmlElement("w:pBdr")
    el = OxmlElement(f"w:{side}")
    for k, v in (("val", "single"), ("sz", "4"), ("space", "4"), ("color", color.lstrip("#").upper())):
        el.set(qn(f"w:{k}"), v)
    bdr.append(el)
    ppr.append(bdr)


def _run(par, text: str, *, bold=False, color: RGBColor = _GREY, size: float = 7.5):
    r = par.add_run(text)
    r.font.name = "Times New Roman"
    r.font.size = Pt(size)
    r.font.bold = bold
    r.font.color.rgb = color
    return r


def _slot(par, content: str, brand: Brand | None, band: Band, ctx: branding.Ctx, logo: bytes | None) -> None:
    import io

    accent = _rgb(brand.accent) if brand else _GREY
    if content in branding.LOGO_SLOTS | branding.NAME_SLOTS | branding.TAGLINE_SLOTS:
        name = brand.institute.strip() if brand and content in branding.NAME_SLOTS else ""
        tag = brand.tagline.strip() if brand and content in branding.TAGLINE_SLOTS else ""
        if content in branding.LOGO_SLOTS and logo:
            par.add_run().add_picture(io.BytesIO(logo), height=Mm(7))
            if name or tag:
                _run(par, "  ")
        if name:
            _run(par, name, bold=True, color=accent)
        if name and tag:
            _run(par, "  ·  ", color=RGBColor(0x88, 0x88, 0x88))
        if tag:
            _run(par, tag)
    elif content == "paper_title":
        _run(par, ctx.title)
    elif content == "variant":
        _run(par, ctx.variant_title)
    elif content == "custom":
        _run(par, band.custom_text)
    elif content == "date":
        _run(par, ctx.date)
    elif content == "page":
        _run(par, "Page ")
        _field(par, "PAGE")
        _run(par, " / ")
        _field(par, "NUMPAGES")


def _band(par, band: Band, brand: Brand | None, ctx: branding.Ctx, logo: bytes | None, width, where: str) -> None:
    """Left / centre / right in one paragraph, split by a centre tab and a right tab (the standard Word layout)."""
    from docx.enum.text import WD_TAB_ALIGNMENT

    par.text = ""
    stops = par.paragraph_format.tab_stops
    stops.add_tab_stop(int(width / 2), WD_TAB_ALIGNMENT.CENTER)
    stops.add_tab_stop(int(width), WD_TAB_ALIGNMENT.RIGHT)
    for i, content in enumerate(band.slots()):
        if i:
            _run(par, "\t")
        _slot(par, content, brand, band, ctx, logo)
    if band.rule:
        _rule(par, "bottom" if where == "header" else "top", brand.accent if brand else "#444444")


def _watermark(par, png: bytes, shape_id: int) -> None:
    """Page-sized picture anchored in the header, centred on the page, behind the text."""
    import io

    from docx.oxml import parse_xml
    from docx.oxml.ns import nsdecls

    run = par.add_run()
    run.add_picture(io.BytesIO(png), width=Mm(210), height=Mm(297))
    inline = run._r.xpath(".//wp:inline")[0]
    ext = inline.find(qn("wp:extent"))
    anchor = parse_xml(
        f'<wp:anchor {nsdecls("wp", "a", "pic", "r")} distT="0" distB="0" distL="0" distR="0" simplePos="0" '
        'relativeHeight="0" behindDoc="1" locked="1" layoutInCell="1" allowOverlap="1">'
        '<wp:simplePos x="0" y="0"/>'
        '<wp:positionH relativeFrom="page"><wp:align>center</wp:align></wp:positionH>'
        '<wp:positionV relativeFrom="page"><wp:align>center</wp:align></wp:positionV>'
        f'<wp:extent cx="{ext.get("cx")}" cy="{ext.get("cy")}"/>'
        '<wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/>'
        f'<wp:docPr id="{shape_id}" name="Watermark {shape_id}"/><wp:cNvGraphicFramePr/></wp:anchor>'
    )
    anchor.append(inline.find(qn("a:graphic")))
    inline.getparent().replace(inline, anchor)


def _masthead(doc, brand: Brand, logo: bytes | None, width) -> None:
    """Institute block before the title: logo left/right of the name (borderless table) or centred above it."""
    import io

    if brand.masthead == "none" or not (brand.institute or logo):
        return
    from docx.text.paragraph import Paragraph

    first = doc.paragraphs[0]._p
    accent = _rgb(brand.accent)

    def new_par() -> Paragraph:
        """An empty paragraph inserted before the title."""
        el = OxmlElement("w:p")
        first.addprevious(el)
        return Paragraph(el, doc.paragraphs[0]._parent)
    if brand.masthead == "text_only":
        logo = None

    def text_into(cell_par, align):
        cell_par.alignment = align
        if brand.institute:
            _run(cell_par, brand.institute, bold=True, color=accent, size=15)
        if brand.tagline:
            cell_par.add_run().add_break()
            _run(cell_par, brand.tagline, color=RGBColor(0x33, 0x33, 0x33), size=9.5)

    if brand.masthead in ("logo_left", "logo_right") and logo:
        table = doc.add_table(rows=1, cols=2)
        table.autofit = False
        logo_w, text_w = Mm(32), int(width) - Mm(32)
        left_is_logo = brand.masthead == "logo_left"
        cells = table.rows[0].cells
        lc, tc = (cells[0], cells[1]) if left_is_logo else (cells[1], cells[0])
        lc.width, tc.width = logo_w, text_w
        # LibreOffice lays out by the table grid, not cell widths: set both.
        cols = table.columns
        cols[0].width, cols[1].width = (logo_w, text_w) if left_is_logo else (text_w, logo_w)
        for gc, w in zip(table._tbl.tblGrid.findall(qn("w:gridCol")), (cols[0].width, cols[1].width)):
            gc.set(qn("w:w"), str(int(w.twips)))
        lp = lc.paragraphs[0]
        lp.alignment = WD_ALIGN_PARAGRAPH.LEFT if left_is_logo else WD_ALIGN_PARAGRAPH.RIGHT
        lp.add_run().add_picture(io.BytesIO(logo), height=Mm(15))
        text_into(tc.paragraphs[0], WD_ALIGN_PARAGRAPH.LEFT if left_is_logo else WD_ALIGN_PARAGRAPH.RIGHT)
        from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT

        for c in cells:
            c.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
        first.addprevious(table._tbl)
        _rule(new_par(), "top", brand.accent)  # rule under the table, above the title
        return
    if logo:
        lp = new_par()
        lp.alignment = WD_ALIGN_PARAGRAPH.CENTER
        lp.add_run().add_picture(io.BytesIO(logo), height=Mm(15))
    tp = new_par()
    text_into(tp, WD_ALIGN_PARAGRAPH.CENTER)
    _rule(tp, "bottom", brand.accent)


def _apply_brand(dest: Path, paper: Worksheet, variant: str) -> None:
    brand = paper.brand
    ctx = branding.make_ctx(paper, VARIANTS[variant])
    doc = Document(str(dest))
    logo = branding.logo_png(brand)
    sec = doc.sections[0]
    try:
        width = sec.page_width - sec.left_margin - sec.right_margin
    except TypeError:  # no page size on the section: A4 with 14 mm margins
        width = Mm(182)
    header = brand.header if brand else branding.PLAIN_HEADER
    footer = brand.footer if brand else branding.PLAIN_FOOTER
    wm = branding.watermark_png(brand)
    # Each section gets its own copy: LibreOffice drops anchored pictures from a header that is only linked
    # to the previous section's.
    for i, s in enumerate(doc.sections):
        s.header.is_linked_to_previous = False
        s.footer.is_linked_to_previous = False
        hp = s.header.paragraphs[0]
        if not header.empty:
            _band(hp, header, brand, ctx, logo, width, "header")
        if not footer.empty:
            _band(s.footer.paragraphs[0], footer, brand, ctx, logo, width, "footer")
        if wm:
            _watermark(hp, wm, 4242 + i)
    if brand:
        _masthead(doc, brand, logo, width)
    doc.save(str(dest))
