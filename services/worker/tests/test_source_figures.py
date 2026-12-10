import pymupdf
from PIL import Image

from manim_kit.source_figures import crop_pdf, crop_raster


def test_raster_crop_uses_source_pixels(tmp_path):
    source = tmp_path / "intro-source"
    with Image.new("RGB", (200, 100), "red") as image:
        image.paste("blue", (100, 0, 200, 100))
        image.save(source, format="PNG")
    [crop] = crop_raster(source, [{"page": 1, "box": [500, 0, 1000, 1000]}])
    assert crop.shape == (100, 100, 4)
    assert (crop == [0, 0, 255, 255]).all()


def test_pdf_crop_uses_the_selected_page_in_display_orientation(tmp_path):
    source = tmp_path / "intro-source"
    with pymupdf.open() as document:
        document.new_page()
        page = document.new_page(width=200, height=100)
        page.draw_rect(pymupdf.Rect(0, 0, 100, 100), color=None, fill=(1, 0, 0))
        page.draw_rect(pymupdf.Rect(100, 0, 200, 100), color=None, fill=(0, 0, 1))
        page.set_rotation(90)
        document.save(source)
    top, bottom = crop_pdf(source, [
        {"page": 2, "box": [0, 0, 1000, 500]},
        {"page": 2, "box": [0, 500, 1000, 1000]},
    ])
    assert (top == [255, 0, 0]).all()
    assert (bottom == [0, 0, 255]).all()
