"""archiver's per-store download progress (the admin's store list)."""
import archiver


def test_counts_pages_per_store(monkeypatch):
    saved = []
    monkeypatch.setattr(archiver.run_log, "chain_archive_progress", lambda chain, p: saved.append((chain, p)))
    targets = [("index", "u0"), ("store=1&page=1", "u1"), ("store=1&page=2", "u2"), ("store=73 (Радовиш)", "u3")]
    progress = archiver.StoreProgress("vero", targets)
    assert saved[-1] == ("vero", {"1": [0, 2, 0], "73": [0, 1, 0]})
    progress.done(targets[0], True)  # not a store page
    progress.done(targets[1], True)
    progress.done(targets[3], False)
    progress.save(force=True)
    assert saved[-1] == ("vero", {"1": [1, 2, 0], "73": [0, 1, 1]})


def test_no_store_labels_saves_nothing(monkeypatch):
    saved = []
    monkeypatch.setattr(archiver.run_log, "chain_archive_progress", lambda chain, p: saved.append(p))
    archiver.StoreProgress("dm_mk", [("text&category=a&part=1", "u")])
    assert saved == []
