"""Crop figures from the original upload inside the renderer's work directory."""
from math import ceil, floor

import numpy as np
from PIL import Image, ImageOps

from manim_kit import Group, ImageMobject, fit


MAX_FIGURE_PIXELS = 1600


def crop_raster(source, crops):
    with Image.open(source, formats=("PNG", "JPEG", "WEBP", "GIF")) as original:
        if original.width * original.height > 40_000_000:
            raise ValueError("The source image is too large to crop.")
        with ImageOps.exif_transpose(original) as image:
            for crop in crops:
                left, top, right, bottom = crop["box"]
                region = image.crop((
                    floor(image.width * left / 1000), floor(image.height * top / 1000),
                    ceil(image.width * right / 1000), ceil(image.height * bottom / 1000),
                )).convert("RGBA")
                region.thumbnail((MAX_FIGURE_PIXELS, MAX_FIGURE_PIXELS), Image.Resampling.LANCZOS)
                yield np.asarray(region)


def crop_pdf(source, crops):
    import pymupdf

    with pymupdf.open(source, filetype="pdf") as document:
        for crop in crops:
            page = document[crop["page"] - 1]
            left, top, right, bottom = crop["box"]
            region = pymupdf.Rect(
                page.rect.width * left / 1000, page.rect.height * top / 1000,
                page.rect.width * right / 1000, page.rect.height * bottom / 1000,
            )
            scale = min(3, MAX_FIGURE_PIXELS / max(region.width, region.height))
            pixmap = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), clip=region, annots=False)
            yield np.frombuffer(pixmap.samples, dtype=np.uint8).reshape(pixmap.height, pixmap.width, 3)


def source_figure_panel(kind, crops):
    crop = crop_pdf if kind == "pdf" else crop_raster
    columns = 1 if len(crops) < 3 else 2
    cell_width, cell_height = (4.5, 4.6) if columns == 1 else (2.15, 2.15)
    if len(crops) == 2:
        cell_height = 2.15
    images = []
    for pixels in crop("intro-source", crops):
        figure = ImageMobject(pixels)
        figure.scale_to_fit_width(cell_width)
        images.append(fit(figure, cell_width, cell_height))
    return Group(*images).arrange_in_grid(cols=columns, buff=0.2)
