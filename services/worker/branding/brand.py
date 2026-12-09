"""School branding shared by the HTML/PDF and DOCX renderers (ported from bitsatgen render/brand.py).

A brand places content in the standard positions of a printed paper:
  - a first-page masthead (logo left / centred / right of the institute name, or text only);
  - a running header and footer, each with left / centre / right slots;
  - a watermark behind the text (diagonal, horizontal or tiled; text or logo).
Templates are presets of those positions; every slot stays editable.
"""
from __future__ import annotations

import base64
import io
import json
import re
from dataclasses import dataclass
from pathlib import Path
from datetime import datetime
from html import escape

from .models import Band, Brand, SlotContent, Watermark, Worksheet, WorksheetQuestion, WorksheetSection

SERIF = "'Times New Roman','Liberation Serif','DejaVu Serif',serif"
PAGE_W_PT, PAGE_H_PT = 595.0, 842.0  # A4

# One definition for the web editor and this renderer: apps/web/lib/brand-templates.json.
CATALOGUE_PATH = Path(__file__).resolve().parents[3] / "apps" / "web" / "lib" / "brand-templates.json"
_CATALOGUE = json.loads(CATALOGUE_PATH.read_text(encoding="utf-8"))
SLOT_LABELS: dict[str, str] = {s["id"]: s["label"] for s in _CATALOGUE["slots"]}
MASTHEAD_LABELS: dict[str, str] = {m["id"]: m["label"] for m in _CATALOGUE["mastheads"]}


LOGO_SLOTS = frozenset({"logo", "logo_institute", "logo_institute_tagline"})
NAME_SLOTS = frozenset({"institute", "logo_institute", "institute_tagline", "logo_institute_tagline"})
TAGLINE_SLOTS = frozenset({"tagline", "institute_tagline", "logo_institute_tagline"})


TEMPLATES: dict[str, dict] = {t["id"]: {k: v for k, v in t.items() if k != "id"} for t in _CATALOGUE["templates"]}

PLAIN_HEADER = Band(**TEMPLATES["plain"]["header"])
PLAIN_FOOTER = Band(**TEMPLATES["plain"]["footer"])


def catalogue() -> dict:
    """Everything the brand editor needs to build its pickers."""
    return {
        "templates": [{"id": k, **v} for k, v in TEMPLATES.items()],
        "slots": [{"id": k, "label": v} for k, v in SLOT_LABELS.items()],
        "mastheads": [{"id": k, "label": v} for k, v in MASTHEAD_LABELS.items()],
    }


# ------------------------------------------------------------------ context
@dataclass
class Ctx:
    title: str
    variant_title: str
    date: str


def make_ctx(paper: Worksheet, variant_title: str) -> Ctx:
    try:
        d = datetime.fromisoformat(paper.created_at)
    except ValueError:
        d = datetime.now()
    return Ctx(paper.title, variant_title, f"{d.day} {d:%B %Y}")


def _has_logo(brand: Brand | None) -> bool:
    return bool(brand and brand.logo)


def band_has_logo(brand: Brand | None, band: Band) -> bool:
    return _has_logo(brand) and any(s in LOGO_SLOTS for s in band.slots())


def watermark_text(brand: Brand) -> str:
    return brand.watermark.text.strip() or brand.institute.strip() or brand.name


# ------------------------------------------------------------------ HTML slots (PDF header/footer templates and screen preview)
def slot_html(content: SlotContent, brand: Brand | None, band: Band, ctx: Ctx, pdf: bool, logo_mm: float = 7) -> str:
    inst = escape(brand.institute) if brand else ""
    accent = brand.accent if brand else "#111111"
    logo = f'<img src="{brand.logo}" style="height:{logo_mm}mm;width:auto;vertical-align:middle">' if _has_logo(brand) else ""
    if content in LOGO_SLOTS | NAME_SLOTS | TAGLINE_SLOTS:
        parts = []
        if content in LOGO_SLOTS and logo:
            parts.append(logo)
        text = []
        if content in NAME_SLOTS and inst:
            text.append(f'<b style="color:{accent}">{inst}</b>')
        tag = escape(brand.tagline.strip()) if brand else ""
        if content in TAGLINE_SLOTS and tag:
            text.append(f"<span>{tag}</span>")
        if text:
            parts.append(' <span style="color:#888">&middot;</span> '.join(text))
        if len(parts) < 2:
            return "".join(parts)
        return f'<span style="display:inline-flex;align-items:center;gap:2mm">{"".join(parts)}</span>'
    if content == "paper_title":
        return escape(ctx.title)
    if content == "variant":
        return escape(ctx.variant_title)
    if content == "custom":
        return escape(band.custom_text)
    if content == "date":
        return escape(ctx.date)
    if content == "page":
        if pdf:
            return 'Page <span class="pageNumber"></span> / <span class="totalPages"></span>'
        return "Page 1"
    return ""


def band_html(band: Band, brand: Brand | None, ctx: Ctx, pdf: bool, where: str) -> str:
    """Three-cell row: left / centre / right. `where` is 'header' or 'footer' (rule side)."""
    if band.empty:
        return "<div></div>" if pdf else ""
    cells = "".join(
        f'<div style="flex:1 1 0;min-width:0;text-align:{align};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'
        f"{slot_html(c, brand, band, ctx, pdf)}</div>"
        for c, align in zip(band.slots(), ("left", "center", "right"))
    )
    accent = brand.accent if brand else "#444444"
    rule = f"border-{'bottom' if where == 'header' else 'top'}:0.6pt solid {accent};" if band.rule else ""
    pad = "padding-bottom:1.5mm;" if where == "header" else "padding-top:1.5mm;"
    inner = (f'<div style="display:flex;align-items:center;gap:4mm;{rule}{pad if band.rule else ""}">{cells}</div>')
    if not pdf:
        return f'<div class="brand-band brand-{where}">{inner}</div>'
    # Chromium header/footer templates: own font-size, colours only print with color-adjust exact.
    return (f'<div style="width:100%;padding:0 11mm;font-size:7.5pt;font-family:{SERIF};color:#444;'
            f'-webkit-print-color-adjust:exact;print-color-adjust:exact">{inner}</div>')


def pdf_layout(brand: Brand | None, ctx: Ctx) -> tuple[str, str, dict]:
    """(header_template, footer_template, margins) for Playwright's page.pdf()."""
    header = brand.header if brand else PLAIN_HEADER
    footer = brand.footer if brand else PLAIN_FOOTER
    top = 12.0 if header.empty else (21.0 if band_has_logo(brand, header) else 17.0)
    bottom = 14.0 if footer.empty or not band_has_logo(brand, footer) else 19.0
    if not footer.empty and footer.rule:
        bottom += 1.5
    margins = {"top": f"{top:g}mm", "bottom": f"{bottom:g}mm", "left": "11mm", "right": "11mm"}
    head = band_html(header, brand, ctx, True, "header")
    if not header.empty:  # template boxes start at the page edge: push the band down into the margin
        head = head.replace("width:100%;", "width:100%;padding-top:6mm;", 1)
    foot = band_html(footer, brand, ctx, True, "footer")
    if not footer.empty:
        foot = foot.replace("width:100%;", "width:100%;padding-bottom:4mm;", 1)
    return head, foot, margins


# ------------------------------------------------------------------ masthead (first page)
def masthead_html(brand: Brand | None) -> str:
    if not brand or brand.masthead == "none" or not (brand.institute or brand.logo):
        return ""
    mode = brand.masthead
    logo = (f'<img class="bm-logo" src="{brand.logo}" alt="">'
            if brand.logo and mode != "text_only" else "")
    text = '<div class="bm-text">'
    if brand.institute:
        text += f'<div class="bm-inst">{escape(brand.institute)}</div>'
    if brand.tagline:
        text += f'<div class="bm-tag">{escape(brand.tagline)}</div>'
    text += "</div>"
    return f'<div class="bm bm-{mode}" style="--accent:{brand.accent}">{logo}{text}</div>'


# ------------------------------------------------------------------ watermark
_SIZE_TEXT = {"small": 48, "medium": 72, "large": 100}
_SIZE_TEXT_TILED = {"small": 20, "medium": 28, "large": 38}
_SIZE_LOGO = {"small": 170, "medium": 260, "large": 380}
_SIZE_LOGO_TILED = {"small": 80, "medium": 110, "large": 150}


def _text_el(text: str, x: float, y: float, fs: float, angle: float, color: str) -> str:
    rot = f' transform="rotate({angle:.0f} {x:.1f} {y:.1f})"' if angle else ""
    return (f'<text x="{x:.1f}" y="{y:.1f}" text-anchor="middle" dominant-baseline="central" font-family="{SERIF}" '
            f'font-weight="bold" font-size="{fs:.1f}" fill="{color}"{rot}>{escape(text)}</text>')


def _image_el(href: str, x: float, y: float, w: float, angle: float) -> str:
    rot = f' transform="rotate({angle:.0f} {x:.1f} {y:.1f})"' if angle else ""
    return (f'<image href="{href}" xlink:href="{href}" x="{x - w / 2:.1f}" y="{y - w / 2:.1f}" width="{w:.1f}" '
            f'height="{w:.1f}" preserveAspectRatio="xMidYMid meet"{rot}/>')


def watermark_svg(brand: Brand | None, logo_href: str | None = None) -> str:
    """A page-sized (A4, pt) SVG of the watermark, transparency baked in; '' when there is none.
    `logo_href` overrides the logo source (the DOCX path passes a PNG data URL cairosvg can read)."""
    if not brand:
        return ""
    wm: Watermark = brand.watermark
    if wm.kind == "none" or (wm.kind == "logo" and not brand.logo):
        return ""
    W, H = PAGE_W_PT, PAGE_H_PT
    angle = {"diagonal": -45.0, "horizontal": 0.0, "tiled": -35.0}[wm.placement]
    els: list[str] = []
    if wm.placement == "tiled":
        points = [(W * (c + 0.5) / 3, H * (r + 0.5) / 5) for r in range(5) for c in range(3)]
    else:
        points = [(W / 2, H / 2)]
    if wm.kind == "text":
        text = watermark_text(brand)
        if not text:
            return ""
        fs = (_SIZE_TEXT_TILED if wm.placement == "tiled" else _SIZE_TEXT)[wm.size]
        room = {"diagonal": 860.0, "horizontal": 520.0, "tiled": 170.0}[wm.placement]
        fs = min(fs, room / (0.62 * max(len(text), 1)))  # keep long names on the page
        els = [_text_el(text, x, y, fs, angle, brand.accent) for x, y in points]
    else:
        w = (_SIZE_LOGO_TILED if wm.placement == "tiled" else _SIZE_LOGO)[wm.size]
        href = logo_href or brand.logo
        els = [_image_el(href, x, y, w, angle if wm.placement != "horizontal" else 0) for x, y in points]
    return (f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" '
            f'width="{W:.0f}pt" height="{H:.0f}pt" viewBox="0 0 {W:.0f} {H:.0f}" preserveAspectRatio="xMidYMid meet">'
            f'<g opacity="{wm.opacity:.3f}">{"".join(els)}</g></svg>')


# ------------------------------------------------------------------ logo bytes (DOCX)
_DATA_URL = re.compile(r"^data:image/([a-z+]+);base64,(.*)$", re.S)


def logo_png(brand: Brand | None, height_px: int = 240) -> bytes | None:
    """The logo as PNG bytes (Word can't embed SVG or WebP directly)."""
    if not _has_logo(brand):
        return None
    m = _DATA_URL.match(brand.logo)
    if not m:
        return None
    kind, raw = m.group(1), base64.b64decode(m.group(2))
    try:
        if kind == "png":
            return raw
        if kind == "svg+xml":
            import cairosvg

            return cairosvg.svg2png(bytestring=raw, output_height=height_px)
        from PIL import Image

        out = io.BytesIO()
        Image.open(io.BytesIO(raw)).convert("RGBA").save(out, "PNG")
        return out.getvalue()
    except Exception:  # an unreadable logo must not sink the document
        return None


def logo_png_data_url(brand: Brand | None) -> str | None:
    png = logo_png(brand)
    return "data:image/png;base64," + base64.b64encode(png).decode() if png else None


def watermark_png(brand: Brand | None, scale: float = 1.6) -> bytes | None:
    svg = watermark_svg(brand, logo_href=logo_png_data_url(brand) if brand and brand.watermark.kind == "logo" else None)
    if not svg:
        return None
    import cairosvg

    try:
        return cairosvg.svg2png(bytestring=svg.encode(), scale=scale)
    except Exception:
        return None


# ------------------------------------------------------------------ sample worksheet (brand editor's sample PDF)
_SAMPLE_FIGURE = {
    "description": "Triangle ABC with DE parallel to BC",
    "marks": [
        {"kind": "line", "points": [[240, 30], [60, 270], [420, 270]], "closed": True},
        {"kind": "line", "points": [[150, 150], [330, 150]], "color": "blue"},
        {"kind": "label", "at": [240, 22], "text": "A", "align": "middle"},
        {"kind": "label", "at": [45, 290], "text": "B", "align": "middle"},
        {"kind": "label", "at": [435, 290], "text": "C", "align": "middle"},
        {"kind": "label", "at": [132, 150], "text": "D", "align": "end"},
        {"kind": "label", "at": [346, 150], "text": "E"},
    ],
}
_SAMPLE = [
    ("Real Numbers", "Which of the following is irrational?\n\nA) $\\sqrt{16}$\nB) $\\dfrac{22}{7}$\nC) $\\sqrt{5}$\nD) $0.\\overline{3}$",
     None, "C) $\\sqrt{5}$", ["$16 = 4^2$, so $\\sqrt{16} = 4$ is rational.", "$5$ is not a perfect square, so $\\sqrt{5}$ is irrational."]),
    ("Real Numbers", "Find the HCF and LCM of $96$ and $404$ by prime factorisation, and check that HCF $\\times$ LCM equals the product of the numbers.",
     None, "HCF $= 4$, LCM $= 9696$", ["$96 = 2^5 \\times 3$ and $404 = 2^2 \\times 101$.", "HCF $= 2^2 = 4$; LCM $= 2^5 \\times 3 \\times 101 = 9696$.", "$4 \\times 9696 = 38784 = 96 \\times 404$."]),
    ("Triangles", "In the figure, $DE \\parallel BC$. If $AD = 3$ cm, $DB = 6$ cm and $AE = 2$ cm, find $EC$.",
     _SAMPLE_FIGURE, "$EC = 4$ cm", ["By the Basic Proportionality Theorem, $\\dfrac{AD}{DB} = \\dfrac{AE}{EC}$.", "$\\dfrac{3}{6} = \\dfrac{2}{EC}$, so $EC = 4$ cm."]),
    ("Triangles", "Explain why two triangles with all three angles equal need not be congruent. Give an example.",
     None, "They are similar, not necessarily congruent.", ["Equal angles fix the shape, not the size.", "Triangles with sides $3, 4, 5$ and $6, 8, 10$ have equal angles but different sizes."]),
]


def sample_worksheet(title: str = "Sample worksheet") -> Worksheet:
    grouped: dict[str, list[tuple]] = {}
    for _ in range(3):  # enough questions to reach a second page
        for heading, *rest in _SAMPLE:
            grouped.setdefault(heading, []).append(rest)
    n, sections = 0, {}
    for heading, rows in grouped.items():
        sections[heading] = []
        for text, figure, answer, steps in rows:
            n += 1
            sections[heading].append(WorksheetQuestion(n=n, text=text, figure=figure, answer=answer, steps=steps))
    return Worksheet(id="sample", title=title, subtitle="CBSE Class 10 · Maths",
                     sections=[WorksheetSection(heading=h, questions=qs) for h, qs in sections.items()])
