from datetime import datetime, timedelta, timezone

from fulcrum_outreach import db
from tests.conftest import sent_conversation


def L(gmail, name):
    return gmail.labels[f"Fulcrum/{name}"]


def test_followup_is_drafted_in_thread_and_waits_for_approval(engine, con, gmail):
    sent_conversation(con, gmail, days_ago=4)
    assert engine.draft_due_followups() == 1
    msg = con.execute("SELECT * FROM messages WHERE kind='followup'").fetchone()
    assert msg["status"] == "to_approve" and msg["step"] == 1
    draft = gmail.drafts[msg["gmail_draft_id"]]
    assert draft["threadId"] == "t1" and draft["subject"] == "Re: Josh, after 5pm?"
    assert draft["in_reply_to"]  # threads under the first email
    assert L(gmail, "To approve") in gmail.thread_labels["t1"]
    assert gmail.sent == []  # nothing sent without approval
    assert engine.draft_due_followups() == 0  # no duplicate while one is pending


def test_no_followup_before_day_3(engine, con, gmail):
    sent_conversation(con, gmail, days_ago=2)
    assert engine.draft_due_followups() == 0


def test_approved_draft_is_scheduled_in_their_morning_then_sent(engine, con, gmail):
    sent_conversation(con, gmail, days_ago=4)
    engine.draft_due_followups()
    gmail.apply("t1", "Fulcrum/Approved")
    assert engine.process_approvals()["approved"] == 1
    msg = con.execute("SELECT * FROM messages WHERE kind='followup'").fetchone()
    assert msg["status"] == "scheduled"
    slot = datetime.fromisoformat(msg["scheduled_for"])
    local = slot.astimezone(__import__("zoneinfo").ZoneInfo("America/New_York"))
    assert local.weekday() < 5 and (7, 40) <= (local.hour, local.minute) <= (10, 20)
    assert L(gmail, "Scheduled") in gmail.thread_labels["t1"] and L(gmail, "Approved") not in gmail.thread_labels["t1"]
    assert engine.send_due(now=slot - timedelta(minutes=1)) == 0
    assert engine.send_due(now=slot + timedelta(minutes=1)) == 1
    assert con.execute("SELECT status FROM messages WHERE id=?", (msg["id"],)).fetchone()["status"] == "sent"
    assert len(gmail.sent) == 1


def test_luca_edit_is_sent_and_saved_as_feedback(engine, con, gmail):
    sent_conversation(con, gmail, days_ago=4)
    engine.draft_due_followups()
    msg = con.execute("SELECT * FROM messages WHERE kind='followup'").fetchone()
    gmail.edit_draft(msg["gmail_draft_id"], "Hi Josh, shorter version.\n\nThanks,\nLuca")
    gmail.apply("t1", "Fulcrum/Approved")
    engine.process_approvals()
    fb = con.execute("SELECT * FROM feedback").fetchone()
    assert fb["kind"] == "edit" and "shorter version" in fb["after"]
    assert "shorter version" in con.execute("SELECT body FROM messages WHERE id=?", (msg["id"],)).fetchone()["body"]


def test_redo_with_note_rewrites_with_feedback(engine, con, gmail):
    sent_conversation(con, gmail, days_ago=4)
    engine.draft_due_followups()
    old = con.execute("SELECT * FROM messages WHERE kind='followup'").fetchone()
    gmail.edit_draft(old["gmail_draft_id"], "// mention their new depot\nHi Josh, old text.\n\nThanks,\nLuca")
    gmail.apply("t1", "Fulcrum/Redo")
    assert engine.process_approvals()["redo"] == 1
    assert old["gmail_draft_id"] not in gmail.drafts
    new = con.execute("SELECT * FROM messages WHERE status='to_approve'").fetchone()
    assert "mention their new depot" in new["body"]
    assert con.execute("SELECT note FROM feedback WHERE kind='redo'").fetchone()["note"] == "mention their new depot"
    assert L(gmail, "To approve") in gmail.thread_labels["t1"] and L(gmail, "Redo") not in gmail.thread_labels["t1"]


def test_note_on_approved_draft_means_redo(engine, con, gmail):
    sent_conversation(con, gmail, days_ago=4)
    engine.draft_due_followups()
    old = con.execute("SELECT * FROM messages WHERE kind='followup'").fetchone()
    gmail.edit_draft(old["gmail_draft_id"], "// warmer please\nHi Josh.\n\nThanks,\nLuca")
    gmail.apply("t1", "Fulcrum/Approved")
    engine.process_approvals()
    assert con.execute("SELECT status FROM messages WHERE id=?", (old["id"],)).fetchone()["status"] == "redo"
    assert gmail.sent == []


def test_skip_pauses_lead(engine, con, gmail):
    cid = sent_conversation(con, gmail, days_ago=4)
    engine.draft_due_followups()
    gmail.apply("t1", "Fulcrum/Skip")
    engine.process_approvals()
    assert con.execute("SELECT stage FROM conversations WHERE id=?", (cid,)).fetchone()["stage"] == "paused"
    assert gmail.drafts == {}
    assert engine.draft_due_followups() == 0


def test_reply_cancels_followups_and_drafts_answer(engine, con, gmail):
    cid = sent_conversation(con, gmail, days_ago=4)
    engine.draft_due_followups()
    gmail.add_message("t1", "Josh <josh@joshlandscape.com>", "Yes please send them over!\n\nOn Mon, Luca wrote:\n> old")
    stats = engine.sync_inbox()
    assert stats["replies"] == 1
    conv = con.execute("SELECT * FROM conversations WHERE id=?", (cid,)).fetchone()
    assert conv["stage"] == "replied"
    statuses = [r["status"] for r in con.execute("SELECT status FROM messages WHERE direction='out' AND kind!='first'")]
    assert "cancelled" in statuses  # the pending follow-up was withdrawn
    reply = con.execute("SELECT * FROM messages WHERE kind='reply'").fetchone()
    assert reply["status"] == "to_approve" and "here's what I'd do" in reply["body"]
    incoming = con.execute("SELECT body FROM messages WHERE kind='incoming'").fetchone()["body"]
    assert incoming == "Yes please send them over!"


def test_stop_request_closes_lead_without_reply(engine, con, gmail):
    cid = sent_conversation(con, gmail, days_ago=4)
    gmail.add_message("t1", "Josh <josh@joshlandscape.com>", "Please remove me from your list.")
    engine.sync_inbox()
    assert con.execute("SELECT stage FROM conversations WHERE id=?", (cid,)).fetchone()["stage"] == "closed"
    assert con.execute("SELECT COUNT(*) FROM messages WHERE kind='reply'").fetchone()[0] == 0


def test_out_of_office_keeps_followups_going(engine, con, gmail):
    cid = sent_conversation(con, gmail, days_ago=4)
    gmail.add_message("t1", "Josh <josh@joshlandscape.com>", "Automatic reply: I am out of the office until the 5th.")
    engine.sync_inbox()
    assert con.execute("SELECT stage FROM conversations WHERE id=?", (cid,)).fetchone()["stage"] == "contacted"


def test_bounce_closes_lead_and_marks_address(engine, con, gmail):
    cid = sent_conversation(con, gmail, days_ago=1)
    gmail.add_message("t1", "Mail Delivery Subsystem <mailer-daemon@googlemail.com>",
                      "Address not found: josh@joshlandscape.com")
    engine.sync_inbox()
    assert con.execute("SELECT stage FROM conversations WHERE id=?", (cid,)).fetchone()["stage"] == "closed"
    assert con.execute("SELECT email_status FROM people").fetchone()["email_status"] == "bounced"


def test_manual_send_by_luca_counts_as_followup(engine, con, gmail):
    sent_conversation(con, gmail, days_ago=4)
    gmail.add_message("t1", "Luca Blackwell <luca@fulcrum.contact>", "A quick nudge I wrote myself")
    engine.sync_inbox()
    assert engine.draft_due_followups() == 0  # step 2 is due only from day 7


def test_day_14_flag(engine, con, gmail):
    cid = sent_conversation(con, gmail, days_ago=15)
    assert engine.flag_switch_channel() == 1
    assert con.execute("SELECT flagged_at FROM conversations WHERE id=?", (cid,)).fetchone()["flagged_at"]
    assert L(gmail, "Switch channel") in gmail.thread_labels["t1"]
    assert engine.flag_switch_channel() == 0


def test_no_flag_when_they_replied(engine, con, gmail):
    sent_conversation(con, gmail, days_ago=15)
    gmail.add_message("t1", "Josh <josh@joshlandscape.com>", "Maybe next month.")
    engine.sync_inbox()
    assert engine.flag_switch_channel() == 0


def test_summary_and_pipeline(engine, con, gmail):
    sent_conversation(con, gmail, days_ago=15)
    engine.flag_switch_channel()
    text = engine.daily_summary()
    assert "New day-14 flags" in text and "JOSH Landscape Co" in text
    assert gmail.sent[-1]["to"] == "luca@fulcrum.contact"
    rows = engine.pipeline_rows()
    assert rows[0][0] == "Company" and rows[1][0] == "JOSH Landscape Co" and rows[1][8] == "Yes"
