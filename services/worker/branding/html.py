"""Worksheet -> HTML (one column, KaTeX) for the three versions. Ported from bitsatgen render/html.py."""
from __future__ import annotations

import os
import re
from pathlib import Path

from jinja2 import Environment, FileSystemLoader, select_autoescape
from markdown_it import MarkdownIt
from mdit_py_plugins.dollarmath import dollarmath_plugin

from . import brand as branding
from .figures import figure_svg
from .models import Worksheet

VARIANTS = {
    "worksheet": "Worksheet",
    "answer_key": "Answer key",
    "solutions": "Worksheet with solutions",
}

TEMPLATE_DIR = Path(__file__).resolve().parent / "templates"
# KaTeX ships with the web app (node_modules), which the worker image already contains.
KATEX_DIR = Path(os.environ.get("KATEX_DIR") or Path(__file__).resolve().parents[3] / "node_modules" / "katex" / "dist")

_md = MarkdownIt("commonmark", {"html": False, "breaks": True}).enable("table").use(dollarmath_plugin, double_inline=True)
_env = Environment(loader=FileSystemLoader(str(TEMPLATE_DIR)), autoescape=select_autoescape(["html", "j2"]))

_MATH_SPLIT = re.compile(r"(\$\$.*?\$\$|\$[^$]*\$)", re.S)
_OPTION = re.compile(r"(?m)^[ \t]*[A-D][).][ \t]+\S")


def _escape_stars(text: str) -> str:
    """Markdown clean-up shared by the HTML and DOCX renderers (outside math only):
    - a lone '*' between operands is multiplication, not emphasis ('**bold**' is kept);
    - a literal backslash-n left by double-escaped JSON is a line break;
    - a line starting 'N.' keeps its own number (markdown would renumber '1. ... 6.' into '1. 2.')."""
    parts = _MATH_SPLIT.split(text)
    for i in range(0, len(parts), 2):  # even indices are outside math
        parts[i] = re.sub(r"(?<=[\w)\]])\s*(?<!\*)\*(?!\*)\s*(?=[\w(\[])", " × ", parts[i])
        parts[i] = re.sub(r"\\\\[ \t]*(\n|$)", "\n", parts[i])  # LaTeX-style line breaks outside math
        parts[i] = parts[i].replace("\\n", "\n")
        parts[i] = re.sub(r"(?m)^([ \t]*\d{1,2})\.(?=[ \t])", r"\1\\.", parts[i])
    return "".join(parts)


def md(text: str | None, inline: bool = False) -> str:
    """Markdown + $math$ -> HTML. Raw HTML in the source is escaped, not rendered."""
    if not text:
        return ""
    text = _escape_stars(text)
    return _md.renderInline(text) if inline else _md.render(text)


def is_choice(text: str) -> bool:
    """A multiple-choice question: its options are lines 'A) …' to 'D) …' (apps/web/lib/exerciseDraft.ts)."""
    return len(_OPTION.findall(text)) >= 4


def build_context(paper: Worksheet, variant: str, katex_base: str | None = None) -> dict:
    sections = []
    for s in paper.sections:
        items = []
        for q in s.questions:
            items.append({
                "n": q.n,
                "text": md(q.text),
                "figure": figure_svg(q.figure),
                "answer": md(q.answer, inline=True) if q.answer else "",
                "steps": [md(step, inline=True) for step in q.steps],
                "lines": 0 if is_choice(q.text) else 5,
            })
        sections.append({"heading": s.heading, "questions": items})
    ctx = branding.make_ctx(paper, VARIANTS[variant])
    b = paper.brand
    screen = katex_base is not None  # browser preview: print header/footer templates don't show on screen
    return {
        "paper": paper,
        "brand": {
            "masthead": branding.masthead_html(b),
            # print: stamped onto every PDF page afterwards (pdf.py); a fixed layer only repeats on screen
            "watermark": branding.watermark_svg(b) if screen else "",
            "header": branding.band_html(b.header if b else branding.PLAIN_HEADER, b, ctx, False, "header") if screen else "",
            "footer": branding.band_html(b.footer if b else branding.PLAIN_FOOTER, b, ctx, False, "footer") if screen else "",
        },
        "variant": variant,
        "variant_title": VARIANTS[variant],
        "sections": sections,
        "show_headings": len(sections) > 1 or any(s["heading"] for s in sections),
        "date": ctx.date,
        "katex": katex_base or KATEX_DIR.as_uri(),
    }


def render_html(paper: Worksheet, variant: str, katex_base: str | None = None) -> str:
    tpl = _env.get_template("worksheet.html.j2")
    return tpl.render(**build_context(paper, variant, katex_base))
