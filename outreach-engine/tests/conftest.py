import random
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

from fulcrum_outreach import config, db
from fulcrum_outreach.engine import Engine
from tests.fakes import FakeGmail

ROOT = Path(__file__).resolve().parent.parent


@pytest.fixture
def cfg(tmp_path):
    c = config.load(ROOT / "config.example.toml")
    c.data_dir = tmp_path
    return c


@pytest.fixture
def con(cfg):
    c = db.connect(cfg.db_path)
    yield c
    c.close()


@pytest.fixture
def gmail():
    return FakeGmail()


@pytest.fixture
def engine(cfg, con, gmail, monkeypatch):
    from fulcrum_outreach import drafting

    def fake_followup(cfg, con, cid, step, total, feedback=None):
        extra = f" ({feedback})" if feedback else ""
        return f"Hi Josh, one more thought on your evening calls{extra}.\n\nWant the 3 fixes?\n\nThanks,\nLuca", []

    def fake_reply(cfg, con, cid, feedback=None):
        return "Hi Josh, here's what I'd do if it were my business:\n1. Fix one\n2. Fix two\n3. Fix three\nLuca", "yes", []

    monkeypatch.setattr(drafting, "write_followup", fake_followup)
    monkeypatch.setattr(drafting, "write_reply", fake_reply)
    monkeypatch.setattr(drafting, "classify", lambda cfg, text: {"intent": "yes", "summary": ""})
    monkeypatch.setattr(drafting, "update_summary", lambda *a, **k: None)
    return Engine(cfg, con, gmail, model_ok=True, rng=random.Random(7))


def sent_conversation(con, gmail, days_ago=4, tz="America/New_York"):
    """A lead who got the first cold email `days_ago` days ago, with no reply yet."""
    now = datetime.now(timezone.utc)
    cid = db.upsert_company(con, name="JOSH Landscape Co", domain="joshlandscape.com", country="US",
                            timezone_name=tz, card="Landscaping firm, NY, 150 staff.", origin="sheet")
    pid = db.upsert_person(con, company_id=cid, name="Joshua Schmieder", role="President",
                           email="josh@joshlandscape.com", email_status="verified")
    first = now - timedelta(days=days_ago)
    gmail.add_message("t1", "Luca Blackwell <luca@fulcrum.contact>", "First cold email body",
                      ts=int(first.timestamp() * 1000))
    con.execute("""INSERT INTO conversations(company_id, person_id, channel, stage, to_emails, subject, gmail_thread_id,
                   first_sent_at, last_message_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)""",
                (cid, pid, "email", "contacted", "josh@joshlandscape.com", "Josh, after 5pm?", "t1",
                 first.replace(microsecond=0).isoformat(), first.replace(microsecond=0).isoformat(), db.now_iso()))
    conv_id = con.execute("SELECT id FROM conversations WHERE gmail_thread_id='t1'").fetchone()["id"]
    db.add_message(con, conversation_id=conv_id, direction="out", kind="first", status="sent",
                   body="First cold email body", gmail_message_id=gmail.threads["t1"][0]["id"],
                   sent_at=first.replace(microsecond=0).isoformat())
    return conv_id
