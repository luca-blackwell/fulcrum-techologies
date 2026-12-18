"""Command line: python -m fulcrum_outreach <command>. Windows Task Scheduler runs 'morning' and 'tick'."""
from __future__ import annotations

import argparse
import logging
import os
import sys
import time
import traceback
from datetime import datetime
from logging.handlers import RotatingFileHandler
from zoneinfo import ZoneInfo

from . import config as config_mod
from . import db, llm

log = logging.getLogger("fulcrum")


def setup_logging(cfg) -> None:
    log.setLevel(logging.INFO)
    if log.handlers:
        return
    fmt = logging.Formatter("%(asctime)s %(levelname)s %(message)s")
    fh = RotatingFileHandler(cfg.data_dir / "outreach.log", maxBytes=2_000_000, backupCount=3, encoding="utf-8")
    fh.setFormatter(fmt)
    log.addHandler(fh)
    if sys.stdout and sys.stdout.isatty():
        sh = logging.StreamHandler(sys.stdout)
        sh.setFormatter(fmt)
        log.addHandler(sh)


class RunLock:
    """Stops two scheduled runs from overlapping (a stale lock older than 45 minutes is ignored)."""

    def __init__(self, path):
        self.path = path

    def __enter__(self):
        if self.path.exists() and time.time() - self.path.stat().st_mtime < 45 * 60:
            raise SystemExit("Another run is in progress; skipping.")
        self.path.write_text(str(os.getpid()))
        return self

    def __exit__(self, *exc):
        self.path.unlink(missing_ok=True)


def _clients(cfg, interactive=False):
    from .gmail import Gmail, Sheets, get_credentials

    creds = get_credentials(cfg, interactive=interactive)
    return Gmail(creds), Sheets(creds)


def _engine(cfg, con):
    from .engine import Engine

    gmail, sheets = _clients(cfg)
    return Engine(cfg, con, gmail), sheets


def cmd_auth(cfg, args):
    gmail, _ = _clients(cfg, interactive=True)
    from .engine import LABELS

    gmail.label_ids([cfg.label(n) for n in LABELS])
    print(f"Signed in. Gmail labels ready under '{cfg.label_prefix}/'.")


def cmd_import(cfg, args):
    from .importer import import_rows, rows_from_sheet

    gmail, sheets = _clients(cfg)
    values = sheets.read(cfg.spreadsheet_id, f"'{cfg.leads_tab}'!A1:H600")
    rows = rows_from_sheet(values)
    with db.connect(cfg.db_path) as con:
        stats = import_rows(con, rows, gmail=None if args.no_gmail else gmail, sender=cfg.sender)
    print(f"Read {len(rows)} lead rows. {stats}")


def _run(cfg, steps):
    with RunLock(cfg.data_dir / "run.lock"), db.connect(cfg.db_path) as con:
        engine, sheets = _engine(cfg, con)
        for name, fn in steps(engine, sheets, con):
            try:
                result = fn()
                log.info("%s: %s", name, result)
                con.commit()
            except Exception as err:  # keep going: one failing step must not stop sending
                con.rollback()
                db.log_event(con, "error", f"{name}: {err}")
                con.commit()
                log.error("%s failed: %s\n%s", name, err, traceback.format_exc())


def _local_now(cfg):
    return datetime.now(ZoneInfo(cfg.home_timezone))


def cmd_morning(cfg, args):
    _run(cfg, lambda e, s, con: [
        ("sync", e.sync_inbox),
        ("approvals", e.process_approvals),
        ("flag day 14", e.flag_switch_channel),
        ("follow-up drafts", e.draft_due_followups),
        ("send", e.send_due),
    ])


def cmd_tick(cfg, args):
    def steps(e, sheets, con):
        out = [("sync", e.sync_inbox), ("approvals", e.process_approvals), ("send", e.send_due)]
        now, today = _local_now(cfg), _local_now(cfg).date().isoformat()
        if now.hour >= 18 and db.kv_get(con, "summary_sent") != today:
            out.append(("summary", lambda: (e.daily_summary(), db.kv_set(con, "summary_sent", today))[1]))
        if now.hour >= 23 and db.kv_get(con, "nightly_done") != today:
            out.append(("mirror", lambda: sheets.replace(cfg.spreadsheet_id, cfg.pipeline_tab, e.pipeline_rows())))
            out.append(("backup", lambda: _backup(cfg)))
            out.append(("nightly mark", lambda: db.kv_set(con, "nightly_done", today)))
        return out

    _run(cfg, steps)


def _backup(cfg):
    folder = cfg.data_dir / "backups"
    folder.mkdir(exist_ok=True)
    target = folder / f"outreach-{datetime.now():%Y-%m-%d}.db"
    with db.connect(cfg.db_path) as src, db.connect(target) as dst:
        src.backup(dst)
    for old in sorted(folder.glob("outreach-*.db"))[:-14]:
        old.unlink()
    return str(target)


def cmd_summary(cfg, args):
    with db.connect(cfg.db_path) as con:
        engine, _ = _engine(cfg, con)
        print(engine.daily_summary(send=not args.print_only))


def cmd_mirror(cfg, args):
    with db.connect(cfg.db_path) as con:
        engine, sheets = _engine(cfg, con)
        rows = engine.pipeline_rows()
        sheets.replace(cfg.spreadsheet_id, cfg.pipeline_tab, rows)
        print(f"Wrote {len(rows) - 1} rows to the {cfg.pipeline_tab} tab.")


def cmd_status(cfg, args):
    with db.connect(cfg.db_path) as con:
        for label, sql in [
            ("Companies", "SELECT COUNT(*) FROM companies"),
            ("Conversations", "SELECT COUNT(*) FROM conversations"),
            ("Waiting for approval", "SELECT COUNT(*) FROM messages WHERE status='to_approve'"),
            ("Scheduled", "SELECT COUNT(*) FROM messages WHERE status='scheduled'"),
            ("Sent", "SELECT COUNT(*) FROM messages WHERE status='sent'"),
            ("Replies", "SELECT COUNT(*) FROM messages WHERE kind='incoming'"),
            ("Day-14 flags", "SELECT COUNT(*) FROM conversations WHERE flagged_at IS NOT NULL"),
        ]:
            print(f"{label}: {con.execute(sql).fetchone()[0]}")
        for row in con.execute("SELECT stage, COUNT(*) n FROM conversations GROUP BY stage ORDER BY n DESC"):
            print(f"  stage {row['stage']}: {row['n']}")
    print(f"Local model {cfg.model}: {'ready' if llm.available(cfg) else 'NOT available (is Ollama running?)'}")


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(prog="fulcrum_outreach")
    parser.add_argument("--config", default=None)
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("auth", help="sign in to Google once and create the Gmail labels")
    p = sub.add_parser("import-leads", help="import the Leads tab and link sent emails")
    p.add_argument("--no-gmail", action="store_true", help="skip linking Gmail threads")
    sub.add_parser("morning", help="06:00 job: sync, approvals, day-14 flags, follow-up drafts, send")
    sub.add_parser("tick", help="15-minute job: sync, approvals, send; summary at 18:00; mirror and backup at 23:00")
    p = sub.add_parser("summary", help="send the daily summary now")
    p.add_argument("--print-only", action="store_true")
    sub.add_parser("mirror", help="write the Pipeline tab now")
    sub.add_parser("status", help="counts and model check")
    args = parser.parse_args(argv)
    cfg = config_mod.load(args.config)
    setup_logging(cfg)
    handlers = {"auth": cmd_auth, "import-leads": cmd_import, "morning": cmd_morning, "tick": cmd_tick,
                "summary": cmd_summary, "mirror": cmd_mirror, "status": cmd_status}
    handlers[args.cmd](cfg, args)
    return 0
