"""A fake OpenRouter whose in-flight budget fits only a few requests at once."""
import json
import os
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

import pipeline


def refusal(reason):
    return json.dumps({"error": {"message": "This request would exceed your available credits", "code": 402,
                                 "metadata": {"reason": reason}}}).encode()


@pytest.fixture
def provider():
    class Provider(ThreadingHTTPServer):
        budget, reason, active, peak, refused, served = 3, "in_flight_budget_exhausted", 0, 0, 0, 0
        lock = threading.Lock()

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            s = self.server
            self.rfile.read(int(self.headers["content-length"]))
            with s.lock:
                ok = s.active < s.budget
                if ok: s.active += 1; s.peak = max(s.peak, s.active)
                else: s.refused += 1
            if ok:
                time.sleep(0.2)
                with s.lock: s.active -= 1; s.served += 1
            body = b"{}" if ok else refusal(s.reason)
            self.send_response(200 if ok else 402)
            if not ok: self.send_header("Retry-After", "1")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *_): pass

    server = Provider(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield server
    server.shutdown()


@pytest.fixture(autouse=True)
def slots(tmp_path, monkeypatch):
    monkeypatch.setattr(pipeline, "API_SLOT_DIR", tmp_path)
    return tmp_path


def url(server): return f"http://127.0.0.1:{server.server_port}"


def test_three_deep_dive_videos_at_once_all_finish(provider, slots):
    """Three pipeline processes, nine scenes each, against a budget for three requests."""
    code = ("import pipeline, sys\n"
            "r = pipeline.run_parallel(lambda i: pipeline.post_with_retry(sys.argv[1], json={}, timeout=10).status_code, 9, 8)\n"
            "assert r == [200] * 9, r")
    env = {**os.environ, "OPENROUTER_SLOT_DIR": str(slots), "OPENROUTER_PARALLEL": "16"}
    videos = [subprocess.Popen([sys.executable, "-c", code, url(provider)], cwd=Path(pipeline.__file__).parent, env=env) for _ in range(3)]
    assert [v.wait(timeout=90) for v in videos] == [0, 0, 0]
    assert provider.served == 27
    assert provider.peak > 1  # still parallel
    assert provider.refused > 0


def test_requests_stay_parallel_when_the_budget_allows(provider):
    provider.budget = 100
    pipeline.run_parallel(lambda i: pipeline.post_with_retry(url(provider), json={}, timeout=10), 8, 8)
    assert provider.refused == 0
    assert provider.peak >= 6


def test_an_empty_account_fails_at_once(provider):
    provider.budget, provider.reason = 0, "weight_exceeds_budget"
    r = pipeline.post_with_retry(url(provider), json={}, timeout=10)
    assert provider.refused == 1
    message = str(pipeline.provider_error("Scene 1: recording the narration", r))
    assert "out of credits" in message and "{" not in message


def test_waiting_for_budget_is_bounded(provider, monkeypatch):
    provider.budget = 0
    monkeypatch.setattr(pipeline, "OPENROUTER_MAX_WAIT", 2.5)
    r = pipeline.post_with_retry(url(provider), json={}, timeout=10)
    assert r.status_code == 402 and provider.refused >= 2
    assert "Retry in a few minutes" in str(pipeline.provider_error("Scene 1: recording the narration", r))


def test_limit_halves_once_per_burst_and_recovers(monkeypatch):
    monkeypatch.setattr(pipeline, "OPENROUTER_PARALLEL", 8)
    held = [pipeline.file_slot(pipeline.API_SLOT_DIR, pipeline.api_capacity) for _ in range(8)]
    for h in held: h.__enter__()
    for _ in range(5): pipeline.api_over_budget(0.5)
    assert pipeline.api_capacity() == 0  # paused
    for h in held: h.__exit__(None, None, None)
    time.sleep(0.6)
    assert pipeline.api_capacity() == 4
    for _ in range(40): pipeline.api_succeeded()
    assert pipeline.api_capacity() == 8
