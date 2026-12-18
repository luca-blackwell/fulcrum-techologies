"""One-time (re-runnable) import of the Leads tab, linking already-sent emails to their Gmail threads."""
from __future__ import annotations

import re
from datetime import datetime, timezone

from . import db
from .timing import guess_timezone

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
FREE_MAIL = {"gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "yahoo.com", "icloud.com", "aol.com",
             "live.com", "me.com", "btinternet.com", "eircom.net", "bigpond.com"}
STATUS_STAGE = {"to contact": "new", "sent": "contacted", "replied": "replied", "call booked": "call_booked",
                "won": "won", "lost": "lost"}
STOP_MARKERS = ("outreach approach log", "cold email rules")


def parse_who(who: str) -> dict:
    """'Joshua Schmieder, President, JOSH Landscape Co (New York, US)' -> parts."""
    out = {"name": None, "role": None, "company": who.strip(), "place": "", "country": None}
    m = re.match(r"^(?P<body>.*?)\s*\((?P<place>[^()]*)\)\s*$", who.strip())
    body = who.strip()
    if m:
        body, out["place"] = m.group("body"), m.group("place")
        out["country"] = out["place"].split(",")[-1].strip() or None
    parts = [p.strip() for p in body.split(",") if p.strip()]
    if len(parts) >= 3:
        out["name"], out["role"], out["company"] = parts[0], parts[1], ", ".join(parts[2:])
    elif len(parts) == 2:
        out["name"], out["company"] = parts[0], parts[1]
    elif parts:
        out["company"] = parts[0]
    if out["name"] and re.search(r"owner to confirm|unknown", out["name"], re.I):
        out["name"] = None
    return out


def parse_emails(cell: str) -> list[tuple[str, str]]:
    """Returns (address, status) for each address; status from the words written next to it."""
    found = []
    for m in EMAIL_RE.finditer(cell or ""):
        tail = cell[m.end(): m.end() + 60].lower()
        if "verified" in tail:
            status = "verified"
        elif "inbox" in tail or "published" in tail or "role" in tail:
            status = "published"
        elif "likely" in tail or "guess" in tail:
            status = "likely"
        else:
            status = "published"
        found.append((m.group(0).strip(".,;").lower(), status))
    return found


def rows_from_sheet(values: list[list[str]]) -> list[dict]:
    if not values:
        return []
    header = [h.strip().lower() for h in values[0]]
    rows = []
    for raw in values[1:]:
        first = (raw[0] if raw else "").lower()
        if any(mark in first for mark in STOP_MARKERS) or any(mark in " ".join(raw).lower()[:80] for mark in STOP_MARKERS):
            break
        row = {header[i]: (raw[i].strip() if i < len(raw) else "") for i in range(len(header))}
        if row.get("who"):
            rows.append(row)
    return rows


def import_rows(con, rows: list[dict], gmail=None, sender: str = "") -> dict:
    stats = {"companies": 0, "conversations": 0, "linked_threads": 0}
    for row in rows:
        who = parse_who(row["who"])
        emails = parse_emails(row.get("emails", ""))
        domain = next((a.split("@")[1] for a, _ in emails if a.split("@")[1] not in FREE_MAIL), None)
        card = " ".join(x for x in [row.get("notes", ""), f"Angle: {row.get('next step', '')}" if row.get("next step") else ""] if x)[:700]
        before = con.total_changes
        company_id = db.upsert_company(
            con, name=who["company"], domain=domain, website=f"https://{domain}" if domain else None,
            country=who["country"], region=who["place"], timezone_name=guess_timezone(who["country"], who["place"]),
            source_url=row.get("link") or None, card=card or None, origin="sheet",
        )
        stats["companies"] += 1 if con.total_changes > before else 0
        usable = [(a, s) for a, s in emails if s in {"verified", "published"}]
        person_id = None
        for i, (addr, status) in enumerate(emails):
            pid = db.upsert_person(con, company_id=company_id, name=who["name"] if i == 0 else None,
                                   role=who["role"] if i == 0 else None, email=addr, email_status=status)
            person_id = person_id or pid
        if not emails:
            person_id = db.upsert_person(con, company_id=company_id, name=who["name"], role=who["role"])
        channel = (row.get("channel") or "email").strip().lower()
        stage = STATUS_STAGE.get((row.get("status") or "to contact").strip().lower(), "new")
        exists = con.execute("SELECT id FROM conversations WHERE company_id=? AND channel=?", (company_id, channel)).fetchone()
        if exists:
            continue
        cur = con.execute(
            """INSERT INTO conversations(company_id, person_id, channel, stage, to_emails, created_at)
               VALUES (?,?,?,?,?,?)""",
            (company_id, person_id, channel, stage, ",".join(a for a, _ in usable) or None, db.now_iso()),
        )
        stats["conversations"] += 1
        if gmail and channel == "email" and stage not in {"new"} and usable:
            if link_thread(con, gmail, cur.lastrowid, [a for a, _ in usable], sender):
                stats["linked_threads"] += 1
    db.log_event(con, "import", str(stats))
    return stats


def link_thread(con, gmail, conversation_id: int, addresses: list[str], sender: str) -> bool:
    query = "in:sent (" + " OR ".join(f"to:{a}" for a in addresses) + ")"
    thread_ids = gmail.search_threads(query, limit=5)
    if not thread_ids:
        return False
    threads = [(tid, gmail.get_thread(tid)) for tid in thread_ids]
    threads = [(tid, msgs) for tid, msgs in threads if msgs]
    tid, msgs = min(threads, key=lambda t: t[1][0]["internalDate"])  # the original cold email thread
    first = msgs[0]
    con.execute("UPDATE conversations SET gmail_thread_id=?, subject=?, first_sent_at=?, last_message_at=? WHERE id=?",
                (tid, first["subject"], _ts(first["internalDate"]), _ts(msgs[-1]["internalDate"]), conversation_id))
    for i, m in enumerate(msgs):
        mine = sender.lower() in m["from"].lower()
        db.add_message(con, conversation_id=conversation_id, direction="out" if mine else "in",
                       kind=("first" if i == 0 else "followup") if mine else "incoming",
                       status="sent" if mine else "received", subject=m["subject"], body=m["text"],
                       gmail_message_id=m["id"], sent_at=_ts(m["internalDate"]) if mine else None,
                       received_at=None if mine else _ts(m["internalDate"]))
    return True


def _ts(ms: int) -> str:
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).replace(microsecond=0).isoformat()
