"""SQLite storage: the single record of every company, person, conversation and message."""
from __future__ import annotations

import sqlite3
from datetime import datetime, timezone
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS companies (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    website TEXT,
    domain TEXT UNIQUE,
    country TEXT,
    region TEXT,
    timezone TEXT,
    niche TEXT,
    score INTEGER,
    source_url TEXT,
    card TEXT,                 -- short company card the model reads (~120 words)
    card_updated TEXT,
    linkedin_url TEXT,
    instagram_url TEXT,
    origin TEXT,               -- 'sheet' or 'finder'
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS people (
    id INTEGER PRIMARY KEY,
    company_id INTEGER REFERENCES companies(id),
    name TEXT,
    role TEXT,
    email TEXT,
    email_status TEXT,         -- published / verified / likely / bounced
    linkedin_url TEXT,
    instagram_url TEXT,
    card TEXT,                 -- short person card (~80 words)
    created_at TEXT NOT NULL,
    UNIQUE(company_id, email)
);
CREATE TABLE IF NOT EXISTS conversations (
    id INTEGER PRIMARY KEY,
    company_id INTEGER NOT NULL REFERENCES companies(id),
    person_id INTEGER REFERENCES people(id),
    channel TEXT NOT NULL,     -- email / linkedin / instagram
    stage TEXT NOT NULL,       -- new, contacted, replied, call_booked, won, lost, paused, closed, switch_channel
    to_emails TEXT,            -- comma separated, email channel only
    subject TEXT,
    gmail_thread_id TEXT UNIQUE,
    summary TEXT,              -- rolling summary (~120 words), rewritten after every message
    first_sent_at TEXT,
    last_message_at TEXT,
    flagged_at TEXT,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY,
    conversation_id INTEGER NOT NULL REFERENCES conversations(id),
    direction TEXT NOT NULL,   -- out / in
    kind TEXT NOT NULL,        -- first / followup / reply / switch / incoming / bounce
    step INTEGER,              -- follow-up number (1..n)
    subject TEXT,
    body TEXT,
    status TEXT NOT NULL,      -- drafting, to_approve, approved, scheduled, sent, received, redo, skipped, cancelled, failed
    gmail_message_id TEXT UNIQUE,
    gmail_draft_id TEXT,
    scheduled_for TEXT,
    sent_at TEXT,
    received_at TEXT,
    note TEXT,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS feedback (
    id INTEGER PRIMARY KEY,
    message_id INTEGER REFERENCES messages(id),
    kind TEXT NOT NULL,        -- edit / redo / skip
    note TEXT,
    before TEXT,
    after TEXT,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY,
    at TEXT NOT NULL,
    kind TEXT NOT NULL,
    detail TEXT
);
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT);
CREATE INDEX IF NOT EXISTS ix_msg_status ON messages(status);
CREATE INDEX IF NOT EXISTS ix_conv_stage ON conversations(stage);
"""

ACTIVE_STAGES = ("contacted",)


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def connect(path: str | Path) -> sqlite3.Connection:
    con = sqlite3.connect(str(path), timeout=30)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    con.execute("PRAGMA journal_mode = WAL")
    con.executescript(SCHEMA)
    return con


def log_event(con: sqlite3.Connection, kind: str, detail: str = "") -> None:
    con.execute("INSERT INTO events(at, kind, detail) VALUES (?,?,?)", (now_iso(), kind, detail))


def kv_get(con: sqlite3.Connection, key: str, default: str | None = None) -> str | None:
    row = con.execute("SELECT value FROM kv WHERE key=?", (key,)).fetchone()
    return row["value"] if row else default


def kv_set(con: sqlite3.Connection, key: str, value: str) -> None:
    con.execute("INSERT INTO kv(key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", (key, value))


def upsert_company(con, *, name, domain=None, website=None, country=None, region=None, timezone_name=None,
                   niche=None, score=None, source_url=None, card=None, origin="finder") -> int:
    if domain:
        row = con.execute("SELECT id FROM companies WHERE domain=?", (domain,)).fetchone()
        if row:
            return row["id"]
    else:
        row = con.execute("SELECT id FROM companies WHERE lower(name)=lower(?)", (name,)).fetchone()
        if row:
            return row["id"]
    cur = con.execute(
        """INSERT INTO companies(name, website, domain, country, region, timezone, niche, score, source_url,
           card, card_updated, origin, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        (name, website, domain, country, region, timezone_name, niche, score, source_url, card,
         now_iso() if card else None, origin, now_iso()),
    )
    return cur.lastrowid


def upsert_person(con, *, company_id, name=None, role=None, email=None, email_status=None, card=None) -> int:
    if email:
        row = con.execute("SELECT id FROM people WHERE company_id=? AND lower(email)=lower(?)", (company_id, email)).fetchone()
        if row:
            return row["id"]
    elif name:
        row = con.execute("SELECT id FROM people WHERE company_id=? AND name=?", (company_id, name)).fetchone()
        if row:
            return row["id"]
    cur = con.execute(
        "INSERT INTO people(company_id, name, role, email, email_status, card, created_at) VALUES (?,?,?,?,?,?,?)",
        (company_id, name, role, email, email_status, card, now_iso()),
    )
    return cur.lastrowid


def add_message(con, *, conversation_id, direction, kind, status, subject=None, body=None, step=None,
                gmail_message_id=None, gmail_draft_id=None, scheduled_for=None, sent_at=None,
                received_at=None, note=None) -> int:
    cur = con.execute(
        """INSERT INTO messages(conversation_id, direction, kind, step, subject, body, status, gmail_message_id,
           gmail_draft_id, scheduled_for, sent_at, received_at, note, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        (conversation_id, direction, kind, step, subject, body, status, gmail_message_id, gmail_draft_id,
         scheduled_for, sent_at, received_at, note, now_iso()),
    )
    return cur.lastrowid
