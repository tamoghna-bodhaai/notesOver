"""3b1b-style helpers shared by generated scenes."""
import shutil, subprocess
from pathlib import Path
from manim import *  # noqa
import manim.utils.tex_file_writing as _tfw
from manim.utils.tex import TexTemplate

# dvisvgm is absent on this machine: compile with pdflatex and convert via pdftocairo.
if shutil.which("dvisvgm") is None:
    def _convert_to_svg(dvi_file: Path, extension: str, page: int = 1) -> Path:
        out = dvi_file.with_suffix(".svg")
        if not out.exists():
            subprocess.run(["pdftocairo", "-svg", "-f", str(page), "-l", str(page),
                            str(dvi_file.with_suffix(".pdf")), str(out)], check=True,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return out
    _tfw.convert_to_svg = _convert_to_svg
    _t = TexTemplate(tex_compiler="pdflatex", output_format=".pdf")
    config.tex_template = _t

config.background_color = "#0f1117"
BLUE_3B, YELLOW_3B, TEAL_3B, RED_3B = "#58C4DD", "#FFFF00", "#5CD0B3", "#FC6255"


# ---- shared look, so every scene of a video draws the same kind of plot ----
# Type scale (3b1b keeps sizes consistent: never scale text UP to fill space)
FS_TITLE, FS_BODY, FS_SMALL, FS_LABEL = 40, 36, 28, 30
SAFE_W, SAFE_H = 12.6, 6.8   # usable region: x in [-6.3, 6.3], y in [-3.4, 3.4]


def _organize_matrix_entries(self, matrix):
    """Space matrix cells using their rendered dimensions, including tall fractions."""
    widths = [max(row[j].width for row in matrix) for j in range(len(matrix[0]))]
    heights = [max(cell.height for cell in row) for row in matrix]
    xs, ys = [0.0], [0.0]
    for left, right in zip(widths, widths[1:]):
        xs.append(xs[-1] + max(self.h_buff, (left + right) / 2 + 0.2))
    for top, bottom in zip(heights, heights[1:]):
        ys.append(ys[-1] - max(self.v_buff, (top + bottom) / 2 + 0.15))
    for i, row in enumerate(matrix):
        for j, cell in enumerate(row):
            cell.move_to(xs[j] * RIGHT + ys[i] * UP)
    return self


# Matrix, DecimalMatrix, IntegerMatrix and MobjectMatrix share this implementation.
Matrix._organize_mob_matrix = _organize_matrix_entries


def title_text(s: str) -> Text:
    """Scene title, fixed size and position (top edge)."""
    return fit(Text(s, font_size=FS_TITLE, weight=MEDIUM), SAFE_W).to_edge(UP, buff=0.35)


def fit(m: Mobject, max_w: float = SAFE_W, max_h: float = SAFE_H) -> Mobject:
    """Shrink-only: scale m down so it fits max_w x max_h. Never enlarges (keeps type sizes uniform)."""
    k = min(1.0, max_w / max(m.width, 1e-6), max_h / max(m.height, 1e-6))
    return m.scale(k) if k < 1 else m


def layout_content(*blocks, title=None, direction=RIGHT, buff=0.5) -> VGroup:
    """Place complete blocks below the title before animating them, keeping their internal geometry."""
    bottom, top = -SAFE_H / 2, SAFE_H / 2
    if title is not None:
        top = min(top, title.get_bottom()[1] - 0.3)
    if top <= bottom:
        raise ValueError("The title leaves no room for content. Shorten the title.")
    group = VGroup(*blocks).arrange(direction, buff=buff)
    return fit(group, SAFE_W, top - bottom).move_to(UP * ((top + bottom) / 2))


def card(content: Mobject, color=BLUE_3B, pad: float = 0.25, min_w: float = 0) -> VGroup:
    """Rounded box sized to its content (not the other way round). Returns VGroup(box, content)."""
    box = SurroundingRectangle(content, buff=pad, corner_radius=0.12, color=color, stroke_width=2)
    box.set_fill(color, opacity=0.08)
    if box.width < min_w: box.stretch_to_fit_width(min_w).move_to(content)
    return VGroup(box, content)


def stack(*mobs, direction=DOWN, buff: float = 0.35, aligned_edge=LEFT, max_w: float = SAFE_W, max_h: float = SAFE_H) -> VGroup:
    """Arrange mobjects and shrink the whole group (uniformly) to fit."""
    return fit(VGroup(*mobs).arrange(direction, buff=buff, aligned_edge=aligned_edge), max_w, max_h)


def grid(*mobs, cols: int = 2, buff=(0.4, 0.3), max_w: float = SAFE_W, max_h: float = SAFE_H) -> VGroup:
    """Uniform grid of items (e.g. cards); whole grid shrinks together so all items keep the same scale."""
    cards = [m for m in mobs if isinstance(m, VGroup) and len(m) == 2 and isinstance(m[0], SurroundingRectangle)]
    if len(cards) == len(mobs) and mobs:  # equal-size cards, content left-aligned inside
        w, h = max(c[0].width for c in cards), max(c[0].height for c in cards)
        for c in cards:
            c[0].stretch_to_fit_width(w).stretch_to_fit_height(h).move_to(c[1])
            c[1].align_to(c[0], LEFT).shift(RIGHT * 0.25)
    return fit(VGroup(*mobs).arrange_in_grid(cols=cols, buff=buff, cell_alignment=ORIGIN), max_w, max_h)


def _nice_step(span: float) -> float:
    raw = span / 4
    mag = 10 ** np.floor(np.log10(raw))
    return float(min((m * mag for m in (1, 2, 2.5, 5, 10) if m * mag >= raw), default=10 * mag))


def graph_axes(x_range, y_range=None, f=None, x_label: str = "x", y_label: str = "y",
               width: float = 7, height: float = 4.5, pi_ticks: bool = False):
    """Axes covering EXACTLY the domain you plot on (negative values fine). x_range=(xmin, xmax[, step]).
    Give y_range=(ymin, ymax[, step]) or pass f to auto-fit y to the curve. Returns (axes, labels)."""
    x0, x1 = x_range[0], x_range[1]
    xs = x_range[2] if len(x_range) > 2 else (np.pi / 4 if pi_ticks else _nice_step(x1 - x0))
    if y_range is None:
        ys_ = [f(t) for t in np.linspace(x0, x1, 200)] if f else [0, 1]
        lo, hi = min(min(ys_), 0), max(max(ys_), 0)
        pad = 0.1 * (hi - lo or 1); y_range = (lo - pad if lo < 0 else 0, hi + pad)
    y0, y1 = y_range[0], y_range[1]
    ys = y_range[2] if len(y_range) > 2 else _nice_step(y1 - y0)
    ax = Axes(x_range=[x0, x1, xs], y_range=[y0, y1, ys], x_length=width, y_length=height,
              axis_config={"color": GREY_B, "include_numbers": not pi_ticks, "font_size": 22,
                           "tip_width": 0.16, "tip_height": 0.16, "include_tip": True},
              y_axis_config={"include_numbers": True})
    if pi_ticks:
        from fractions import Fraction
        labels = {}
        for k in range(int(np.ceil(x0 / xs - 1e-9)), int(np.floor(x1 / xs + 1e-9)) + 1):
            if k == 0: continue
            fr = Fraction(k * xs / np.pi).limit_denominator(12)
            n, d = fr.numerator, fr.denominator
            sgn = "-" if n < 0 else ""; n = abs(n)
            num = r"\pi" if n == 1 else rf"{n}\pi"
            labels[k * xs] = MathTex(sgn + (num if d == 1 else rf"\frac{{{num}}}{{{d}}}"), font_size=24)
        ax.x_axis.add_labels(labels)
    lab = ax.get_axis_labels(MathTex(x_label, font_size=28), MathTex(y_label, font_size=28))
    return ax, lab


def pv_axes(x_max: float, y_max: float, x_step: float = 1, y_step: float = 100,
            x_label: str = r"V\ (\mathrm{L})", y_label: str = r"P\ (\mathrm{kPa})", width: float = 6.5, height: float = 4.5,
            x_min: float = 0, y_min: float = 0):
    """P-V style axes starting at 0 (pass x_min/y_min for negatives). For function plots prefer graph_axes."""
    return graph_axes((x_min, x_max, x_step), (y_min, y_max, y_step), x_label=x_label, y_label=y_label,
                      width=width, height=height)


def plot(ax: Axes, f, x0: float = None, x1: float = None, color=BLUE_3B, **kw) -> VMobject:
    """Curve of f on the axes; clipped to the axes' x-range and y-range so it can never stray off the plot."""
    xr, yr = ax.x_range, ax.y_range
    start = xr[0] if x0 is None else max(x0, xr[0])
    end = xr[1] if x1 is None else min(x1, xr[1])

    def visible(x):
        try:
            y = float(f(x))
            return np.isfinite(y) and yr[0] <= y <= yr[1]
        except (ArithmeticError, ValueError):
            return False

    def boundary(inside, outside):
        for _ in range(24):
            mid = (inside + outside) / 2
            if visible(mid): inside = mid
            else: outside = mid
        return inside

    curve = VMobject(color=color)
    curve.underlying_function = f
    if start >= end: return curve
    samples = np.linspace(start, end, 513)
    before = visible(start)
    entry = start if before else None
    intervals = []
    for previous, x in zip(samples, samples[1:]):
        current = visible(x)
        if current and not before:
            entry = boundary(x, previous)
        if before and not current:
            intervals.append((entry, boundary(previous, x)))
        before = current
    if before:
        intervals.append((entry, end))
    first = True
    for lo, hi in intervals:
        if hi <= lo: continue
        piece = ax.plot(f, x_range=[lo, hi, (hi - lo) / 128], color=color, **kw)
        if first:
            curve = piece
            first = False
        else:
            curve.append_vectorized_mobject(piece)
    return curve


def direction_arrow(curve: VMobject, alpha: float = 0.55, color=None) -> Triangle:
    """Arrowhead showing travel direction on any curve/line (curves have no add_tip)."""
    p, q = curve.point_from_proportion(alpha), curve.point_from_proportion(min(alpha + 0.01, 1))
    tri = Triangle(fill_opacity=1, stroke_width=0, color=color or curve.get_color()).scale(0.1)
    tri.rotate(angle_of_vector(q - p) - PI / 2).move_to(p)
    return tri


def path_between(ax: Axes, f, x0: float, x1: float, color) -> VMobject:
    """Curve y=f(x) drawn from x0 to x1 in that direction (x1 may be < x0)."""
    c = plot(ax, f, min(x0, x1), max(x0, x1), color)
    return c.reverse_points() if x1 < x0 else c


# ---- guards against common LLM-codegen failures ----
import re as _re
import manim as _m
import manim.mobject.text.tex_mobject as _texmod

_orig_interp = _m.interpolate_color
def interpolate_color(color1, color2, alpha):
    """Accepts hex strings / names as well as ManimColor."""
    return _orig_interp(ManimColor(color1), ManimColor(color2), alpha)
_m.interpolate_color = interpolate_color

_CTRL_END = _re.compile(r"\\[A-Za-z]+$")
# implicit string concatenation (r"\qquad" r"A_2") fuses into "\qquadA_2"
_GLUED = _re.compile(r"\\(qquad|quad|cdot|times|Longrightarrow|Rightarrow|implies|approx|neq|pm|propto)(?=[A-Za-z])")
def _fix_tex_parts(parts):
    # "\qquad" + "A_2" would fuse into "\qquadA": terminate trailing / glued control words.
    out = []
    for p in parts:
        if isinstance(p, str):
            p = _GLUED.sub(lambda m: m.group(0) + "{}", p)
            if _CTRL_END.search(p): p += "{}"
        out.append(p)
    return tuple(out)

class MathTex(_m.MathTex):
    def __init__(self, *tex_strings, **kw):
        super().__init__(*_fix_tex_parts(tex_strings), **kw)

class Tex(_m.Tex):
    def __init__(self, *tex_strings, **kw):
        super().__init__(*_fix_tex_parts(tex_strings), **kw)

def _print_all_tex_errors(log_file, tex_compiler, tex_file):
    """Manim's own parser crashes with IndexError on some logs; raise the real LaTeX error instead."""
    lines = Path(log_file).read_text(errors="ignore").splitlines() if Path(log_file).exists() else []
    errs = [" | ".join(lines[i:i + 3]) for i, l in enumerate(lines) if l.startswith("!")][:3]
    src = Path(tex_file).read_text(errors="ignore") if Path(tex_file).exists() else ""
    body = src.split("\\begin{document}")[-1].split("\\end{document}")[0].strip()
    raise ValueError(f"LaTeX failed to compile.\nErrors: {errs or 'unknown'}\nTeX source:\n{body[:800]}")
_tfw.print_all_tex_errors = _print_all_tex_errors


# ---- layout QA: record mobjects left outside the visible frame after each animation ----
import os as _os, json as _json, atexit as _atexit
_issues: list[str] = []
_seen: set[int] = set()
_HW, _TOP, _BOT = 6.8, 3.95, -3.5   # safe area: player controls cover the bottom edge

def _check(scene, where):
    for m in scene.mobjects:
        fam = [sm for sm in m.get_family() if isinstance(sm, VMobject) and sm.has_points()]
        if fam and all(sm.get_fill_opacity() == 0 and sm.get_stroke_opacity() == 0 for sm in fam): continue
        if m.width == 0 and m.height == 0: continue
        l, r, b, t = m.get_left()[0], m.get_right()[0], m.get_bottom()[1], m.get_top()[1]
        if (l < -_HW or r > _HW or b < _BOT or t > _TOP) and id(m) not in _seen:
            _seen.add(id(m))
            msg = f"{type(m).__name__} at {where} extends outside the frame (x {l:.2f}..{r:.2f}, y {b:.2f}..{t:.2f}; safe area is x -6.8..6.8, y -3.5..3.95)"
            _issues.append(msg)

def _texts(m, out):
    if isinstance(m, (_m.MathTex, _m.Tex, _m.Text, _m.MarkupText, _m.DecimalNumber, _m.Integer)):
        out.append(m); return out
    for sm in m.submobjects: _texts(sm, out)
    return out

def _visible(m):
    fam = [sm for sm in m.get_family() if isinstance(sm, VMobject) and sm.has_points()]
    return fam and any(sm.get_fill_opacity() > 0.05 or sm.get_stroke_opacity() > 0.05 for sm in fam)

def _check_overlap(scene, where):
    for root in scene.mobjects:
        for matrix in (m for m in root.get_family() if isinstance(m, Matrix)):
            entries = [entry for entry in matrix.get_entries() if _visible(entry)]
            for a, p in enumerate(entries):
                for q in entries[a + 1:]:
                    w = min(p.get_right()[0], q.get_right()[0]) - max(p.get_left()[0], q.get_left()[0])
                    h = min(p.get_top()[1], q.get_top()[1]) - max(p.get_bottom()[1], q.get_bottom()[1])
                    if w > 0 and h > 0:
                        key = ("matrix", id(p), id(q))
                        if key not in _seen:
                            _seen.add(key)
                            _issues.append(f"at {where}: matrix entries overlap; increase spacing between cells")
    items = [(i, t) for i, m in enumerate(scene.mobjects) for t in _texts(m, []) if _visible(t)]
    for a in range(len(items)):
        for b in range(a + 1, len(items)):
            (i, p), (j, q) = items[a], items[b]
            if i == j: continue  # parts of the same equation/group
            w = min(p.get_right()[0], q.get_right()[0]) - max(p.get_left()[0], q.get_left()[0])
            h = min(p.get_top()[1], q.get_top()[1]) - max(p.get_bottom()[1], q.get_bottom()[1])
            if w <= 0 or h <= 0: continue
            small = min(p.width * p.height, q.width * q.height) or 1
            if w * h / small > 0.15:
                key = ("ov", id(p), id(q))
                if key in _seen: continue
                _seen.add(key)
                name = lambda t: getattr(t, "tex_string", None) or getattr(t, "text", None) or type(t).__name__
                _issues.append(f"at {where}: text '{str(name(p))[:40]}' overlaps '{str(name(q))[:40]}' "
                               f"(centers {p.get_center()[:2].round(2)} and {q.get_center()[:2].round(2)}); move one with next_to/arrange or FadeOut the old one")

_orig_play = Scene.play
_n = [0]
def _play(self, *a, **k):
    out = _orig_play(self, *a, **k); _n[0] += 1
    _check(self, f"animation #{_n[0]}"); _check_overlap(self, f"animation #{_n[0]}")
    return out
Scene.play = _play


class Scene(_m.Scene):
    def wait(self, duration=DEFAULT_WAIT_TIME, stop_condition=None, frozen_frame=None):
        # A computed narration remainder can be exactly zero. Keep one frame so the
        # final reveal still renders and passes through the usual layout checks.
        if duration == 0:
            duration = 1 / config.frame_rate
        return super().wait(duration, stop_condition=stop_condition, frozen_frame=frozen_frame)


@_atexit.register
def _dump():
    path = _os.environ.get("MANIM_KIT_LAYOUT")
    if path: Path(path).write_text(_json.dumps(_issues[:8]))
