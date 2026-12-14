import base64
import io

import pymupdf
from PIL import Image

from book_figures import crop


def test_crop_pdf_uses_requested_page_and_region(tmp_path):
    path = tmp_path / "source.pdf"
    with pymupdf.open() as doc:
        doc.new_page()
        page = doc.new_page(width=200, height=100)
        page.draw_rect((100, 0, 200, 100), color=None, fill=(1, 0, 0))
        doc.save(path)
    result = crop(path, [{"page": 2, "box": [500, 0, 1000, 1000]}], True)
    with Image.open(io.BytesIO(base64.b64decode(result[0]))) as image:
        assert image.width == image.height
        assert image.getpixel((20, 20))[0] > 245
        assert image.getpixel((20, 20))[1] < 10


def test_raster_is_bounded_and_ordered(tmp_path):
    path = tmp_path / "source.image"
    with Image.new("RGB", (3000, 1500), "blue") as image:
        image.paste("red", (0, 0, 1500, 1500))
        image.save(path, format="PNG")
    result = crop(path, [{"box": [500, 0, 1000, 1000]}, {"box": [0, 0, 500, 1000]}], False)
    assert len(result) == 2
    for i, data in enumerate(result):
        with Image.open(io.BytesIO(base64.b64decode(data))) as image:
            assert image.size == (1024, 1024)
            assert image.getpixel((50, 50))[2 if i == 0 else 0] > 245
