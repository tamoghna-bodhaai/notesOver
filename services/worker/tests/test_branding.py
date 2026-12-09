"""School branding: templates, HTML/PDF header-footer-watermark, DOCX header/footer/masthead, worksheet layout.
Ported from bitsatgen backend/tests/test_branding.py."""
from __future__ import annotations

import asyncio
import base64
import json
import subprocess
import sys
import zipfile
from pathlib import Path

import pytest
from pydantic import ValidationError

from branding import brand as branding
from branding.docx import write_docx
from branding.figures import figure_svg
from branding.html import is_choice, render_html
from branding.models import Band, Brand, Watermark, Worksheet, WorksheetQuestion, WorksheetSection

LOGO_SVG = ('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" rx="12" '
            'fill="#334155"/></svg>')
LOGO = "data:image/svg+xml;base64," + base64.b64encode(LOGO_SVG.encode()).decode()
WORKER = Path(__file__).resolve().parents[1]


def make_brand(template: str = "classic_center", **kw) -> Brand:
    t = branding.TEMPLATES[template]
    fields = dict(name="Test", institute="Vidya School", tagline="Session 2026-27", logo=LOGO, template=template,
                  masthead=t["masthead"], header=Band(**t["header"]), footer=Band(**t["footer"]),
                  watermark=Watermark(**t["watermark"]), accent="#334155")
    fields.update(kw)
    return Brand(**fields)


def sample(brand: Brand | None):
    p = branding.sample_worksheet("Practice Set 4")
    p.brand = brand
    return p


def test_catalogue_is_shared_with_the_web_app():
    data = json.loads(branding.CATALOGUE_PATH.read_text())
    assert [t["id"] for t in data["templates"]] == list(branding.TEMPLATES)
    assert branding.SLOT_LABELS["paper_title"] == "Worksheet title"


@pytest.mark.parametrize("tid", list(branding.TEMPLATES))
def test_every_template_lays_out_header_and_footer(tid):
    b = make_brand(tid)
    head, foot, margins = branding.pdf_layout(b, branding.make_ctx(sample(b), "Worksheet"))
    for band, tpl in ((b.header, head), (b.footer, foot)):
        if band.empty:
            assert tpl == "<div></div>"
        if "page" in band.slots():
            assert 'class="pageNumber"' in tpl and 'class="totalPages"' in tpl
        if "institute" in band.slots() or "logo_institute" in band.slots():
            assert "Vidya School" in tpl
    assert float(margins["top"].rstrip("mm")) >= 12


def test_unbranded_pdf_footer():
    p = sample(None)
    head, foot, margins = branding.pdf_layout(None, branding.make_ctx(p, "Answer key"))
    assert head == "<div></div>"
    assert "Practice Set 4" in foot and "pageNumber" in foot
    assert margins == {"top": "12mm", "bottom": "14mm", "left": "11mm", "right": "11mm"}


def test_custom_text_and_names_are_escaped():
    b = make_brand("split_band", institute="A&B <School>",
                   footer=Band(left="custom", right="page", custom_text="<script>x</script>"))
    _, foot, _ = branding.pdf_layout(b, branding.make_ctx(sample(b), "Worksheet"))
    assert "<script>" not in foot and "&lt;script&gt;" in foot
    assert "A&amp;B &lt;School&gt;" in branding.masthead_html(make_brand(institute="A&B <School>"))


def test_brand_rejects_bad_logo_and_colour():
    with pytest.raises(ValidationError):
        make_brand(logo="data:text/html;base64,PHNjcmlwdD4=")
    with pytest.raises(ValidationError):
        make_brand(accent="red")


def test_watermark_svg_variants():
    text = branding.watermark_svg(make_brand(watermark=Watermark(kind="text", text="CONFIDENTIAL")))
    assert "CONFIDENTIAL" in text and "rotate(-45" in text and 'opacity="0.080"' in text
    tiled = branding.watermark_svg(make_brand(watermark=Watermark(kind="text", placement="tiled")))
    assert tiled.count("<text") == 15
    assert "<image" in branding.watermark_svg(make_brand(watermark=Watermark(kind="logo")))
    assert branding.watermark_svg(make_brand(logo=None, watermark=Watermark(kind="logo"))) == ""
    assert branding.watermark_svg(None) == ""


def test_html_masthead_and_screen_bands():
    b = make_brand("letterhead_left", watermark=Watermark(kind="text", text="DRAFT"))
    html = render_html(sample(b), "worksheet")
    assert 'class="bm bm-logo_left"' in html and "Vidya School" in html
    assert "DRAFT" not in html  # print: the watermark is stamped onto the PDF, not the page
    preview = render_html(sample(b), "worksheet", katex_base="/static/katex")
    assert "DRAFT" in preview and "brand-header" in preview and "brand-footer" in preview
    plain = render_html(sample(None), "worksheet")
    assert "<div class=\"bm " not in plain and "<div class=\"brand-band" not in plain


def test_worksheet_versions_and_options():
    sheet = sample(None)
    sheet.sections[0].questions[1].answer = None  # an unsolved question
    sheet.sections[0].questions[1].steps = []
    ws = render_html(sheet, "worksheet")
    assert 'class="student"' in ws and "Answer:" not in ws and 'class="lines"' not in ws
    sheet.answer_space = True
    assert 'class="lines"' in render_html(sheet, "worksheet")
    key = render_html(sheet, "answer_key")
    assert "Not solved yet" in key and 'class="student"' not in key and "Answer key" in key
    sol = render_html(sheet, "solutions")
    assert "Solution not ready yet." in sol and "Basic Proportionality Theorem" in sol
    sheet.student_line = False
    assert 'class="student"' not in render_html(sheet, "worksheet")


def test_question_html_is_escaped_and_choice_detected():
    q = WorksheetQuestion(n=1, text="Is <b>this</b> bold?\n\nA) yes\nB) no\nC) maybe\nD) $x^2$")
    sheet = Worksheet(title="T", sections=[WorksheetSection(questions=[q])])
    html = render_html(sheet, "worksheet")
    assert "&lt;b&gt;this&lt;/b&gt;" in html and '<span class="math inline">x^2</span>' in html
    assert is_choice(q.text) and not is_choice("Explain why.")


def test_figure_svg():
    svg = figure_svg(branding._SAMPLE_FIGURE)
    assert svg.startswith("<svg") and "<polygon" in svg and svg.count("<text") == 10  # halo + text per label
    assert figure_svg(None) == "" and figure_svg({"marks": [{"kind": "line", "points": "bad"}]}) == ""
    assert "&lt;x&gt;" in figure_svg({"description": "d", "marks": [{"kind": "label", "at": [1, 2], "text": "<x>"},
                                                                  {"kind": "ellipse", "center": [5, 5], "rx": 3, "ry": 3}]})


def _docx_parts(path):
    with zipfile.ZipFile(path) as z:
        names = z.namelist()
        read = lambda prefix: "".join(z.read(n).decode() for n in names if n.startswith(prefix))  # noqa: E731
        return read("word/document.xml"), read("word/header"), read("word/footer"), [n for n in names if n.startswith("word/media/")]


def test_solutions_export_includes_steps_without_a_separate_answer(tmp_path):
    sheet = sample(make_brand())
    question = sheet.sections[0].questions[0]
    question.answer = None
    question.steps = ["Subtract two from both sides."]
    assert "Subtract two from both sides." in render_html(sheet, "solutions")
    path = tmp_path / "steps.docx"
    write_docx(sheet, "solutions", path)
    doc, _, _, _ = _docx_parts(path)
    assert "Subtract two from both sides." in doc


def test_docx_branding(tmp_path):
    b = make_brand("split_band", watermark=Watermark(kind="text", text="DRAFT"))
    write_docx(sample(b), "worksheet", tmp_path / "q.docx")
    doc, head, foot, media = _docx_parts(tmp_path / "q.docx")
    assert "Vidya School" in head and "Worksheet" in head
    assert 'behindDoc="1"' in head
    assert 'w:instr="PAGE"' in foot and "For classroom use only" in foot
    assert "<m:oMath" in doc  # equations are native Word math
    assert media  # the figure is embedded
    assert "Roll no." in doc


def test_docx_masthead_answer_space_and_unbranded_footer(tmp_path):
    write_docx(sample(make_brand("letterhead_right")), "answer_key", tmp_path / "a.docx")
    doc, _, _, _ = _docx_parts(tmp_path / "a.docx")
    assert doc.index("Vidya School") < doc.index("Practice Set 4")  # masthead before the title
    assert "<w:tbl>" in doc and "Answer key" in doc
    sheet = sample(None)
    sheet.answer_space = True
    write_docx(sheet, "worksheet", tmp_path / "p.docx")
    doc, head, foot, _ = _docx_parts(tmp_path / "p.docx")
    assert "Practice Set 4" in foot and 'w:instr="NUMPAGES"' in foot
    assert "behindDoc" not in head
    assert "ANSWERLINESMARK" not in doc and doc.count('w:color="9A9A9A"') >= 5


def test_pdf_brand_prints_on_every_page(tmp_path):
    import pymupdf

    sheet = sample(make_brand("classic_center", watermark=Watermark(kind="text", text="WATERMARKED")))
    req = tmp_path / "req.json"
    req.write_text(json.dumps({"worksheet": json.loads(sheet.model_dump_json()), "variant": "solutions", "format": "pdf"}))
    r = subprocess.run([sys.executable, "export.py", str(req), "--out", str(tmp_path / "o")], cwd=WORKER,
                       capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    assert json.loads((tmp_path / "o" / "result.json").read_text())["katex_errors"] == 0
    doc = pymupdf.open(tmp_path / "o" / "out.pdf")
    assert len(doc) >= 2
    for page in doc:
        text = page.get_text()
        assert "Vidya School" in text and "WATERMARKED" in text


def test_export_cli_rejects_bad_request(tmp_path):
    req = tmp_path / "req.json"
    req.write_text(json.dumps({"worksheet": {"title": "", "sections": []}, "format": "pdf"}))
    r = subprocess.run([sys.executable, "export.py", str(req), "--out", str(tmp_path / "o")], cwd=WORKER,
                       capture_output=True, text=True)
    assert r.returncode == 1 and "Invalid export request" in r.stderr


def test_second_line_slots():
    b = make_brand("split_band", header=Band(left="logo_institute_tagline", center="tagline", right="institute_tagline"))
    ctx = branding.make_ctx(sample(b), "Worksheet")
    head, _, margins = branding.pdf_layout(b, ctx)
    assert head.count("Session 2026-27") == 3 and head.count("Vidya School") == 2 and "<img" in head
    assert margins["top"] == "21mm"  # logo slot makes the band taller
    no_tag = make_brand(tagline="")
    assert branding.slot_html("tagline", no_tag, b.header, ctx, True) == ""
    assert "&middot;" not in branding.slot_html("institute_tagline", no_tag, b.header, ctx, True)
