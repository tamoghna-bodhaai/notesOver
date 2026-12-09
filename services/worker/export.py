"""Render one branded worksheet file.

  export.py request.json --out DIR

request.json: {"worksheet": Worksheet, "variant": "worksheet"|"answer_key"|"solutions", "format": "pdf"|"docx"}
          or {"sample": true, "brand": Brand, ...}: the built-in sample worksheet in that branding (brand editor preview)
Writes DIR/out.pdf or DIR/out.docx and DIR/result.json ({"katex_errors": n}). Errors go to stderr, exit code 1.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import sys
from pathlib import Path

from pydantic import BaseModel, ValidationError

from branding import brand as branding
from branding.docx import write_docx
from branding.html import VARIANTS, render_html
from branding.models import Brand, Variant, Worksheet
from branding.pdf import PdfJob, html_files_to_pdf


class ExportRequest(BaseModel):
    worksheet: Worksheet | None = None
    sample: bool = False
    brand: Brand | None = None  # with sample
    variant: Variant = "worksheet"
    format: str = "pdf"

    def sheet(self) -> Worksheet:
        if self.sample:
            s = branding.sample_worksheet()
            s.brand = self.brand
            return s
        if not self.worksheet:
            raise ValueError("worksheet is missing")
        return self.worksheet


async def render_pdf(sheet: Worksheet, variant: str, out: Path) -> int:
    html_path = out.with_suffix(".html")
    html_path.write_text(render_html(sheet, variant), encoding="utf-8")
    header, footer, margins = branding.pdf_layout(sheet.brand, branding.make_ctx(sheet, VARIANTS[variant]))
    errors = await html_files_to_pdf([PdfJob(html_path, out, header, footer, margins,
                                             branding.watermark_svg(sheet.brand, branding.logo_png_data_url(sheet.brand)))])
    html_path.unlink(missing_ok=True)
    return errors.get(out.name, 0)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("request")
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    out_dir = Path(a.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    try:
        req = ExportRequest.model_validate_json(Path(a.request).read_text(encoding="utf-8"))
        sheet = req.sheet()
    except (ValidationError, ValueError) as e:
        print(f"Invalid export request: {e}", file=sys.stderr)
        return 1
    if req.format == "docx":
        write_docx(sheet, req.variant, out_dir / "out.docx")
        katex = 0
    elif req.format == "pdf":
        katex = asyncio.run(render_pdf(sheet, req.variant, out_dir / "out.pdf"))
    else:
        print(f"Unknown format {req.format!r}", file=sys.stderr)
        return 1
    (out_dir / "result.json").write_text(json.dumps({"katex_errors": katex}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
