"""ExerciseFigure JSON -> SVG. Port of apps/web/components/ExerciseDiagram.tsx, for print."""
from __future__ import annotations

from html import escape

W, H = 480, 300  # FIGURE_WIDTH / FIGURE_HEIGHT in apps/web/lib/exerciseFigure.ts
COLORS = {"ink": "#25334a", "blue": "#2456b3", "teal": "#116b61", "orange": "#a04318"}


def _num(v) -> str:
    return f"{float(v):g}"


def figure_svg(figure: dict | None) -> str:
    """'' when there is no usable figure; a malformed mark is skipped rather than failing the worksheet."""
    if not figure or not isinstance(figure.get("marks"), list):
        return ""
    els: list[str] = []
    defs: list[str] = []
    for i, m in enumerate(figure["marks"]):
        try:
            kind = m["kind"]
            if kind == "label":
                x, y = m["at"]
                anchor = m.get("align") or "start"
                # A white halo, then the text: two elements, since cairosvg (Word figures) ignores paint-order.
                attrs = (f'x="{_num(x)}" y="{_num(y)}" text-anchor="{escape(anchor)}" font-size="17" '
                         f'font-family="DejaVu Sans, Arial, sans-serif"')
                label = escape(str(m["text"]))
                els.append(f'<text {attrs} fill="white" stroke="white" stroke-width="3" stroke-linejoin="round">{label}</text>'
                           f'<text {attrs} fill="{COLORS["ink"]}">{label}</text>')
                continue
            stroke = COLORS.get(m.get("color") or "ink", COLORS["ink"])
            fill = f'{stroke}22' if m.get("fill") else "none"
            if kind == "ellipse":
                cx, cy = m["center"]
                els.append(f'<ellipse cx="{_num(cx)}" cy="{_num(cy)}" rx="{_num(m["rx"])}" ry="{_num(m["ry"])}" '
                           f'fill="{fill}" stroke="{stroke}" stroke-width="2"/>')
                continue
            if kind != "line":
                continue
            pts = " ".join(f"{_num(x)},{_num(y)}" for x, y in m["points"])
            dash = ' stroke-dasharray="6 4"' if m.get("dashed") else ""
            common = f'points="{pts}" stroke="{stroke}" stroke-width="2" stroke-linejoin="round"{dash}'
            if m.get("closed"):
                els.append(f'<polygon {common} fill="{fill}"/>')
                continue
            marker = ""
            if m.get("arrow"):
                mid = f"arrow{i}"
                defs.append(f'<marker id="{mid}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" '
                            f'orient="auto"><path d="M0 0 L8 4 L0 8 Z" fill="{stroke}"/></marker>')
                marker = f' marker-end="url(#{mid})"'
            els.append(f'<polyline {common} fill="none"{marker}/>')
        except (KeyError, TypeError, ValueError):
            continue
    if not els:
        return ""
    title = escape(str(figure.get("description", "")))
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" role="img">'
            f'<title>{title}</title><rect width="{W}" height="{H}" fill="white"/>'
            f'{"<defs>" + "".join(defs) + "</defs>" if defs else ""}{"".join(els)}</svg>')
