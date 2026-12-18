"""Builds the short brief the model reads (never whole histories) and writes drafts that pass the rule checker."""
from __future__ import annotations

from . import llm, rules

BODY_SCHEMA = {"type": "object", "properties": {"body": {"type": "string"}}, "required": ["body"]}
REPLY_SCHEMA = {"type": "object", "properties": {"body": {"type": "string"}, "intent": {"type": "string"}},
                "required": ["body", "intent"]}
CLASSIFY_SCHEMA = {"type": "object", "properties": {"intent": {"type": "string"}, "summary": {"type": "string"}},
                   "required": ["intent", "summary"]}
SUMMARY_SCHEMA = {"type": "object", "properties": {"summary": {"type": "string"}}, "required": ["summary"]}
MAX_TRIES = 3


def brief(con, conversation_id: int, last_n: int = 2) -> str:
    """About 1,500 tokens: company card, person card, rolling summary and the last two messages."""
    conv = con.execute(
        """SELECT c.*, co.name AS company, co.card AS company_card, co.country, co.website,
                  p.name AS person, p.role, p.card AS person_card
           FROM conversations c JOIN companies co ON co.id = c.company_id
           LEFT JOIN people p ON p.id = c.person_id WHERE c.id = ?""", (conversation_id,)).fetchone()
    msgs = con.execute(
        """SELECT direction, kind, body FROM messages WHERE conversation_id=? AND status IN ('sent','received')
           ORDER BY COALESCE(sent_at, received_at) DESC LIMIT ?""", (conversation_id, last_n)).fetchall()
    lines = [
        f"Company: {conv['company']} ({conv['country'] or 'country unknown'}) {conv['website'] or ''}".strip(),
        f"Company card: {conv['company_card'] or 'none yet'}",
        f"Person: {conv['person'] or 'unknown'}, {conv['role'] or 'role unknown'}",
        f"Person card: {conv['person_card'] or 'none yet'}",
        f"Already said (conversation summary): {conv['summary'] or 'nothing yet'}",
        "Last messages, newest first:",
    ]
    for m in msgs:
        who = "Luca" if m["direction"] == "out" else "Them"
        lines.append(f"[{who}] {(m['body'] or '').strip()[:1200]}")
    return "\n".join(lines)


def first_name(con, conversation_id: int) -> str:
    row = con.execute("SELECT p.name FROM conversations c LEFT JOIN people p ON p.id=c.person_id WHERE c.id=?",
                      (conversation_id,)).fetchone()
    return (row["name"] or "").split()[0] if row and row["name"] else ""


def _system() -> str:
    return llm.prompt("rules") + "\n\n" + llm.prompt("examples")


def write_followup(cfg, con, conversation_id: int, step: int, total: int, feedback: str | None = None) -> tuple[str, list[str]]:
    task = llm.prompt("followup").format(step=step, total=total)
    user = f"{task}\n\nTheir first name: {first_name(con, conversation_id) or 'unknown'}\n\n{brief(con, conversation_id)}"
    if feedback:
        user += f"\n\nLuca's feedback on the last draft, follow it exactly: {feedback}"
    problems: list[str] = []
    body = ""
    for _ in range(MAX_TRIES):
        attempt = user + (f"\n\nYour last draft broke these rules, fix them: {'; '.join(problems)}" if problems else "")
        body = llm.generate_json(cfg, _system(), attempt, BODY_SCHEMA)["body"].strip()
        result = rules.check(body, "followup")
        if result.ok:
            return body, []
        problems = result.problems
    return body, problems


def write_reply(cfg, con, conversation_id: int, feedback: str | None = None) -> tuple[str, str, list[str]]:
    user = f"{llm.prompt('reply')}\n\nTheir first name: {first_name(con, conversation_id) or 'unknown'}\n\n{brief(con, conversation_id)}"
    if feedback:
        user += f"\n\nLuca's feedback on the last draft, follow it exactly: {feedback}"
    problems: list[str] = []
    out = {"body": "", "intent": "other"}
    for _ in range(MAX_TRIES):
        attempt = user + (f"\n\nYour last draft broke these rules, fix them: {'; '.join(problems)}" if problems else "")
        out = llm.generate_json(cfg, _system(), attempt, REPLY_SCHEMA)
        result = rules.check(out["body"], "reply")
        if result.ok:
            return out["body"].strip(), out.get("intent", "other"), []
        problems = result.problems
    return out["body"].strip(), out.get("intent", "other"), problems


def classify(cfg, text: str) -> dict:
    return llm.generate_json(cfg, llm.prompt("classify"), text[:4000], CLASSIFY_SCHEMA)


def update_summary(cfg, con, conversation_id: int, new_message: str, who: str) -> None:
    row = con.execute("SELECT summary FROM conversations WHERE id=?", (conversation_id,)).fetchone()
    user = f"Current summary: {row['summary'] or 'none'}\n\nNew message from {who}:\n{new_message[:3000]}"
    try:
        summary = llm.generate_json(cfg, llm.prompt("summary"), user, SUMMARY_SCHEMA)["summary"].strip()
    except llm.ModelUnavailable:
        # No model: keep a crude but bounded note so nothing is lost; the next model run rewrites it.
        summary = ((row["summary"] or "") + f" | {who}: {new_message[:200]}")[-900:]
    con.execute("UPDATE conversations SET summary=? WHERE id=?", (summary, conversation_id))
