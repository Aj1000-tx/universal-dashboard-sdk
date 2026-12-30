from app.core.config import Settings
from app.storage.sources import Sources
from scripts.seed_demo import build, seed, uid, BASE
from app.providers.source import Source


def test_reseed_and_recover(tmp_path):
    settings = Settings(db=tmp_path / "demo.sqlite3")
    storage = Sources(settings.db)
    config, queries = build()
    sources = {
        "postgres": Source(name="SQL", kind="postgresql", host="localhost", database="sales", username="reader"),
        "rest": Source(name="REST", kind="rest", url=BASE + "/demo/sales"),
    }
    if "upstream" in queries:
        sources["card"] = Source(name="Snapshot", kind="rest", url=BASE + "/demo/card")
    seed(settings, storage, sources)
    with storage.transaction() as db:
        db.execute("UPDATE dashboards SET name='Draft', is_published=0")
    seed(settings, storage, sources)
    with storage.transaction() as db:
        assert db.execute("SELECT name,is_published FROM dashboards").fetchall() == [("Draft", 0)]
    seed(settings, storage, sources, True)
    with storage.transaction() as db:
        assert db.execute("SELECT id,name,is_published FROM dashboards").fetchall() == [
            (uid("dashboard"), config["title"], 1)]
        assert db.execute("SELECT count(*) FROM saved_questions").fetchone()[0] == 5
        assert db.execute("SELECT count(*) FROM data_sources").fetchone()[0] == len(sources)
    assert len(config["widgets"]) == 5 and len(config["filters"]) == 2
    assert all(len(w["filterMappings"]) == 3 for w in config["widgets"])
