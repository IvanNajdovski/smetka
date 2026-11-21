"""build_silver_products.revision_days(): dm's --min-days counts flyer
revisions, not days. dm's archive held the same 353 images on 2026-11-02,
11-03 and 11-04, so its OCR misreadings all looked "seen on 3 days"."""
import json
from datetime import date

from build_silver_products import revision_days


def write(d, day, chains):
    (d / f"{day}.json").write_text(json.dumps({"date": day, "chains": {
        slug: {"files": [{"label": f"p{i}", "sha256": h} for i, h in enumerate(hs)], "errors": []}
        for slug, hs in chains.items()}}))


def test_repeat_and_returning_sets_count_once(tmp_path):
    write(tmp_path, "2026-09-28", {"dm_mk": ["a", "b"]})
    write(tmp_path, "2026-09-30", {"dm_mk": ["b", "a"]})        # same set, other order
    write(tmp_path, "2026-10-11", {"dm_mk": ["c", "d"]})
    write(tmp_path, "2026-11-02", {"dm_mk": ["a", "b"]})        # an old flyer back
    write(tmp_path, "2026-11-03", {"vero": ["x"]})              # dm not fetched
    write(tmp_path, "2026-11-04", {"dm_mk": []})                # fetch failed
    assert revision_days(["dm_mk"], tmp_path) == {date(2026, 9, 28), date(2026, 10, 11)}


def test_any_new_page_is_a_revision(tmp_path):
    write(tmp_path, "2026-11-02", {"dm_mk": ["a", "b"]})
    write(tmp_path, "2026-11-05", {"dm_mk": ["a", "c"]})
    assert revision_days(["dm_mk"], tmp_path) == {date(2026, 11, 2), date(2026, 11, 5)}


def test_text_files_are_no_revision(tmp_path):
    (tmp_path / "2026-11-08.json").write_text(json.dumps({"chains": {"dm_mk": {"files": [
        {"label": "store=national&category=k&page=1", "sha256": "a"}, {"label": "text&category=k&part=1", "sha256": "t1"}]}}}))
    (tmp_path / "2026-11-09.json").write_text(json.dumps({"chains": {"dm_mk": {"files": [
        {"label": "store=national&category=k&page=1", "sha256": "a"}, {"label": "text&category=k&part=1", "sha256": "t2"}]}}}))
    assert revision_days(["dm_mk"], tmp_path) == {date(2026, 11, 8)}


def test_printed_names_skip_the_second_day(tmp_path, monkeypatch):
    """A name in dm's own page text is exact, not an OCR reading: the 1 kg
    espresso sat a week on one flyer without silver (2026-11-15)."""
    import parse
    from build_silver_products import printed_names
    text = "ШИФРА\n159801\n159801\nНАЗИВ НА ПРОИЗВОД\nДМ БИО ЕСПРЕСО ЦЕЛИ ЗРНА 1КГ\nДМ БИО ЕСПРЕСО ЦЕЛИ ЗРНА 1КГ\n1199 ден.\n"
    blob = json.dumps([{"pages": [{"number": 1, "text": text}]}]).encode()
    monkeypatch.setattr(parse, "load_blob", lambda sha: blob)
    (tmp_path / "2026-11-15.json").write_text(json.dumps({"chains": {"dm_mk": {"files": [
        {"label": "store=national&category=k&page=1", "sha256": "a"}, {"label": "text&category=k&part=1", "sha256": "t1"}]}}}))
    assert "ДМ БИО ЕСПРЕСО ЦЕЛИ ЗРНА 1КГ" in printed_names(["dm_mk"], manifests=tmp_path)
    assert printed_names(["vero"], manifests=tmp_path) == set()
