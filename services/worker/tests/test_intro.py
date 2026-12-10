import ast

from pipeline import intro_latex, intro_plain


def rendered_text(expression: str) -> str:
    return ast.parse(expression, mode="eval").body.args[0].value


def test_intro_typesets_escaped_percent_and_undelimited_units():
    text = r"A 4\,V source transfers 75\% of its energy. Find the speed in m s^-1."
    tex = rendered_text(intro_latex(text))
    assert r"4\,V" in tex
    assert r"75\%" in tex
    assert r"75\\%" not in tex
    assert r"m s$^{-1}$" in tex


def test_intro_preserves_delimited_math_and_escapes_literal_prose():
    text = r"Use $v=3\,\mathrm{m\,s^{-1}}$ & find 75% of it."
    tex = rendered_text(intro_latex(text))
    assert r"$v=3\,\mathrm{m\,s^{-1}}$ \& find 75\%" in tex


def test_intro_fallback_formats_units_and_percent_without_tex():
    text = r"A 4\,V source transfers 75\% of its energy. Find the speed in $m\,s^{-1}$."
    display = rendered_text(intro_plain(text, cell=True))
    assert display == "A 4\u2009V source transfers 75% of its energy. Find the speed in m\u2009s⁻¹."
