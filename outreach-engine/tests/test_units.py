import random
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from fulcrum_outreach import mime, rules
from fulcrum_outreach.importer import import_rows, parse_emails, parse_who, rows_from_sheet
from fulcrum_outreach.timing import guess_timezone, next_slot

GOOD = ("Turning a mowing round at 10 into a 150-person company takes rare grit. I'm Luca, 20, and I started "
        "Fulcrum Technologies.\n\nI build simple setups that answer every enquiry within minutes, day or night.\n\n"
        "Your quote form says you'll call back within 2 business days. Businesses that reply within an hour are 7 "
        "times more likely to win the lead (Harvard Business Review).\n\nI noted down 3 quick fixes for that. "
        "Want me to send them over?\n\nThanks,\nLuca")


def test_rules_accept_the_approved_shape():
    assert rules.check(GOOD, "first", subject="Josh, after 5pm?").ok


def test_rules_catch_opt_out_ai_timing_and_length():
    bad = GOOD.replace("Want me to send them over?", "Not for you? Just reply no and I won't email again.")
    assert any("opt-out" in p for p in rules.check(bad, "first").problems)
    assert any("AI" in p for p in rules.check(GOOD.replace("simple setups", "AI setups"), "first").problems)
    assert any("when it is read" in p for p in rules.check("Happy holidays Josh.\n\nThanks,\nLuca", "followup").problems)
    assert any("words" in p for p in rules.check("word " * 90 + "\n\nThanks,\nLuca", "followup").problems)
    assert any("subject" in p for p in rules.check(GOOD, "first", subject="Quick question for you Josh").problems)
    assert any("Thanks" in p for p in rules.check("Hi Josh.\n\nBest,\nLuca", "followup").problems)


def test_timezone_guess():
    assert guess_timezone("US", "Los Angeles, US") == "America/Los_Angeles"
    assert guess_timezone("US", "New York, US") == "America/New_York"
    assert guess_timezone("AU", "Brisbane, AU") == "Australia/Brisbane"
    assert guess_timezone("UK", "Leeds, UK") == "Europe/London"
    assert guess_timezone(None, "") is None


def test_slots_are_weekday_mornings_and_spaced():
    rng = random.Random(1)
    now = datetime(2026, 12, 18, 20, 0, tzinfo=timezone.utc)  # Friday evening
    taken = []
    for _ in range(15):
        s = next_slot("Europe/London", now, taken, rng=rng)
        local = s.astimezone(ZoneInfo("Europe/London"))
        assert local.weekday() < 5 and (7, 40) <= (local.hour, local.minute) <= (10, 20)
        assert all(abs(s - t) >= timedelta(minutes=6) for t in taken)
        taken.append(s)
    assert min(taken).astimezone(ZoneInfo("Europe/London")).weekday() == 0  # Friday evening -> Monday


def test_compose_threads_and_keeps_style():
    raw = mime.compose(sender="luca@fulcrum.contact", sender_name="Luca Blackwell", to=["a@b.com"],
                       subject="Re: Josh, after 5pm?", body="Hi Josh.\n\nThanks,\nLuca", in_reply_to="<x@y>")
    text = raw.decode()
    assert "In-Reply-To: <x@y>" in text and "References: <x@y>" in text
    assert "font-size:16px" in text and "www.fulcrum.contact" in text
    assert mime.strip_signature("Hi Josh.\n\nThanks,\nLuca\n\nLuca Blackwell\nFounder") == "Hi Josh.\n\nThanks,\nLuca"


def test_parse_who_and_emails():
    who = parse_who("Joshua Schmieder, President, JOSH Landscape Co (New York, US)")
    assert who == {"name": "Joshua Schmieder", "role": "President", "company": "JOSH Landscape Co",
                   "place": "New York, US", "country": "US"}
    assert parse_who("Owner to confirm, Owner, Acme HVAC (Leeds, UK)")["name"] is None
    emails = parse_emails("josh@joshlandscape.com (Josh, verified); info@joshlandscape.com (company inbox); j@x.com (likely)")
    assert emails == [("josh@joshlandscape.com", "verified"), ("info@joshlandscape.com", "published"), ("j@x.com", "likely")]


def test_import_rows_is_idempotent(con, gmail):
    values = [
        ["Date", "Who", "Channel", "Status", "Next step", "Link", "Notes", "Emails"],
        ["17/12/2026", "Joshua Schmieder, President, JOSH Landscape Co (New York, US)", "Email", "Sent", "x",
         "https://sba.gov", "Score 9/10.", "josh@joshlandscape.com (verified)"],
        ["16/12/2026", "Jane Doe, Owner, Cool Air Ltd (Leeds, UK)", "LinkedIn", "To contact", "", "", "", ""],
        ["Outreach approach log", "", "", "", "", "", "", ""],
        ["ignored", "Should not import (X, US)", "Email", "Sent", "", "", "", ""],
    ]
    rows = rows_from_sheet(values)
    assert len(rows) == 2
    gmail.add_message("tx", "Luca Blackwell <luca@fulcrum.contact>", "Cold email")
    gmail.threads["tx"][0]["to"] = "josh@joshlandscape.com"
    stats = import_rows(con, rows, gmail=gmail, sender="luca@fulcrum.contact")
    assert stats == {"companies": 2, "conversations": 2, "linked_threads": 1}
    conv = con.execute("SELECT * FROM conversations WHERE channel='email'").fetchone()
    assert conv["gmail_thread_id"] == "tx" and conv["stage"] == "contacted"
    again = import_rows(con, rows, gmail=gmail, sender="luca@fulcrum.contact")
    assert again["conversations"] == 0


def test_prompts_and_brief(con, gmail):
    from fulcrum_outreach import drafting, llm
    from tests.conftest import sent_conversation

    assert '{"body": "..."}' in llm.prompt("followup").format(step=1, total=4)
    cid = sent_conversation(con, gmail, days_ago=4)
    text = drafting.brief(con, cid)
    assert "JOSH Landscape Co" in text and "Landscaping firm" in text and "[Luca] First cold email body" in text
    assert drafting.first_name(con, cid) == "Joshua"
