"""Brand (an institute's marks on the page) and Worksheet (what gets printed). Mirrors apps/web/lib/brand.ts."""
from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, Field, field_validator

SlotContent = Literal["none", "logo", "institute", "logo_institute", "tagline", "institute_tagline",
                      "logo_institute_tagline", "paper_title", "variant", "custom", "page", "date"]
Masthead = Literal["none", "logo_left", "logo_center", "logo_right", "text_only"]
Variant = Literal["worksheet", "answer_key", "solutions"]
_LOGO = re.compile(r"^data:image/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=\s]+$")
_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
MAX_LOGO_CHARS = 2_000_000  # ~1.5 MB image as base64


class Band(BaseModel):
    """A running header or footer: the three standard alignment positions."""

    left: SlotContent = "none"
    center: SlotContent = "none"
    right: SlotContent = "none"
    custom_text: str = Field("", max_length=120)  # printed by any slot set to "custom"
    rule: bool = True  # hairline between the band and the body

    def slots(self) -> list[SlotContent]:
        return [self.left, self.center, self.right]

    @property
    def empty(self) -> bool:
        return all(s == "none" for s in self.slots())


class Watermark(BaseModel):
    kind: Literal["none", "text", "logo"] = "none"
    text: str = Field("", max_length=60)
    placement: Literal["diagonal", "horizontal", "tiled"] = "diagonal"
    opacity: float = Field(0.08, ge=0.02, le=0.3)
    size: Literal["small", "medium", "large"] = "medium"


class Brand(BaseModel):
    """A school's branding: first-page masthead, running header/footer, watermark."""

    id: str = ""
    name: str = Field(min_length=1, max_length=80)  # label shown in pickers
    institute: str = Field("", max_length=120)
    tagline: str = Field("", max_length=160)  # address, "Session 2026-27", ...
    logo: str | None = None  # data URL
    template: str = "classic_center"
    masthead: Masthead = "logo_center"
    header: Band = Field(default_factory=Band)
    footer: Band = Field(default_factory=Band)
    watermark: Watermark = Field(default_factory=Watermark)
    accent: str = "#111111"
    updated_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

    @field_validator("logo")
    @classmethod
    def _check_logo(cls, v):
        if v in (None, ""):
            return None
        if len(v) > MAX_LOGO_CHARS:
            raise ValueError("logo is larger than 1.5 MB")
        if not _LOGO.match(v):
            raise ValueError("logo must be a PNG, JPEG, WebP or SVG image")
        return v

    @field_validator("accent")
    @classmethod
    def _check_accent(cls, v):
        if not _HEX.match(v):
            raise ValueError("accent must be a colour like #1f2937")
        return v.lower()


class WorksheetQuestion(BaseModel):
    n: int
    text: str = Field(max_length=60_000)
    figure: dict | None = None  # ExerciseFigure JSON (apps/web/lib/exerciseFigure.ts)
    answer: str | None = None  # final answer, when the question has been solved
    steps: list[str] = Field(default_factory=list)  # worked solution


class WorksheetSection(BaseModel):
    heading: str = ""
    questions: list[WorksheetQuestion]


class Worksheet(BaseModel):
    id: str = "worksheet"
    title: str = Field(min_length=1, max_length=200)
    subtitle: str = ""  # e.g. "CBSE Class 10 · Maths · Real Numbers"
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    sections: list[WorksheetSection]
    student_line: bool = True  # Name / Class / Roll no. / Date
    answer_space: bool = False  # ruled lines after each written question (worksheet version only)
    brand: Brand | None = None

    @property
    def questions(self) -> list[WorksheetQuestion]:
        return [q for s in self.sections for q in s.questions]
