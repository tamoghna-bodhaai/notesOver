import threading
import time

import pytest

import pipeline


def test_run_parallel_keeps_order():
    assert pipeline.run_parallel(lambda i: i * i, 5, 3) == [0, 1, 4, 9, 16]


def test_run_parallel_finishes_every_item_then_raises():
    done = []

    def fn(i):
        if i == 1:
            raise RuntimeError("scene 2 broke")
        time.sleep(0.05)
        done.append(i)

    with pytest.raises(RuntimeError, match="scene 2 broke"):
        pipeline.run_parallel(fn, 4, 4)
    assert sorted(done) == [0, 2, 3]


def test_render_slots_cap_concurrent_renders(tmp_path, monkeypatch):
    monkeypatch.setattr(pipeline, "SLOT_DIR", tmp_path)
    monkeypatch.setenv("RENDER_SLOTS", "2")
    active = peak = 0
    lock = threading.Lock()

    def work(_):
        nonlocal active, peak
        with pipeline.render_slot():
            with lock:
                active += 1
                peak = max(peak, active)
            time.sleep(0.1)
            with lock:
                active -= 1

    pipeline.run_parallel(work, 6, 6)
    assert peak == 2
