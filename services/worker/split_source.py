"""Split a PDF into one file per page, so the reader can send any group of pages to a model.

  split_source.py source.pdf --out DIR [--max-pages N]

Writes DIR/0001.pdf, … and prints {"pages": n}. Over --max-pages nothing is written. A file that can't be
opened prints {"error": "..."} with a message for the teacher and exits 2.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import pymupdf


def split(source: Path, out: Path, max_pages: int | None = None) -> int:
    try:
        doc = pymupdf.open(source, filetype="pdf")
    except Exception as e:
        raise ValueError("This PDF is damaged and couldn't be opened. Export it again and upload that copy.") from e
    with doc:
        if doc.needs_pass:
            raise ValueError("This PDF is password protected. Upload a copy without a password.")
        count = doc.page_count
        if max_pages is not None and count > max_pages:
            return count
        out.mkdir(parents=True, exist_ok=True)
        for n in range(count):
            with pymupdf.open() as page:
                page.insert_pdf(doc, from_page=n, to_page=n)
                page.save(out / f"{n + 1:04d}.pdf", garbage=4, deflate=True)
        return count


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("source", type=Path)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--max-pages", type=int)
    a = ap.parse_args()
    try:
        print(json.dumps({"pages": split(a.source, a.out, a.max_pages)}))
    except ValueError as e:
        print(json.dumps({"error": str(e)}))
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
