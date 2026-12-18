"""Render worker: the stages the web app currently simulates (voicing -> animating -> finalizing).

Input is exactly what the app produces:
  problem.json  the generation input ({text, answer?, solution?, studyText?})
  script.json   POST /api/script's response                          ({title, scenes:[{idx,title,visual,narration,duration}]})
usage: uv run python pipeline.py <problem.json> <script.json> <voice_reference_audio> [--out runs/<name>] [--quality l|m|h|k]

Every stage caches its output in the run directory, so re-running only redoes what is missing
(delete a file to force that stage again).
"""
import argparse, base64, fcntl, json, math, os, random, re, shutil, subprocess, sys, tempfile, textwrap, threading, time
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from hashlib import file_digest, sha256
from pathlib import Path

import httpx
from dotenv import load_dotenv
from render_sandbox import check_sandbox, render_scene

ROOT = Path(__file__).resolve().parent
VIDEO_LOGO = ROOT / "assets" / "xplain-logo.png"
load_dotenv(ROOT.parents[1] / ".env")
API = "https://openrouter.ai/api/v1"
KEY = os.environ.get("OPENROUTER_API_KEY", "")
CODEGEN_MODEL = os.getenv("CODEGEN_MODEL", "openai/gpt-6-luna")
TTS_MODEL = os.getenv("TTS_MODEL", "bytedance-seed/seed-audio-1-0")
MAX_REPAIRS = 2
PROFILES = {"l": (854, 480, 15), "m": (1280, 720, 30), "h": (1920, 1080, 60), "k": (3840, 2160, 60)}
HDR = {"Authorization": f"Bearer {KEY}"}
# Final quality. 720p30 by default: about a quarter of 1080p60's pixels per second, so the most expensive
# render step is much faster and files stream better on school Wi-Fi. VIDEO_QUALITY=h restores 1080p60.
DEFAULT_QUALITY = os.getenv("VIDEO_QUALITY", "m")
usage = {"llm_calls": 0, "tts_chars": 0, "cost_usd": 0.0}
# Scenes run on threads; this guards progress, usage and the cost ledger.
_state = threading.RLock()
# Live progress for the web app (GET /api/videos/:id reads <run>/progress.json).
progress = {"stage": "voicing", "sub": "", "scenes": [], "error": None, "pid": os.getpid()}
RUN: Path | None = None


def save_progress(**kw):
    with _state:
        progress.update(kw)
        if RUN:
            tmp = RUN / "progress.json.tmp"
            tmp.write_text(json.dumps(progress))
            tmp.replace(RUN / "progress.json")


def scene_status(i, status, **kw):
    with _state:
        progress["scenes"][i].update(status=status, **kw)
        save_progress()


def add_usage(**amounts):
    with _state:
        for k, v in amounts.items(): usage[k] += v


# ---------- render slots: how many Manim/ffmpeg encodes run at once on this machine ----------
def _cpu_count() -> int:
    try:  # container CPU quota (cgroup v2), which os.cpu_count() ignores
        quota, period = Path("/sys/fs/cgroup/cpu.max").read_text().split()[:2]
        if quota != "max": return max(1, int(quota) // int(period))
    except (OSError, ValueError): pass
    try: return len(os.sched_getaffinity(0))
    except AttributeError: return os.cpu_count() or 1


def _memory_bytes() -> int:
    try:
        v = Path("/sys/fs/cgroup/memory.max").read_text().strip()
        if v != "max": return int(v)
    except (OSError, ValueError): pass
    return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES")


RENDER_MEMORY_BYTES = int(float(os.getenv("RENDER_MEMORY_GB", "1.5")) * 2**30)  # rough peak per Manim render


def render_slots() -> int:
    """Shared by every pipeline on the machine: one per core, fewer if memory is the tighter limit."""
    if os.getenv("RENDER_SLOTS"): return max(1, int(os.environ["RENDER_SLOTS"]))
    return max(1, min(_cpu_count(), _memory_bytes() // RENDER_MEMORY_BYTES))


SLOT_DIR = Path(os.getenv("RENDER_SLOT_DIR", Path(tempfile.gettempdir()) / "xplain-render-slots"))
# Narration and scenes per video in parallel. Model calls overlap freely; CPU work waits for a render slot.
SCENE_PARALLEL = max(1, int(os.getenv("SCENE_PARALLEL", "8")))
TTS_PARALLEL = max(1, int(os.getenv("TTS_PARALLEL", "6")))


@contextmanager
def file_slot(directory: Path, capacity):
    """Hold one of capacity() machine-wide slots (lock files). capacity is re-read while waiting; 0 means nobody may
    start yet. Released automatically if the process dies."""
    directory.mkdir(parents=True, exist_ok=True)
    while True:
        for i in range(capacity()):
            f = open(directory / f"slot{i}.lock", "a")
            try:
                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                f.close(); continue
            try:
                yield
            finally:
                fcntl.flock(f, fcntl.LOCK_UN); f.close()
            return
        time.sleep(0.25)


def render_slot():
    """One machine-wide slot for rendering or encoding."""
    n = render_slots()
    return file_slot(SLOT_DIR, lambda: n)


# ---------- OpenRouter slots: how many paid requests every pipeline on this machine has in flight ----------
# OpenRouter holds each running request's estimated cost against a budget shared by the whole account and answers
# 402 in_flight_budget_exhausted when it is full. The budget's size isn't published, so the limit adapts: a budget
# 402 halves it and pauses new requests for Retry-After; each full round of successes raises it by one.
OPENROUTER_PARALLEL = max(1, int(os.getenv("OPENROUTER_PARALLEL", "16")))
# How long one request keeps waiting for budget before the video fails.
OPENROUTER_MAX_WAIT = float(os.getenv("OPENROUTER_MAX_WAIT", "900"))
API_SLOT_DIR = Path(os.getenv("OPENROUTER_SLOT_DIR", Path(tempfile.gettempdir()) / "xplain-openrouter-slots"))


@contextmanager
def api_state():
    """The shared {limit, until, ok}, locked while open and saved on exit."""
    API_SLOT_DIR.mkdir(parents=True, exist_ok=True)
    with open(API_SLOT_DIR / "state.json", "a+") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        f.seek(0)
        try: state = json.loads(f.read())
        except ValueError: state = {"limit": OPENROUTER_PARALLEL, "until": 0, "ok": 0}
        state["limit"] = max(1, min(state["limit"], OPENROUTER_PARALLEL))
        yield state
        f.seek(0); f.truncate(); f.write(json.dumps(state)); f.flush()


def api_capacity() -> int:
    with api_state() as s:
        return 0 if time.time() < s["until"] else s["limit"]


def api_slots_held() -> int:
    held = 0
    for p in API_SLOT_DIR.glob("slot*.lock"):
        with open(p, "a") as f:
            try: fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError: held += 1
    return held


def api_over_budget(wait: float):
    """Call while still holding the slot of the refused request."""
    with api_state() as s:
        now = time.time()
        if now >= s["until"]:  # one cut per pause: the other refusals of the same burst only extend it
            s["limit"] = max(1, min(s["limit"], api_slots_held()) // 2)
            log(f"OpenRouter in-flight budget is full; running {s['limit']} at once after {wait:g}s")
        s.update(until=max(s["until"], now + wait), ok=0)


def api_succeeded():
    with api_state() as s:
        s["ok"] += 1
        if s["ok"] >= s["limit"]:
            s.update(limit=min(s["limit"] + 1, OPENROUTER_PARALLEL), ok=0)


def log(msg): print(f"[pipeline] {msg}", flush=True)


# ---------- cost ledger: <run>/costs.jsonl, one line per paid API call ----------
def ledger(stage, kind, model, cost=None, gen_id=None, **extra):
    e = {"at": time.time(), "stage": stage, "kind": kind, "model": model, "cost": cost, "gen_id": gen_id, **extra}
    if RUN:
        with _state, open(RUN / "costs.jsonl", "a") as f: f.write(json.dumps(e) + "\n")
    log(f"cost: {stage} {model} " + (f"${cost:.5f}" if cost is not None else f"(pending {gen_id})"))


def resolve_costs(tries=6):
    """TTS responses carry no cost; look it up by generation id (available a few seconds later)."""
    f = RUN / "costs.jsonl" if RUN else None
    if not f or not f.exists(): return
    for attempt in range(tries):
        rows = [json.loads(l) for l in f.read_text().splitlines() if l.strip()]
        pending = [r for r in rows if r.get("cost") is None and r.get("gen_id")]
        if not pending: return
        for r in pending:
            try:
                d = httpx.get(f"{API}/generation", params={"id": r["gen_id"]}, headers=HDR, timeout=20).json().get("data") or {}
                c = d.get("total_cost", d.get("usage"))
                if c is not None: r["cost"] = float(c)
            except Exception: pass
        f.write_text("".join(json.dumps(r) + "\n" for r in rows))
        if all(r.get("cost") is not None or not r.get("gen_id") for r in rows): return
        time.sleep(3)


def chat(model, messages, max_tokens=8000, stage="llm", scene=None):
    body = {"model": model, "messages": messages, "max_tokens": max_tokens, "usage": {"include": True}}
    label = f"Scene {scene[1:]}" if scene else "Animation"
    for attempt in range(2):
        r = post_with_retry(f"{API}/chat/completions", json=body, timeout=300)
        if not r.is_success: raise provider_error(f"{label}: writing the animation", r)
        response = r.json()
        metrics = response.get("usage") or {}
        cost = float(metrics.get("cost") or 0)
        add_usage(llm_calls=1, cost_usd=cost)
        ledger(stage, "llm", model, cost, response.get("id"), scene=scene,
               tokens_in=metrics.get("prompt_tokens"), tokens_out=metrics.get("completion_tokens"))

        choices = response.get("choices") or []
        choice = (choices[0] or {}) if choices else {}
        message = choice.get("message") or {}
        finish = choice.get("finish_reason")
        content = message.get("content")
        if finish == "content_filter" or message.get("refusal"):
            raise RuntimeError(f"{label}: the animation provider declined this request.")
        if finish != "length" and isinstance(content, str) and content.strip():
            return content
        if attempt == 0:
            log(f"{stage}: {label} returned no complete animation code (finish: {finish}); retrying once")
            save_progress(sub=f"{label}: asking for a complete animation")
            body["max_tokens"] = max_tokens * 2
    raise RuntimeError(f"{label}: the animation provider returned no complete code after two attempts. "
                       "Retry the video to resume from the saved scenes and narration.")


RETRYABLE = {408, 429, 500, 502, 503, 504}


def budget_exhausted(r) -> bool:
    """True for the temporary 402 (running requests fill the budget), not for an empty account or key limit."""
    if r.status_code != 402: return False
    try: meta = r.json()["error"]["metadata"]
    except (ValueError, KeyError, TypeError): return False
    return isinstance(meta, dict) and meta.get("reason") == "in_flight_budget_exhausted"


def retry_after(r, default: float, most: float) -> float:
    try: return min(max(float(r.headers.get("retry-after", "")), 1), most)
    except ValueError: return default


def provider_error(what: str, r) -> RuntimeError:
    """What the teacher sees. The provider's own reply goes to the log only."""
    log(f"{what} failed: {r.status_code} {r.text[:1000]}")
    if budget_exhausted(r):
        return RuntimeError(f"{what} is waiting on too many other videos. Finished scenes are saved. Retry in a few minutes.")
    if r.status_code == 402:
        return RuntimeError(f"{what} stopped because the AI service is out of credits. Finished scenes are saved. Retry once credits are added.")
    return RuntimeError(f"{what} failed (error {r.status_code}). Finished scenes are saved. Retry to continue.")


def post_with_retry(url, tries=3, **kw):
    """POST that rides out rate limits, brief provider outages and a full in-flight budget instead of failing the render."""
    attempt, budget_waits, deadline = 0, 0, None
    while True:
        wait = 2 * 2 ** attempt
        r = None
        with file_slot(API_SLOT_DIR, api_capacity):
            try:
                r = httpx.post(url, headers=HDR, **kw)
            except httpx.TransportError as e:
                if attempt == tries - 1: raise
                log(f"network error ({e.__class__.__name__}); retrying in {wait}s")
            else:
                if r.is_success:
                    api_succeeded()
                    return r
                if budget_exhausted(r):
                    deadline = deadline or time.time() + OPENROUTER_MAX_WAIT
                    pause = retry_after(r, min(5 * 2 ** budget_waits, 60), 120)
                    api_over_budget(pause)
                    if time.time() + pause > deadline: return r
                    budget_waits = min(budget_waits + 1, 4)
        if r is not None and budget_exhausted(r):  # not a failed try; file_slot waits out the pause
            time.sleep(random.uniform(0, 1))
            continue
        if r is not None:
            if r.status_code not in RETRYABLE or attempt == tries - 1: return r
            wait = retry_after(r, wait, 30)
            log(f"provider returned {r.status_code}; retrying in {wait:g}s")
        attempt += 1
        time.sleep(wait)


def b64(p: Path): return base64.b64encode(p.read_bytes()).decode()


# ---------- stage 3: TTS with cloned voice ----------
def duration(p: Path) -> float:
    return float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                                          "-of", "csv=p=0", str(p)]).strip())


def media_info(path, required, expected=None, profile=None):
    """Return duration only for a complete local container with its expected streams."""
    if not path.is_file() or not path.stat().st_size:
        return None
    cmd = ["ffprobe", "-v", "error", "-protocol_whitelist", "file", "-f",
           "mov" if "video" in required else "mp3", "-show_entries",
           "stream=codec_type,codec_name,width,height,avg_frame_rate,duration:format=duration", "-of", "json", str(path)]
    try:
        data = json.loads(subprocess.check_output(cmd, stderr=subprocess.DEVNULL, timeout=30))
        seconds = float(data["format"]["duration"])
        tracks = {t["codec_type"]: t for t in data["streams"]}
        if not required.issubset(tracks) or not math.isfinite(seconds) or seconds <= 0:
            return None
        if expected is not None and any(abs(float(tracks[k]["duration"]) - expected) > 0.25 for k in required):
            return None
        if profile:
            width, height, fps = profile
            v = tracks["video"]
            if (v["width"], v["height"], v["avg_frame_rate"], v["codec_name"]) != (width, height, f"{fps}/1", "h264"):
                return None
        return seconds
    except (subprocess.SubprocessError, KeyError, ValueError, TypeError):
        return None


def tts(scene: dict, ref: Path, run: Path) -> Path:
    """`ref` is either a voice reference clip (clone) or a preset voice.json {model, voice, instructions}."""
    out = run / "audio" / f"{scene['id']}.mp3"
    if media_info(out, {"audio"}): return out
    pending = out.with_suffix(".tmp.mp3")
    out.parent.mkdir(exist_ok=True)
    if ref.suffix == ".json":
        preset = json.loads(ref.read_text())
        log(f"tts: {scene['id']} ({len(scene['narration'])} chars) with {preset['model']} voice={preset['voice']}")
        r = post_with_retry(f"{API}/audio/speech", timeout=300, json={
            "model": preset["model"], "input": scene["narration"], "voice": preset["voice"],
            "instructions": preset.get("instructions", ""), "response_format": "wav"})
        if r.status_code != 200:
            raise provider_error(f"Scene {scene['id'][1:]}: recording the narration", r)
        ledger("voicing", "tts", preset["model"], None, r.headers.get("x-generation-id"), scene=scene["id"], chars=len(scene["narration"]))
        wav = out.with_suffix(".wav"); wav.write_bytes(r.content)
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(wav), "-c:a", "libmp3lame", "-b:a", "128k", str(pending)], check=True)
        wav.unlink()
    else:
        log(f"tts: {scene['id']} ({len(scene['narration'])} chars) with {TTS_MODEL}")
        fmt = ref.suffix.lstrip(".").lower()
        r = post_with_retry(f"{API}/audio/speech", timeout=300, json={
            "model": TTS_MODEL, "input": scene["narration"], "response_format": "mp3",
            "input_references": [{"type": "input_audio", "input_audio": {"data": b64(ref), "format": fmt}}]})
        if r.status_code != 200:
            raise provider_error(f"Scene {scene['id'][1:]}: recording the narration", r)
        ledger("voicing", "tts", TTS_MODEL, None, r.headers.get("x-generation-id"), scene=scene["id"], chars=len(scene["narration"]))
        pending.write_bytes(r.content)
    if not media_info(pending, {"audio"}):
        raise RuntimeError(f"Voice provider returned unreadable audio for {scene['id']}")
    pending.replace(out)
    add_usage(tts_chars=len(scene["narration"]))
    return out


# ---------- stage 4: Manim codegen + render/repair ----------
SCENE_RULES = """- Start with `from manim_kit import *`. Define exactly `class {cls}(Scene):` with `def construct(self):`. Use self inside construct, never reference a numbered Scene class there. No external files, images, sounds, or network.
- Call self.play(..., run_time=seconds) directly with positive seconds. Do not define wrappers like play_for. Match the narration order and target {dur:.1f}s total. For a final hold use `remaining = {dur:.1f} - self.time`, then `if remaining > 0: self.wait(remaining)`.
- Before the first reveal, place complete blocks together with `layout_content(diagram, equations, title=title)` (side by side) or `layout_content(upper, lower, title=title, direction=DOWN)`. It moves and fits the blocks in place. Keep each diagram and its labels in one VGroup. Animate the positioned objects, without shifting them again. Split dense content into successive reveals instead of shrinking text to unreadable sizes.
- FadeOut old labels before reusing their space, or use ReplacementTransform. Keep all text readable, separated and inside the frame."""

CODEGEN_PROMPT = """Write one Manim Community v0.22 scene for a 3Blue1Brown-style explainer.
Full problem (for context):
---
{problem}
---
This scene: {goal}
Visual plan: {visuals}
Narration spoken during this scene (may be Hindi, Hinglish or Bengali; on-screen text and labels must still be in English/math) ({dur:.1f} seconds total):
"{narration}"

Rules:
""" + SCENE_RULES + """
- manim_kit re-exports Manim plus colors BLUE_3B, YELLOW_3B, TEAL_3B, RED_3B, sizes FS_TITLE/FS_BODY/FS_SMALL/FS_LABEL, and layout helpers fit/card/stack/grid. Dark background is preset.
- Use MathTex/Tex for math (LaTeX works).
- For matrices use Matrix (or MobjectMatrix), which spaces cells by their rendered dimensions; do not position entries by fixed coordinates. Fit the complete matrix into its region, and show fewer matrices at once if necessary to keep entries readable.
- Layout (3Blue1Brown style — calm, spacious, consistent):
  * Safe area is x in [-6.3,6.3], y in [-3.4,3.4]; the title sits at the top, so content lives in y in [-3.4,2.8] (the bottom strip is hidden by player controls). Nothing may be cut off — the renderer checks and rejects scenes with off-frame content.
  * Fixed type scale: MathTex/Tex default size for main equations (font_size=FS_BODY), FS_SMALL for secondary math, FS_LABEL for diagram labels. NEVER use scale_to_fit_width/scale to make text bigger; use `fit(m, max_w, max_h)` which only shrinks. Items of the same kind (a list of statements, options, cards) must share one font size — build them, then shrink the whole group together with `stack(...)` or `grid(...)`.
  * Boxes wrap content: `card(mob, color)` draws a rounded box sized to the content. Never draw a fixed-size box and squeeze text into it.
  * Split the screen into regions (e.g. diagram on the left half, equations on the right half, or top/bottom) and size each region's group with fit(group, region_w, region_h) before placing it. Use .arrange/.next_to/.to_edge; never hard-code coordinates that push things to the edge.
  * At most ~4 text items on screen; FadeOut old content before adding new. Prefer TransformMatchingTex / ReplacementTransform to evolve an equation step by step instead of stacking many lines.
- Shared look (use these so all scenes match): `title_text("...")` for the scene title.
  * Function graphs: `ax, labels = graph_axes((x_min, x_max), f=f, x_label="x", y_label="f(x)", pi_ticks=True)` — the x-range MUST be exactly the domain you plot (negative values are fine; use pi_ticks=True for trig domains). Then `curve = plot(ax, f)` (clipped to the axes, so it can never leave the plot). Put points with `Dot(ax.c2p(x, f(x)))`.
  * P-V / physics plots: `ax, labels = pv_axes(x_max, y_max, x_step, y_step)` (starts at 0; pass x_min/y_min for negatives); curves with `path_between(ax, f, x0, x1, color)` (x1 may be smaller than x0, to follow the cycle direction) or `Line(ax.c2p(...), ax.c2p(...))`; direction with `direction_arrow(curve)`.
  * Never plot a point or curve at an x outside the axes' x-range. Include axes, labels, curves and points together in the diagram block before calling layout_content. Never place equations over the axes.
- Known pitfalls: ParametricFunction/graphs have NO add_tip — use direction_arrow. Never index into ranges, axis numbers/labels, or submobjects by position you didn't create (no `ax.x_axis.numbers[3]`, no `range(...)[i]` beyond its length); compute points with ax.c2p. Fill areas with `ax.get_area(graph, x_range=...)` or a Polygon of c2p points.
- Colors: use the named constants (BLUE_3B, TEAL_3B, YELLOW_3B, RED_3B, WHITE, GREY_B...). Never use set_color_by_tex / tex_to_color_map / substrings_to_isolate — color a whole MathTex, or build an equation from separate MathTex parts with .arrange(RIGHT) and color each part.
- LaTeX: one MathTex per line of math; put spacing like \\qquad inside a single string; never use \\text with non-ASCII; no \\begin environments (MathTex is already in align*).
- Every scene must SHOW the idea visually (a diagram, number line, bar, graph, moving dot, highlighted equation) — never put the narration sentences on screen; on-screen text is short labels and equations only.
- Keep it visually clean: few elements at once, highlight with color/Indicate/SurroundingRectangle.
Return only Python code in a single ```python block."""


def extract_code(s):
    m = re.search(r"```(?:python|py)?[ \t]*\n(.*?)(?:```|$)", s, re.S)  # tolerate a missing closing fence
    code = (m.group(1) if m else s).strip()
    return "\n".join(l for l in code.splitlines() if not l.strip().startswith("```")) + "\n"


def render(code_file: Path, cls: str, run: Path, q: str, check_layout: bool = False, *, intro_source: Path | None = None):
    quality_dir = {"l": "480p15", "m": "720p30", "h": "1080p60", "k": "2160p60"}[q]
    with tempfile.TemporaryDirectory(prefix="manim-render-") as tmp:
        scratch = Path(tmp)
        if intro_source is not None:
            shutil.copyfile(intro_source, scratch / "intro-source")
        with render_slot():
            ok, diagnostics = render_scene(code_file, cls, q, scratch)
        if not ok:
            return None, diagnostics.strip() or "Renderer exited without diagnostics"
        vid = scratch / "media" / "videos" / "scene" / quality_dir / f"{cls}.mp4"
        layout = scratch / "layout.json"
        for artifact in (vid, layout):
            if not artifact.resolve().is_relative_to(scratch) or not artifact.is_file() or artifact.stat().st_nlink != 1:
                return None, f"Renderer produced no valid {artifact.name}"
        if layout.stat().st_size > 64_000:
            return None, "Layout report exceeded its size limit"
        try:
            issues = json.loads(layout.read_text())
        except (ValueError, UnicodeError):
            return None, "Renderer produced an invalid layout report"
        if not isinstance(issues, list) or any(not isinstance(issue, str) for issue in issues):
            return None, "Renderer produced an invalid layout report"
        if check_layout and issues:
            return None, "Fix these layout problems: " + " | ".join(issues[:8])
        if not media_info(vid, {"video"}):
            return None, "Renderer produced an unreadable video"
        kept = run / "media" / "videos" / code_file.stem / quality_dir / f"{cls}.mp4"
        kept.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(vid, kept)
        return kept, None


def final_render(code_file: Path, cls: str, run: Path, q: str, draft: Path, warnings: list[str]) -> Path:
    """Drafts/repairs run at -ql for speed; the kept video is rendered once at the target quality."""
    if q == "l": return draft
    vid, err = render(code_file, cls, run, q, check_layout=True)
    if vid: return vid
    log(f"final render at -q{q} failed, keeping draft: {(err or '').strip().splitlines()[-1:]}")
    warnings.append("Only the preview resolution rendered successfully for this scene.")
    return draft


def scene_video(scene: dict, idx: int, problem: str, dur: float, run: Path, q: str, warnings: list[str]) -> Path:
    cls = f"Scene{idx + 1}"
    code_file = run / "scenes" / f"{scene['id']}.py"
    code_file.parent.mkdir(exist_ok=True)
    if not code_file.exists():
        log(f"codegen: {scene['id']} with {CODEGEN_MODEL}")
        code_file.write_text(extract_code(chat(CODEGEN_MODEL, [{"role": "user", "content": CODEGEN_PROMPT.format(
            problem=problem, dur=dur, cls=cls, **scene)}], stage="codegen", scene=scene["id"])))
    for attempt in range(MAX_REPAIRS + 1):
        log(f"render: {scene['id']} (attempt {attempt + 1})")
        vid, err = render(code_file, cls, run, "l", check_layout=True)
        if vid: return final_render(code_file, cls, run, q, vid, warnings)
        if attempt == MAX_REPAIRS: break
        scene_status(idx, "retrying"); save_progress(sub="Fixing an animation…")
        log(f"repair: {scene['id']} -> {err.strip().splitlines()[-1][:160]}")
        failed = code_file.with_name(f"{code_file.stem}.fail{attempt + 1}.py")  # keep for debugging
        failed.write_text(code_file.read_text() + "\n# --- render error ---\n" + "".join(f"# {l}\n" for l in err.strip().splitlines()[-25:]))
        code_file.write_text(extract_code(chat(CODEGEN_MODEL, [{"role": "user", "content":
            f"This Manim scene failed to render. Correct the failure while preserving the mathematics, visuals and narration timing. Return the full corrected file in one ```python block.\n"
            f"{SCENE_RULES.format(cls=cls, dur=dur)}\n\n"
            f"```python\n{code_file.read_text()}```\n\nError:\n{err}"}], stage="repair", scene=scene["id"])))
    errors = [err.strip().splitlines()[-1][:200] if err else "?"]
    code_file.with_name(f"{code_file.stem}.fail{MAX_REPAIRS + 1}.py").write_text(code_file.read_text() + "\n# --- render error ---\n" + "".join(f"# {l}\n" for l in (err or "").strip().splitlines()[-25:]))
    # repairs can spiral on one bad idea: start over once, simpler, told what broke
    log(f"rewrite: {scene['id']} from scratch, simpler")
    save_progress(sub="Redrawing an animation more simply…")
    code_file.write_text(extract_code(chat(CODEGEN_MODEL, [{"role": "user", "content": CODEGEN_PROMPT.format(
        problem=problem, dur=dur, cls=cls, **scene) + "\n\nA previous attempt at this scene crashed with: " + "; ".join(errors)
        + "\nWrite a SIMPLER version: basic shapes, Lines, Arrows, NumberLine, plain MathTex strings (no substrings/indexing), "
          "no custom color math. It must still visualise the idea, not show the narration text."}], stage="codegen", scene=scene["id"])))
    vid, err = render(code_file, cls, run, "l", check_layout=True)
    if vid: return final_render(code_file, cls, run, q, vid, warnings)
    # last resort so the job never fails: a clean title card with the scene's key math (never the narration paragraph)
    warnings.append("The intended animation could not be rendered. This scene uses a summary card.")
    log(f"fallback: {scene['id']} rendering title card")
    code_file.with_name(f"{code_file.stem}.fail{MAX_REPAIRS + 2}.py").write_text(code_file.read_text())
    code_file.write_text(textwrap.dedent(f"""\
        from manim_kit import *
        class {cls}(Scene):
            def construct(self):
                t = title_text({scene['goal']!r})
                bar = Line(LEFT * 3, RIGHT * 3, color=BLUE_3B).next_to(t, DOWN, buff=0.3)
                pts = VGroup(*[Text(s, font_size=30) for s in {key_points(scene)!r}]).arrange(DOWN, aligned_edge=LEFT, buff=0.45)
                dots = VGroup(*[Dot(color=YELLOW_3B).next_to(p, LEFT, buff=0.3) for p in pts])
                body = VGroup(pts, dots).next_to(bar, DOWN, buff=0.7)
                if body.width > 12: body.scale_to_fit_width(12)
                self.play(Write(t), Create(bar), run_time=1)
                step = max(({dur:.2f} - 1.5) / max(len(pts), 1), 0.3)
                for p, d in zip(pts, dots):
                    self.play(FadeIn(d, scale=0.5), FadeIn(p, shift=RIGHT * 0.3), run_time=0.6); self.wait(max(step - 0.6, 0.05))
        """))
    vid, err = render(code_file, cls, run, q, check_layout=True)
    if not vid: raise RuntimeError(f"Fallback render failed for {scene['id']}:\n{err}")
    return vid


def key_points(scene: dict) -> list[str]:
    """Up to 3 short phrases for the fallback card, from the explanation for use when the animation cannot render."""
    src = scene.get("narration") or scene["goal"]
    parts = [p.strip(" .") for p in re.split(r"[.;\n]|, then ", src) if len(p.strip()) > 3]
    return [textwrap.shorten(p, 48, placeholder="…") for p in parts[:3]] or [scene["goal"]]


# ---------- intro card: student-facing content shown for the first seconds ----------
INTRO_SECONDS = 2.0
FIGURE_INTRO_SECONDS = 5.0
INTRO_CACHE_VERSION = 3
IntroBlock = str | tuple[list[list[str]], list[str]]


def intro_part(content: str, run: Path, q: str, *, study: bool = False, figures: dict | None = None) -> Path:
    """Render the silent opening card with the problem statement or study content."""
    blocks = intro_blocks(content)
    heading = "Here's what we are going to study" if study else "Here's what we are going to solve"
    seconds = FIGURE_INTRO_SECONDS if figures else INTRO_SECONDS
    digest = sha256(f"{heading}\n{content}".encode())
    source = run / "intro-source" if figures else None
    if source is not None:
        with source.open("rb") as file:
            digest.update(file_digest(file, "sha256").digest())
        digest.update(json.dumps(figures, sort_keys=True).encode())
    out = run / "parts" / f"intro-v{INTRO_CACHE_VERSION}-{digest.hexdigest()[:16]}.mp4"
    out.parent.mkdir(exist_ok=True)
    if media_info(out, {"video", "audio"}, seconds, PROFILES[q]): return out
    code_file = run / "scenes" / "intro.py"; code_file.parent.mkdir(exist_ok=True)
    vid, err = None, None
    for latex in (True, False):
        body = intro_body(blocks, latex=latex, narrow=bool(figures))
        if body is None:
            continue
        figure_import = "from manim_kit.source_figures import source_figure_panel" if figures else ""
        panel = (f"Group(fit(body, 6.1, 4.6), source_figure_panel({figures['kind']!r}, {figures['crops']!r}))"
                 ".arrange(RIGHT, buff=0.4)" if figures else "body")
        code_file.write_text(textwrap.dedent(f"""\
            from manim_kit import *
            {figure_import}
            class Intro(Scene):
                def construct(self):
                    head = Text({heading!r}, font_size=36, color=YELLOW_3B)
                    body = {body}
                    body.set_color(BLACK)
                    content = fit({panel}, 11.2, 4.6)
                    box = RoundedRectangle(corner_radius=0.2, width=content.width + 0.8, height=content.height + 0.7,
                                           fill_color=WHITE, fill_opacity=1, stroke_color=GREY_B, stroke_width=2)
                    content.move_to(box)
                    card_g = Group(box, content)
                    Group(head, card_g).arrange(DOWN, buff=0.45).move_to(UP * 0.2)
                    self.play(FadeIn(head, shift=DOWN * 0.2), FadeIn(card_g, scale=0.96), run_time=0.5)
                    self.wait({seconds - 0.5:.2f})
            """))
        vid, err = render(code_file, "Intro", run, q, intro_source=source)
        if vid: break
        if latex:
            lines = (err or "").strip().splitlines()
            reason = next((line for line in lines if line.startswith("Errors:")), lines[-1] if lines else "unknown error")
            log(f"intro: TeX render failed, retrying with plain text: {reason}")
    if not vid: raise RuntimeError(f"Intro card failed to render:\n{err}")
    width, height, fps = PROFILES[q]
    pending = out.with_suffix(".tmp.mp4")
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-protocol_whitelist", "file,lavfi", "-f", "mov", "-i", str(vid),
                    "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-filter_complex",
                    f"[0:v]fps={fps},scale={width}:{height},setsar=1,tpad=stop_mode=clone:stop=-1[v]",
                    "-map", "[v]", "-map", "1:a", "-t", f"{seconds:.2f}", "-crf", "18", "-preset", "medium",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-ar", "44100", "-ac", "1", str(pending)], check=True)
    if not media_info(pending, {"video", "audio"}, seconds):
        raise RuntimeError("Intro card failed its media check")
    pending.replace(out)
    return out


# File/shell/macro primitives have no place in a problem statement; their presence means the
# text is trying to make LaTeX read files or redefine commands, so use the plain-text card instead.
UNSAFE_TEX = re.compile(r"\\(input|include|openin|openout|read|readline|write|immediate|catcode|csname|"
                        r"def|edef|gdef|xdef|let|newcommand|renewcommand|usepackage|special|directlua|"
                        r"lstinputlisting|verbatiminput|jobname|endinput)(?![a-zA-Z])")


def table_row(line: str) -> list[str]:
    line = line.strip()
    cells = [""]
    for token in re.split(r"(\$\$.*?\$\$|\$[^$]+\$|\\\||\|)", line):
        if token == "|":
            cells.append("")
        else:
            cells[-1] += "|" if token == r"\|" else token
    if len(cells) == 1:
        return []
    return [cell.strip() for cell in cells[int(not cells[0]):len(cells) - int(not cells[-1])]]


def intro_blocks(text: str) -> list[IntroBlock]:
    """Keep prose and pipe tables in their original order."""
    lines = text.splitlines()
    blocks = []
    start = i = 0
    while i + 1 < len(lines):
        header, rule = table_row(lines[i]), table_row(lines[i + 1])
        if not header or len(header) != len(rule) or not all(re.fullmatch(r":?-+:?", cell) for cell in rule):
            i += 1
            continue
        if prose := "\n".join(lines[start:i]).strip():
            blocks.append(prose)
        rows = [header]
        i += 2
        while i < len(lines) and (row := table_row(lines[i])) and len(row) <= len(header):
            rows.append(row + [""] * (len(header) - len(row)))
            i += 1
        blocks.append((rows, rule))
        start = i
    if prose := "\n".join(lines[start:]).strip():
        blocks.append(prose)
    return blocks


def intro_body(blocks: list[IntroBlock], *, latex: bool, narrow: bool = False) -> str | None:
    objects = []
    for block in blocks:
        if isinstance(block, str):
            obj = intro_latex(block, narrow=narrow) if latex else intro_plain(block, narrow=narrow)
            if obj is None:
                return None
            objects.append(obj)
            continue
        rows, rule = block
        if latex and any(UNSAFE_TEX.search(cell) for row in rows for cell in row):
            return None
        cells = [[intro_latex(cell, cell=True) if latex and cell else intro_plain(cell, cell=True)
                  for cell in row] for row in rows]
        entries = "[" + ", ".join("[" + ", ".join(row) + "]" for row in cells) + "]"
        align = "".join("c" if cell.startswith(":") and cell.endswith(":") else
                        "r" if cell.endswith(":") else "l" for cell in rule)
        objects.append(f"MobjectTable({entries}, include_outer_lines=True, h_buff=0.35, v_buff=0.22, "
                       f"line_config=dict(stroke_width=1.5), "
                       f"arrange_in_grid_config=dict(col_alignments={align!r}))")
    if len(objects) > 1:
        return f"VGroup({', '.join(objects)}).arrange(DOWN, aligned_edge=LEFT, buff=0.22)"
    return objects[0] if objects else intro_plain("")


INTRO_TEX_ESCAPES = {
    "&": r"\&", "%": r"\%", "#": r"\#", "_": r"\_", "{": r"\{", "}": r"\}",
    "~": r"\~{}", "^": r"\^{}", "$": r"\$", "\\": r"\textbackslash{}",
}
INTRO_TEX_SPACES = {r"\,": "\u2009", r"\:": "\u2005", r"\;": "\u2004", r"\!": "", r"\ ": " "}
INTRO_EXPONENT = r"(?:\{([+-]?\d+)\}|([+-]?\d+)(?!\d|\.\d))"
# Outside delimited math, recognize only literal escapes, spacing, and numeric powers.
INTRO_PROSE_TEX = re.compile(r"\\([$%&#_{} ,:;!])|(?<=\w)\^" + INTRO_EXPONENT + r"|[\\&%#_{}~^$]")
INTRO_SUPERSCRIPTS = str.maketrans("+-0123456789", "⁺⁻⁰¹²³⁴⁵⁶⁷⁸⁹")


def intro_prose_tex(match: re.Match) -> str:
    escaped, braced_power, power = match.groups()
    if escaped is not None:
        return match[0]
    if exponent := braced_power or power:
        return f"$^{{{exponent}}}$"
    return INTRO_TEX_ESCAPES[match[0]]


def intro_latex(text: str, *, cell: bool = False, narrow: bool = False) -> str | None:
    """Tex body that lets LaTeX wrap the paragraph; $...$ and $$...$$ math are kept, specials outside math are escaped."""
    if UNSAFE_TEX.search(text):
        return None
    pieces, size = [], 0
    for c in re.split(r"(\$\$[\s\S]+?\$\$|\$[^$]+\$)", text.strip()):
        if c.startswith("$$") and c.endswith("$$") and len(c) > 4:  # display math: centred on its own line
            piece = r"\par\smallskip{\centering $\displaystyle " + " ".join(c[2:-2].split()) + r"$\par}\smallskip "
        elif c.startswith("$") and c.endswith("$") and len(c) > 2:
            piece = "$" + " ".join(c[1:-1].split()) + "$"
        else:
            piece = INTRO_PROSE_TEX.sub(intro_prose_tex, c)
            piece = re.sub(r"\n\s*\n", lambda _: r"\par\medskip ", piece)
            piece = re.sub(r"\n[ \t]*(?=\([A-E]\))", lambda _: r"\par ", piece).replace("\n", " ")
        if size + len(piece) > 900:  # cut only between pieces, never inside math
            pieces.append(r" \ldots"); break
        pieces.append(piece); size += len(piece)
    tex = "".join(pieces)
    if not cell:
        tex = (r"\parbox{6.7cm}" if narrow else r"\parbox{12cm}") + r"{\raggedright " + tex + "}"
    return f"Tex({tex!r}, font_size=30)"


def intro_plain(text: str, *, cell: bool = False, narrow: bool = False) -> str:
    t = re.sub(r"\\(to|rightarrow)\b", "→", text)
    t = re.sub(r"\\(ln|sin|cos|tan|log)\b", r"\1", t)
    t = re.sub(r"\^" + INTRO_EXPONENT, lambda m: (m[1] or m[2]).translate(INTRO_SUPERSCRIPTS), t)
    t = re.sub(r"\\(?:[a-zA-Z]+|([$%&#_{} ,:;!]))|[${}]",
               lambda m: INTRO_TEX_SPACES.get(m[0], m[1] or ""), t)
    if cell:
        return f"Text({t!r}, font_size=28)" if t else "VMobject()"
    lines = []
    width = 36 if narrow else 60
    for para in t.strip().splitlines():
        lines += textwrap.wrap(para, width) or [""]
    if len(lines) > 9: lines = lines[:8] + [textwrap.shorten(lines[8], width - 4, placeholder="") + " …"]
    return f"Text({chr(10).join(lines)!r}, font_size=28, line_spacing=0.9)"


# ---------- stage 5: compose ----------
def mux(video: Path, audio: Path, dur: float, out: Path, quality: str, warnings: list[str]):
    total = dur + 0.4
    visual_duration = duration(video)
    if abs(visual_duration - dur) > max(2, dur * 0.15):
        warnings.append("Animation pacing was adjusted to fit the recorded narration.")
    width, height, fps = PROFILES[quality]
    pending = out.with_suffix(".tmp.mp4")
    # Fit the complete animation to the spoken scene, including the reveal, and hold only the breath.
    vf = (f"[0:v]setpts={dur / visual_duration:.9f}*(PTS-STARTPTS),fps={fps},"
          f"scale={width}:{height},setsar=1,tpad=stop_mode=clone:stop=-1[v];[1:a]apad[a]")
    with render_slot():
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-protocol_whitelist", "file", "-f", "mov", "-i", str(video),
                        "-i", str(audio), "-filter_complex", vf, "-map", "[v]", "-map", "[a]",
                        "-t", f"{total:.2f}", "-crf", "18", "-preset", "medium", "-c:v", "libx264",
                        "-pix_fmt", "yuv420p", "-c:a", "aac", "-ar", "44100", "-ac", "1", str(pending)], check=True)
    if not media_info(pending, {"video", "audio"}, total):
        raise RuntimeError(f"Composed scene {out.stem} failed its media check")
    report = out.with_suffix(".quality.json")
    temporary_report = report.with_suffix(".tmp.json")
    temporary_report.write_text(json.dumps(warnings))
    temporary_report.replace(report)
    pending.replace(out)


def normalize_legacy_part(part, quality, expected):
    """Keep older completed scenes while making their streams safe for concatenation."""
    width, height, fps = PROFILES[quality]
    tmp = part.with_suffix(".tmp.mp4")
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "mov", "-i", str(part),
                    "-vf", f"scale={width}:{height},setsar=1,fps={fps}", "-c:v", "libx264",
                    "-pix_fmt", "yuv420p", "-crf", "18", "-c:a", "aac", "-ar", "44100",
                    "-ac", "1", str(tmp)], check=True)
    if not media_info(tmp, {"video", "audio"}, expected, PROFILES[quality]):
        raise RuntimeError("Could not normalize an existing scene for this export.")
    tmp.replace(part)


def assemble_video(parts_list: Path, out: Path, quality: str):
    """Brand the entire assembled video, including cached scenes and the opening card."""
    width, height, _ = PROFILES[quality]
    logo_width = round(width * 0.16)
    margin = round(height * 0.02)
    filters = (f"[1:v]scale={logo_width}:-1[logo];"
               f"[0:v][logo]overlay={margin}:{margin}:format=auto[v]")
    with render_slot():
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0",
                        "-i", str(parts_list), "-i", str(VIDEO_LOGO), "-filter_complex", filters,
                        "-map", "[v]", "-map", "0:a", "-af", "loudnorm=I=-16:TP=-1.5",
                        "-c:v", "libx264", "-crf", "18", "-preset", "medium", "-pix_fmt", "yuv420p",
                        "-c:a", "aac", "-movflags", "+faststart", str(out)], check=True)


def main():
    global RUN
    ap = argparse.ArgumentParser()
    ap.add_argument("problem", type=Path)
    ap.add_argument("script", type=Path)
    ap.add_argument("voice_ref", type=Path, help="voice reference audio (clone) or preset voice.json")
    ap.add_argument("--out", type=Path, default=ROOT / "runs" / "draft")
    ap.add_argument("--quality", default=DEFAULT_QUALITY if DEFAULT_QUALITY in "lmhk" else "m", choices="lmhk")
    a = ap.parse_args()
    run = a.out.resolve(); run.mkdir(parents=True, exist_ok=True)
    RUN = run
    try:
        build(a, run)
    except Exception as e:  # report to the app instead of dying silently
        log(f"failed: {e}")
        save_progress(failed=True, error=str(e)[:500])
        resolve_costs(tries=3)
        sys.exit(1)


def run_parallel(fn, n, limit):
    """fn(0..n-1) on up to `limit` threads, results in order. Every item runs to the end, so finished scenes
    stay cached for a retry; the first error is raised afterwards."""
    with ThreadPoolExecutor(max_workers=max(1, min(limit, n))) as pool:
        futures = [pool.submit(fn, i) for i in range(n)]
    errors = [f.exception() for f in futures if f.exception() is not None]
    if errors: raise errors[0]
    return [f.result() for f in futures]


def build(a, run: Path):
    check_sandbox()
    prob = json.loads(a.problem.read_text())
    problem = prob["text"] + (f"\n\nGiven answer: {prob['answer']}" if prob.get("answer") else "") \
        + (f"\n\nVerified solution (show these steps and values on screen; do not derive different ones):\n{prob['solution']}" if prob.get("solution") else "")
    script = json.loads(a.script.read_text())
    scenes = [{"id": f"s{s.get('idx', i) + 1}", "goal": s["title"], "visuals": s.get("visual", "") + ("\nRequested visual correction: " + s["feedback"] if s.get("feedback") else ""), "narration": s["narration"]}
              for i, s in enumerate(script["scenes"])]
    save_progress(stage="voicing", failed=False, error=None, scenes=[{"idx": i, "status": "pending", "duration": None} for i in range(len(scenes))])

    n = len(scenes)
    voiced = animated = 0
    save_progress(sub=f"Recording narration for {n} scenes")

    def update_counts():
        # Called under _state. A late voice must never move progress back to voicing.
        sub = f"Animated {animated} of {n} scenes"
        if voiced < n:
            sub += f" · Recorded {voiced} of {n} narrations"
        save_progress(stage="animating", sub=sub)

    def voice(i):
        nonlocal voiced
        audio = tts(scenes[i], a.voice_ref.resolve(), run)
        dur = duration(audio)
        with _state:
            voiced += 1
            progress["scenes"][i]["duration"] = round(dur + 0.4, 2)
            update_counts()
        return dur, animations.submit(animate, i, audio, dur)

    def animate(i, audio, dur):
        nonlocal animated
        sc = scenes[i]
        part = run / "parts" / f"{sc['id']}.mp4"
        report = part.with_suffix(".quality.json")
        warnings = []
        if not media_info(part, {"video", "audio"}, dur + 0.4):
            scene_status(i, "rendering")
            vid = scene_video(sc, i, problem, dur, run, a.quality, warnings)
            mux(vid, audio, dur, part, a.quality, warnings)
        else:
            if not media_info(part, {"video", "audio"}, dur + 0.4, PROFILES[a.quality]):
                normalize_legacy_part(part, a.quality, dur + 0.4)
            if report.exists():
                warnings = json.loads(report.read_text())
        with _state:
            animated += 1
            scene_status(i, "done", qualityWarnings=warnings)
            update_counts()
        return part

    (run / "parts").mkdir(exist_ok=True)
    # Hand off each recording immediately, freeing its TTS thread for the next scene.
    # Drain both pools even on failure so successful parts remain available for retries.
    with ThreadPoolExecutor(max_workers=SCENE_PARALLEL) as animations:
        jobs = run_parallel(voice, n, TTS_PARALLEL)
    durs = [dur for dur, _ in jobs]
    parts = [future.result() for _, future in jobs]  # script order, not completion order

    save_progress(stage="finalizing", sub="Adding the opening card")
    study_text = prob.get("studyText")
    figures = prob.get("introFigures")
    intro_seconds = FIGURE_INTRO_SECONDS if figures else INTRO_SECONDS
    parts.insert(0, intro_part(study_text or prob.get("introText") or prob["text"], run, a.quality, study=bool(study_text), figures=figures))
    # the player derives scene start times from durations; fold the intro into scene 1 so the timeline stays aligned
    if progress["scenes"]: progress["scenes"][0]["duration"] = round(durs[0] + 0.4 + intro_seconds, 2)
    save_progress(stage="finalizing", sub="Stitching scenes and levelling the audio")
    lst = run / "parts" / "list.txt"
    lst.write_text("".join(f"file '{x}'\n" for x in parts))
    final = run / "final.mp4"
    tmp = run / "final.tmp.mp4"
    assemble_video(lst, tmp, a.quality)
    if not media_info(tmp, {"video", "audio"}, sum(durs) + 0.4 * len(durs) + intro_seconds):
        raise RuntimeError("Final export failed its media check")
    tmp.replace(final)
    resolve_costs()
    log(f"done: {final} ({duration(final):.1f}s) | usage: {usage}")
    (run / "usage.json").write_text(json.dumps(usage))
    save_progress(stage="done", sub="", usage=usage)


if __name__ == "__main__":
    main()
