"""Render bounded JPEG references from normalized textbook regions."""
import base64
import io
import json
import sys
from pathlib import Path

import pymupdf
from PIL import Image, ImageOps


def crop(source, regions, pdf):
    with (pymupdf.open(source, filetype="pdf") if pdf else Image.open(source, formats=("PNG", "JPEG", "WEBP"))) as original:
        if not pdf:
            if original.width * original.height > 40_000_000:
                raise ValueError("Image too large")
            image = ImageOps.exif_transpose(original)
        results = []
        for region in regions:
            x, y, r, b = [n / 1000 for n in region["box"]]
            if pdf:
                page = original[region["page"] - 1]
                w, h = page.rect.width, page.rect.height
                rect = pymupdf.Rect(x*w, y*h, r*w, b*h)
                zoom = min(3, 1024 / max(rect.width, rect.height))
                pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), clip=rect, annots=False)
                part = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
            else:
                w, h = image.size
                part = image.crop((x*w, y*h, r*w, b*h))
                part.thumbnail((1024, 1024))
            data = io.BytesIO()
            part.convert("RGB").save(data, format="JPEG", quality=84)
            results.append(base64.b64encode(data.getvalue()).decode("ascii"))
        return results


if __name__ == "__main__":
    source, request = map(Path, sys.argv[1:])
    request.write_text(json.dumps(crop(source, json.loads(request.read_text()), source.suffix == ".pdf")))
