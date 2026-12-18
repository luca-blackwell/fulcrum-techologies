"""The daily and 15-minute jobs: inbox sync, approvals, sending, follow-ups, day-14 flags, summary, Sheet mirror."""
from __future__ import annotations

import logging
import re
from datetime import datetime, timedelta, timezone

from . import db, drafting, llm, mime
from .gmail import HistoryExpired, strip_quoted
from .timing import next_slot

log = logging.getLogger("fulcrum")

LABELS = ["To approve", "Approved", "Redo", "Skip", "Scheduled", "Switch channel", "Needs you"]
PENDING = ("drafting", "to_approve", "approved", "scheduled", "redo")
BOUNCE_FROM = re.compile(r"mailer-daemon|postmaster|mail delivery subsystem", re.I)
STOP_WORDS = re.compile(r"\b(unsubscribe|remove me|stop emailing|do not (contact|email)|don'?t (contact|email)|take me off)\b", re.I)
OOO = re.compile(r"\b(out of (the )?office|on (annual )?leave|automatic reply|auto-?reply|away until)\b", re.I)


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(microsecond=0)


def parse_ts(value: str | None) -> datetime | None:
    return datetime.fromisoformat(value) if value else None


class Engine:
    def __init__(self, cfg, con, gmail, model_ok: bool | None = None, rng=None):
        self.cfg, self.con, self.gmail, self.rng = cfg, con, gmail, rng
        self.labels = gmail.label_ids([cfg.label(n) for n in LABELS])
        self._model_ok = model_ok

    # helpers ---------------------------------------------------------------
    def L(self, name: str) -> str:
        return self.labels[self.cfg.label(name)]

    @property
    def model_ok(self) -> bool:
        if self._model_ok is None:
            self._model_ok = llm.available(self.cfg)
            if not self._model_ok:
                log.warning("Local model %s not available; drafting is skipped this run", self.cfg.model)
        return self._model_ok

    def conversation_by_thread(self, thread_id: str):
        return self.con.execute("SELECT * FROM conversations WHERE gmail_thread_id=?", (thread_id,)).fetchone()

    def cancel_pending(self, conversation_id: int, reason: str) -> int:
        rows = self.con.execute(
            f"SELECT id, gmail_draft_id FROM messages WHERE conversation_id=? AND direction='out' "
            f"AND status IN ({','.join('?' * len(PENDING))})", (conversation_id, *PENDING)).fetchall()
        for r in rows:
            if r["gmail_draft_id"]:
                self.gmail.delete_draft(r["gmail_draft_id"])
            self.con.execute("UPDATE messages SET status='cancelled', note=? WHERE id=?", (reason, r["id"]))
        return len(rows)

    def create_thread_draft(self, conv, body: str) -> str:
        msgs = self.gmail.get_thread(conv["gmail_thread_id"])
        last = msgs[-1] if msgs else None
        raw = mime.compose(
            sender=self.cfg.sender, sender_name=self.cfg.sender_name,
            to=[a for a in (conv["to_emails"] or "").split(",") if a],
            subject=mime.reply_subject(conv["subject"] or (last["subject"] if last else "")),
            body=body,
            in_reply_to=last["message_id_header"] if last else None,
            references=last["references"] if last else None,
        )
        draft_id = self.gmail.create_draft(raw, thread_id=conv["gmail_thread_id"])
        self.gmail.modify_thread(conv["gmail_thread_id"], add=[self.L("To approve")])
        return draft_id

    # 1. inbox sync -----------------------------------------------------------
    def sync_inbox(self) -> dict:
        stats = {"threads": 0, "replies": 0, "bounces": 0, "manual_sends": 0}
        tracked = {r["gmail_thread_id"] for r in self.con.execute(
            "SELECT gmail_thread_id FROM conversations WHERE gmail_thread_id IS NOT NULL AND stage NOT IN ('lost','closed','won')")}
        start = db.kv_get(self.con, "history_id")
        changed: set[str] | None = None
        if start:
            try:
                changed, latest = self.gmail.changed_threads(start)
                db.kv_set(self.con, "history_id", latest)
            except HistoryExpired:
                changed = None
        if changed is None:
            db.kv_set(self.con, "history_id", self.gmail.history_id())
            changed = tracked
        for tid in changed & tracked:
            stats["threads"] += 1
            self._sync_thread(tid, stats)
        self._sync_loose_bounces(stats)
        return stats

    def _sync_thread(self, thread_id: str, stats: dict) -> None:
        conv = self.conversation_by_thread(thread_id)
        known = {r["gmail_message_id"] for r in self.con.execute(
            "SELECT gmail_message_id FROM messages WHERE conversation_id=? AND gmail_message_id IS NOT NULL", (conv["id"],))}
        for m in self.gmail.get_thread(thread_id):
            if m["id"] in known or "DRAFT" in m["labelIds"]:
                continue
            ts = datetime.fromtimestamp(m["internalDate"] / 1000, tz=timezone.utc).replace(microsecond=0).isoformat()
            if self.cfg.sender.lower() in m["from"].lower():
                db.add_message(self.con, conversation_id=conv["id"], direction="out", kind="manual", status="sent",
                               subject=m["subject"], body=mime.strip_signature(m["text"]), gmail_message_id=m["id"], sent_at=ts)
                self.con.execute("UPDATE conversations SET last_message_at=? WHERE id=?", (ts, conv["id"]))
                stats["manual_sends"] += 1
            elif BOUNCE_FROM.search(m["from"]):
                self._record_bounce(conv, m, ts)
                stats["bounces"] += 1
            else:
                self._record_reply(conv, m, ts)
                stats["replies"] += 1

    def _record_bounce(self, conv, m, ts) -> None:
        db.add_message(self.con, conversation_id=conv["id"], direction="in", kind="bounce", status="received",
                       subject=m["subject"], body=m["text"][:2000], gmail_message_id=m["id"], received_at=ts)
        failed = {a.lower() for a in re.findall(r"[\w.%+'-]+@[\w.-]+\.\w+", m["text"])}
        targets = [a for a in (conv["to_emails"] or "").split(",") if a]
        bounced = [a for a in targets if a.lower() in failed] or targets
        for addr in bounced:
            self.con.execute("UPDATE people SET email_status='bounced' WHERE lower(email)=?", (addr.lower(),))
        left = [a for a in targets if a not in bounced]
        self.con.execute("UPDATE conversations SET to_emails=? WHERE id=?", (",".join(left) or None, conv["id"]))
        if not left:
            self.con.execute("UPDATE conversations SET stage='closed' WHERE id=?", (conv["id"],))
            self.cancel_pending(conv["id"], "bounced")
        db.log_event(self.con, "bounce", f"conversation {conv['id']}: {', '.join(bounced)}")

    def _sync_loose_bounces(self, stats: dict) -> None:
        """Bounces that Gmail did not thread: match the failed address to a person."""
        for tid in self.gmail.search_threads("from:(mailer-daemon OR postmaster) newer_than:3d", limit=20):
            if self.conversation_by_thread(tid) or db.kv_get(self.con, f"bounce_seen:{tid}"):
                continue
            db.kv_set(self.con, f"bounce_seen:{tid}", "1")
            for m in self.gmail.get_thread(tid):
                for addr in {a.lower() for a in re.findall(r"[\w.%+'-]+@[\w.-]+\.\w+", m["text"])}:
                    row = self.con.execute(
                        "SELECT id FROM conversations WHERE channel='email' AND (',' || lower(to_emails) || ',') LIKE ?",
                        (f"%,{addr},%",)).fetchone()
                    if row:
                        conv = self.con.execute("SELECT * FROM conversations WHERE id=?", (row["id"],)).fetchone()
                        self._record_bounce(conv, m, db.now_iso())
                        stats["bounces"] += 1

    def _record_reply(self, conv, m, ts) -> None:
        text = strip_quoted(m["text"]) or m["text"]
        db.add_message(self.con, conversation_id=conv["id"], direction="in", kind="incoming", status="received",
                       subject=m["subject"], body=text, gmail_message_id=m["id"], received_at=ts)
        self.con.execute("UPDATE conversations SET last_message_at=? WHERE id=?", (ts, conv["id"]))
        intent = "stop" if STOP_WORDS.search(text) else "ooo" if OOO.search(text) else None
        if intent is None and self.model_ok:
            try:
                intent = drafting.classify(self.cfg, text).get("intent", "other")
            except llm.ModelUnavailable:
                intent = None
        intent = intent or "other"
        db.log_event(self.con, "reply", f"conversation {conv['id']} intent={intent}")
        if intent == "ooo":
            return  # an auto-reply: follow-ups carry on
        self.cancel_pending(conv["id"], f"they replied ({intent})")
        if intent == "stop":
            self.con.execute("UPDATE conversations SET stage='closed' WHERE id=?", (conv["id"],))
            return
        self.con.execute("UPDATE conversations SET stage='replied' WHERE id=?", (conv["id"],))
        if self.model_ok:
            drafting.update_summary(self.cfg, self.con, conv["id"], text, "them")
        self.draft_reply(conv["id"])

    # 2. drafting -------------------------------------------------------------
    def draft_reply(self, conversation_id: int, feedback: str | None = None) -> int | None:
        conv = self.con.execute("SELECT * FROM conversations WHERE id=?", (conversation_id,)).fetchone()
        if not self.model_ok:
            self.gmail.modify_thread(conv["gmail_thread_id"], add=[self.L("Needs you")])
            return None
        try:
            body, intent, problems = drafting.write_reply(self.cfg, self.con, conversation_id, feedback)
        except llm.ModelUnavailable:
            self.gmail.modify_thread(conv["gmail_thread_id"], add=[self.L("Needs you")])
            return None
        draft_id = self.create_thread_draft(conv, body)
        return db.add_message(self.con, conversation_id=conversation_id, direction="out", kind="reply", status="to_approve",
                              body=body, gmail_draft_id=draft_id,
                              note=("rule problems: " + "; ".join(problems)) if problems else None)

    def draft_due_followups(self, now: datetime | None = None, limit: int = 60) -> int:
        now = now or utcnow()
        days = self.cfg.follow_up_days
        made = 0
        rows = self.con.execute(
            """SELECT c.* FROM conversations c WHERE c.channel='email' AND c.stage='contacted'
               AND c.gmail_thread_id IS NOT NULL AND c.first_sent_at IS NOT NULL AND c.to_emails IS NOT NULL""").fetchall()
        for conv in rows:
            if made >= limit or not self.model_ok:
                break
            pending = self.con.execute(
                f"SELECT 1 FROM messages WHERE conversation_id=? AND direction='out' AND status IN ({','.join('?' * len(PENDING))})",
                (conv["id"], *PENDING)).fetchone()
            if pending:
                continue
            done = self.con.execute(
                "SELECT COUNT(*) n FROM messages WHERE conversation_id=? AND direction='out' AND status='sent' AND kind IN ('followup','manual')",
                (conv["id"],)).fetchone()["n"]
            step = done + 1
            if step > len(days):
                continue
            if (now - parse_ts(conv["first_sent_at"])).days < days[step - 1]:
                continue
            try:
                body, problems = drafting.write_followup(self.cfg, self.con, conv["id"], step, len(days))
            except llm.ModelUnavailable:
                self._model_ok = False
                break
            draft_id = self.create_thread_draft(conv, body)
            db.add_message(self.con, conversation_id=conv["id"], direction="out", kind="followup", step=step,
                           status="to_approve", body=body, gmail_draft_id=draft_id,
                           note=("rule problems: " + "; ".join(problems)) if problems else None)
            made += 1
        return made

    # 3. approvals ----------------------------------------------------------------
    def process_approvals(self, now: datetime | None = None) -> dict:
        now = now or utcnow()
        stats = {"approved": 0, "redo": 0, "skipped": 0}
        for label, handler, key in (("Skip", self._skip, "skipped"), ("Redo", self._redo, "redo"),
                                    ("Approved", self._approve, "approved")):
            for tid in self.gmail.threads_with_label(self.L(label)):
                conv = self.conversation_by_thread(tid)
                msg = conv and self.con.execute(
                    "SELECT * FROM messages WHERE conversation_id=? AND status='to_approve' ORDER BY id DESC LIMIT 1",
                    (conv["id"],)).fetchone()
                if not msg:
                    self.gmail.modify_thread(tid, remove=[self.L(label)])
                    continue
                handler(conv, msg, now)
                stats[key] += 1
        return stats

    def _current_text(self, msg) -> tuple[str | None, list[str]]:
        draft = self.gmail.get_draft(msg["gmail_draft_id"]) if msg["gmail_draft_id"] else None
        if draft is None:
            return None, []
        text = mime.strip_signature(draft["text"])
        notes = [ln.lstrip("/").strip() for ln in text.splitlines() if ln.strip().startswith("//")]
        body = "\n".join(ln for ln in text.splitlines() if not ln.strip().startswith("//")).strip()
        return body, notes

    def _approve(self, conv, msg, now) -> None:
        body, notes = self._current_text(msg)
        if notes:  # a // note means Luca wants a rewrite, whatever label he used
            return self._redo(conv, msg, now)
        tid = conv["gmail_thread_id"]
        if body is None:
            self.con.execute("UPDATE messages SET status='cancelled', note='draft deleted or sent by hand' WHERE id=?", (msg["id"],))
            self.gmail.modify_thread(tid, remove=[self.L("Approved"), self.L("To approve")])
            return
        if _norm(body) != _norm(msg["body"] or ""):
            self.con.execute("INSERT INTO feedback(message_id, kind, before, after, created_at) VALUES (?,?,?,?,?)",
                             (msg["id"], "edit", msg["body"], body, db.now_iso()))
        company = self.con.execute("SELECT timezone FROM companies WHERE id=?", (conv["company_id"],)).fetchone()
        taken = [parse_ts(r["scheduled_for"]) for r in self.con.execute(
            "SELECT scheduled_for FROM messages WHERE status='scheduled' AND scheduled_for IS NOT NULL")]
        slot = next_slot(company["timezone"] or self.cfg.home_timezone, now, taken,
                         window_start=self.cfg.window_start, window_end=self.cfg.window_end,
                         min_gap_minutes=self.cfg.min_gap_minutes, weekdays_only=self.cfg.weekdays_only, rng=self.rng)
        self.con.execute("UPDATE messages SET status='scheduled', body=?, scheduled_for=? WHERE id=?",
                         (body, slot.isoformat(), msg["id"]))
        self.gmail.modify_thread(tid, add=[self.L("Scheduled")], remove=[self.L("Approved"), self.L("To approve")])

    def _redo(self, conv, msg, now) -> None:
        body, notes = self._current_text(msg)
        note = " ".join(notes) or "Rewrite it differently."
        self.con.execute("INSERT INTO feedback(message_id, kind, note, before, after, created_at) VALUES (?,?,?,?,?,?)",
                         (msg["id"], "redo", note, msg["body"], body, db.now_iso()))
        if msg["gmail_draft_id"]:
            self.gmail.delete_draft(msg["gmail_draft_id"])
        self.con.execute("UPDATE messages SET status='redo', note=? WHERE id=?", (note, msg["id"]))
        self.gmail.modify_thread(conv["gmail_thread_id"], remove=[self.L("Redo"), self.L("Approved"), self.L("To approve")])
        if not self.model_ok:
            self.gmail.modify_thread(conv["gmail_thread_id"], add=[self.L("Needs you")])
            return
        if msg["kind"] == "followup":
            new_body, problems = drafting.write_followup(self.cfg, self.con, conv["id"], msg["step"],
                                                         len(self.cfg.follow_up_days), feedback=note)
            draft_id = self.create_thread_draft(conv, new_body)
            db.add_message(self.con, conversation_id=conv["id"], direction="out", kind="followup", step=msg["step"],
                           status="to_approve", body=new_body, gmail_draft_id=draft_id,
                           note=("rule problems: " + "; ".join(problems)) if problems else None)
        else:
            self.draft_reply(conv["id"], feedback=note)

    def _skip(self, conv, msg, now) -> None:
        if msg["gmail_draft_id"]:
            self.gmail.delete_draft(msg["gmail_draft_id"])
        self.con.execute("UPDATE messages SET status='skipped' WHERE id=?", (msg["id"],))
        self.con.execute("INSERT INTO feedback(message_id, kind, before, created_at) VALUES (?,?,?,?)",
                         (msg["id"], "skip", msg["body"], db.now_iso()))
        self.con.execute("UPDATE conversations SET stage='paused' WHERE id=?", (conv["id"],))
        self.gmail.modify_thread(conv["gmail_thread_id"], remove=[self.L("Skip"), self.L("To approve"), self.L("Approved")])

    # 4. sending ----------------------------------------------------------------
    def send_due(self, now: datetime | None = None) -> int:
        now = now or utcnow()
        sent = 0
        rows = self.con.execute(
            "SELECT m.*, c.gmail_thread_id FROM messages m JOIN conversations c ON c.id=m.conversation_id "
            "WHERE m.status='scheduled' AND m.scheduled_for <= ? ORDER BY m.scheduled_for", (now.isoformat(),)).fetchall()
        for msg in rows:
            if not self.gmail.get_draft(msg["gmail_draft_id"]):
                self.con.execute("UPDATE messages SET status='failed', note='draft no longer in Gmail' WHERE id=?", (msg["id"],))
                continue
            res = self.gmail.send_draft(msg["gmail_draft_id"])
            ts = db.now_iso()
            self.con.execute("UPDATE messages SET status='sent', sent_at=?, gmail_message_id=? WHERE id=?",
                             (ts, res.get("id"), msg["id"]))
            self.con.execute("UPDATE conversations SET last_message_at=? WHERE id=?", (ts, msg["conversation_id"]))
            self.gmail.modify_thread(msg["gmail_thread_id"], remove=[self.L("Scheduled")])
            if self.model_ok:
                drafting.update_summary(self.cfg, self.con, msg["conversation_id"], msg["body"] or "", "Luca")
            sent += 1
        return sent

    # 5. day-14 flag (no model, no tokens) -------------------------------------------
    def flag_switch_channel(self, now: datetime | None = None) -> int:
        now = now or utcnow()
        cutoff = (now - timedelta(days=self.cfg.switch_channel_day)).isoformat()
        rows = self.con.execute(
            """SELECT c.* FROM conversations c WHERE c.channel='email' AND c.stage='contacted' AND c.flagged_at IS NULL
               AND c.first_sent_at IS NOT NULL AND c.first_sent_at <= ?
               AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id=c.id AND m.direction='in' AND m.kind='incoming')""",
            (cutoff,)).fetchall()
        for conv in rows:
            self.con.execute("UPDATE conversations SET flagged_at=? WHERE id=?", (now.isoformat(), conv["id"]))
            self.gmail.modify_thread(conv["gmail_thread_id"], add=[self.L("Switch channel")])
            db.log_event(self.con, "switch_flag", f"conversation {conv['id']}")
        return len(rows)

    # 6. daily summary ------------------------------------------------------------------
    def daily_summary(self, now: datetime | None = None, send: bool = True) -> str:
        now = now or utcnow()
        since = (now - timedelta(hours=24)).isoformat()
        q = lambda sql, *a: self.con.execute(sql, a).fetchone()[0]  # noqa: E731
        lines = [
            f"Sent in the last 24 hours: {q('SELECT COUNT(*) FROM messages WHERE status=? AND sent_at>=?', 'sent', since)}",
            f"Replies: {q('SELECT COUNT(*) FROM messages WHERE kind=? AND received_at>=?', 'incoming', since)}",
            f"Bounces: {q('SELECT COUNT(*) FROM messages WHERE kind=? AND received_at>=?', 'bounce', since)}",
            f"Waiting for your approval in Gmail: {q('SELECT COUNT(*) FROM messages WHERE status=?', 'to_approve')}",
            f"Scheduled to send: {q('SELECT COUNT(*) FROM messages WHERE status=?', 'scheduled')}",
            f"New day-14 flags (try LinkedIn, a 2nd email or Instagram): {q('SELECT COUNT(*) FROM conversations WHERE flagged_at>=?', since)}",
            f"Errors: {q('SELECT COUNT(*) FROM events WHERE kind=? AND at>=?', 'error', since)}",
        ]
        flagged = self.con.execute(
            "SELECT co.name FROM conversations c JOIN companies co ON co.id=c.company_id WHERE c.flagged_at>=? LIMIT 20", (since,)).fetchall()
        if flagged:
            lines.append("\nFlagged today: " + ", ".join(r["name"] for r in flagged))
        text = "Fulcrum outreach, daily summary\n\n" + "\n".join(lines) + "\n\nApprove drafts by changing the label in Gmail: Fulcrum/Approved, Fulcrum/Redo (write // and your note on the first line) or Fulcrum/Skip."
        if send:
            from email.message import EmailMessage
            em = EmailMessage()
            em["From"], em["To"] = self.cfg.sender, self.cfg.summary_to
            em["Subject"] = f"Outreach summary {now.astimezone().strftime('%d %b')}"
            em.set_content(text)
            self.gmail.send_message(em.as_bytes())
        return text

    # 7. Sheet mirror ---------------------------------------------------------------------
    def pipeline_rows(self) -> list[list[str]]:
        rows = [["Company", "Person", "Channel", "Stage", "First sent", "Last message", "Follow-ups sent",
                 "Waiting for you", "Day-14 flag", "Country"]]
        for r in self.con.execute(
            """SELECT co.name company, p.name person, c.channel, c.stage, c.first_sent_at, c.last_message_at, c.flagged_at,
                      co.country,
                      (SELECT COUNT(*) FROM messages m WHERE m.conversation_id=c.id AND m.kind='followup' AND m.status='sent') fu,
                      (SELECT COUNT(*) FROM messages m WHERE m.conversation_id=c.id AND m.status='to_approve') wait
               FROM conversations c JOIN companies co ON co.id=c.company_id LEFT JOIN people p ON p.id=c.person_id
               ORDER BY c.last_message_at DESC NULLS LAST, co.name"""):
            rows.append([r["company"], r["person"] or "", r["channel"], r["stage"], (r["first_sent_at"] or "")[:10],
                         (r["last_message_at"] or "")[:10], str(r["fu"]), "Yes" if r["wait"] else "",
                         "Yes" if r["flagged_at"] else "", r["country"] or ""])
        return rows


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", text or "").strip()
