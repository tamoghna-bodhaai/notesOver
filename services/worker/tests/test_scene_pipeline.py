import json
from pathlib import Path
from threading import Event
from types import SimpleNamespace

import pytest

import pipeline


@pytest.fixture
def job(tmp_path, monkeypatch):
    args = SimpleNamespace(problem=tmp_path / "problem.json", script=tmp_path / "script.json",
                           voice_ref=tmp_path / "voice.json", quality="m")
    args.problem.write_text('{"text":"Compare two quantities"}')
    args.script.write_text(json.dumps({"scenes": [
        {"title": str(i), "narration": f"Explain {i}"} for i in range(1, 9)
    ]}))
    monkeypatch.setattr(pipeline, "RUN", tmp_path)
    monkeypatch.setattr(pipeline, "progress", {})
    monkeypatch.setattr(pipeline, "check_sandbox", lambda: None)
    monkeypatch.setattr(pipeline, "TTS_PARALLEL", 2)
    monkeypatch.setattr(pipeline, "SCENE_PARALLEL", 1)
    monkeypatch.setattr(pipeline, "duration", lambda p: 60 if p.name == "final.mp4" else int(p.stem[1:]))
    monkeypatch.setattr(pipeline, "media_info", lambda path, *args: path.exists())
    monkeypatch.setattr(pipeline, "intro_part", lambda *args, **kw: tmp_path / "intro.mp4")
    monkeypatch.setattr(pipeline, "assemble_video", lambda lst, out, q: out.touch())

    def mux(video, audio, dur, part, quality, warnings):
        assert video.stem == audio.stem == part.stem == f"s{dur}"
        assert quality == "m"
        part.touch()

    monkeypatch.setattr(pipeline, "mux", mux)
    return args


def test_overlap_preserves_order_duration_and_warnings(job, tmp_path, monkeypatch):
    first_animation = Event()
    last_recording = Event()
    rendered = []

    def tts(scene, ref, run):
        if scene["id"] == "s1":
            # Scene 2 must reach animation before the first recording is ready.
            assert first_animation.wait(5)
        if scene["id"] == "s8":
            last_recording.set()
        return run / (scene["id"] + ".mp3")

    def animate(scene, idx, problem, dur, run, q, warnings):
        assert idx + 1 == dur
        if idx == 1:
            first_animation.set()
            # Rendering must not occupy the narration pool.
            assert last_recording.wait(5)
            warnings.append("test warning")
        rendered.append(idx)
        return run / (scene["id"] + ".mp4")

    monkeypatch.setattr(pipeline, "tts", tts)
    monkeypatch.setattr(pipeline, "scene_video", animate)
    pipeline.build(job, tmp_path)
    assert rendered[0] == 1
    assert sorted(rendered) == list(range(8))
    parts = (tmp_path / "parts/list.txt").read_text().splitlines()
    assert [Path(line[6:-1]).stem for line in parts] == ["intro", *[f"s{i}" for i in range(1, 9)]]
    status = json.loads((tmp_path / "progress.json").read_text())
    assert status["stage"] == "done"
    assert all(sc["status"] == "done" for sc in status["scenes"])
    assert status["scenes"][1]["qualityWarnings"] == ["test warning"]
    assert [sc["duration"] for sc in status["scenes"]] == [
        round(1.4 + pipeline.INTRO_SECONDS, 2), 2.4, 3.4, 4.4, 5.4, 6.4, 7.4, 8.4
    ]


@pytest.mark.parametrize("failure", ["voice", "animation"])
def test_failed_scene_drains_both_pools_and_retry_reuses_parts(job, tmp_path, monkeypatch, failure):
    def tts(scene, ref, run):
        if failure == "voice" and scene["id"] == "s3":
            raise RuntimeError("voice failed")
        return run / (scene["id"] + ".mp3")

    rendered = []

    def animate(scene, idx, problem, dur, run, q, warnings):
        rendered.append(idx)
        if failure == "animation" and idx == 2:
            raise RuntimeError("animation failed")
        return run / (scene["id"] + ".mp4")

    monkeypatch.setattr(pipeline, "tts", tts)
    monkeypatch.setattr(pipeline, "scene_video", animate)
    with pytest.raises(RuntimeError, match=f"{failure} failed"):
        pipeline.build(job, tmp_path)
    assert len(list((tmp_path / "parts").glob("*.mp4"))) == 7
    assert not (tmp_path / "final.mp4").exists()
    failure = None
    rendered.clear()
    pipeline.build(job, tmp_path)
    assert rendered == [2]
    assert (tmp_path / "final.mp4").exists()
