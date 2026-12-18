import pytest
import manim_kit as kit


@pytest.mark.parametrize("direction", [kit.RIGHT, kit.DOWN])
def test_layout_keeps_large_blocks_separate_below_title(direction):
    title = kit.Rectangle(width=8, height=1).shift(3 * kit.UP)
    diagram = kit.VGroup(kit.Circle(), kit.Dot(kit.RIGHT))
    equations = kit.Rectangle(width=14, height=8)
    group = kit.layout_content(diagram, equations, title=title, direction=direction)
    assert group.get_left()[0] >= -6.30001
    assert group.get_right()[0] <= 6.30001
    assert group.get_top()[1] <= title.get_bottom()[1] - 0.29999
    assert group.get_bottom()[1] >= -3.40001
    assert diagram.get_boundary_point(direction) @ direction < equations.get_boundary_point(-direction) @ direction
    assert diagram[1].get_center()[0] == pytest.approx(diagram[0].get_right()[0])


def test_wait_guards_only_zero_and_keeps_manim_options(monkeypatch):
    calls = []
    monkeypatch.setattr(kit.Scene, "play", lambda self, anim: calls.append(anim))
    scene = kit.Scene()
    scene.wait(0, frozen_frame=True)
    assert calls[-1].run_time == pytest.approx(1 / kit.config.frame_rate)
    assert calls[-1].is_static_wait is True
    scene.wait(2.5)
    assert calls[-1].run_time == 2.5
    with pytest.raises(ValueError):
        scene.wait(-1)
