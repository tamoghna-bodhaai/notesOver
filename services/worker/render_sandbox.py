"""Launch generated Manim scenes in a private Linux mount, network and PID namespace."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent


def sandbox_args(work, scene):
    bwrap = shutil.which("bwrap")
    if not bwrap:
        raise RuntimeError("Rendering requires bubblewrap (bwrap) and enabled Linux user namespaces.")
    cmd = [bwrap, "--unshare-all", "--die-with-parent", "--new-session", "--cap-drop", "ALL",
           "--clearenv", "--ro-bind", "/usr", "/usr", "--proc", "/proc", "--dev", "/dev",
           "--tmpfs", "/tmp", "--dir", "/tmp/home", "--bind", str(work), "/work",
           "--ro-bind", str(scene), "/scene.py",
           "--ro-bind", str(ROOT / "manim_kit"), "/kit/manim_kit"]
    for name in ("bin", "sbin", "lib", "lib64"):
        loc = Path("/") / name
        if loc.is_symlink():
            cmd.extend(["--symlink", os.readlink(loc), str(loc)])
        elif loc.is_dir():
            cmd.extend(["--ro-bind", str(loc), str(loc)])
    for loc in ("/etc/fonts", "/etc/texmf", "/etc/alternatives", "/etc/papersize",
                "/etc/ld.so.cache", "/var/lib/texmf", "/var/lib/tex-common", "/var/cache/fontconfig"):
        if Path(loc).exists():
            cmd.extend(["--ro-bind", loc, loc])
    # uv virtualenvs reference a separately managed CPython through an absolute symlink.
    runtimes = {Path(sys.base_prefix), Path(sys.prefix)}
    interpreter = Path(sys.executable)
    while interpreter.is_symlink():
        link = interpreter.readlink()
        interpreter = link if link.is_absolute() else interpreter.parent / link
        if link.is_absolute():
            runtimes.add(interpreter.parent.parent)
    for runtime in sorted(runtimes):
        if not runtime.is_relative_to("/usr"):
            cmd.extend(["--ro-bind", str(runtime), str(runtime)])
    for key, value in {"PATH": "/usr/bin:/bin", "HOME": "/tmp/home", "LANG": "C.UTF-8",
                       "PYTHONPATH": "/kit", "PYTHONDONTWRITEBYTECODE": "1",
                       "OPENBLAS_NUM_THREADS": "1", "OMP_NUM_THREADS": "1",
                       "MANIM_KIT_LAYOUT": "/work/layout.json"}.items():
        cmd.extend(["--setenv", key, value])
    return cmd + ["--chdir", "/work", "--", "/usr/bin/prlimit", "--cpu=1700",
                  "--as=8589934592", "--fsize=1073741824", "--nofile=256", "--nproc=256", "--"]


def check_sandbox():
    with tempfile.TemporaryDirectory() as tmp:
        cmd = sandbox_args(Path(tmp), Path(__file__)) + [sys.executable, "-c", "import manim"]
        p = subprocess.run(cmd, capture_output=True, timeout=60)
        if p.returncode:
            raise RuntimeError("Renderer isolation could not start. Check bubblewrap, Linux user namespaces "
                               "and the Manim environment. " + p.stderr.decode(errors="replace")[-500:])


def render_scene(scene, cls, quality, work):
    cmd = sandbox_args(work, scene) + [sys.executable, "-m", "manim", "-q" + quality,
           "--disable_caching", "--media_dir", "/work/media", "/scene.py", cls]
    # Capture diagnostics on disk instead of allowing scene output to consume the worker's memory.
    with tempfile.TemporaryFile() as log:
        try:
            proc = subprocess.run(cmd, stdout=log, stderr=log, timeout=1800)
        except subprocess.TimeoutExpired:
            return False, "Animation rendering exceeded the 30 minute limit."
        log.seek(max(0, log.tell() - 4000))
        return proc.returncode == 0, log.read().decode(errors="replace")
