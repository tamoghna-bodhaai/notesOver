import pymupdf
import pytest

from split_source import split


def make(path, pages, **save):
    with pymupdf.open() as doc:
        for n in range(pages):
            doc.new_page().insert_text((72, 72), f"page {n + 1}")
        doc.save(path, **save)


def test_one_file_per_page_in_order(tmp_path):
    make(tmp_path / "in.pdf", 3)
    assert split(tmp_path / "in.pdf", tmp_path / "out") == 3
    files = sorted((tmp_path / "out").iterdir())
    assert [f.name for f in files] == ["0001.pdf", "0002.pdf", "0003.pdf"]
    for n, f in enumerate(files, 1):
        with pymupdf.open(f) as doc:
            assert doc.page_count == 1 and f"page {n}" in doc[0].get_text()


def test_too_many_pages_writes_nothing(tmp_path):
    make(tmp_path / "in.pdf", 4)
    assert split(tmp_path / "in.pdf", tmp_path / "out", max_pages=3) == 4
    assert not (tmp_path / "out").exists()


def test_locked_and_damaged_files_explain_themselves(tmp_path):
    make(tmp_path / "locked.pdf", 1, encryption=pymupdf.PDF_ENCRYPT_AES_256, user_pw="x", owner_pw="y")
    with pytest.raises(ValueError, match="password"):
        split(tmp_path / "locked.pdf", tmp_path / "out")
    (tmp_path / "bad.pdf").write_bytes(b"not a pdf")
    with pytest.raises(ValueError, match="damaged"):
        split(tmp_path / "bad.pdf", tmp_path / "out")
