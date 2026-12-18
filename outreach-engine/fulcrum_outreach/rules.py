"""Plain-code checks of Luca's cold email rules. No model, no tokens: a draft that fails is rewritten or dropped."""
from __future__ import annotations

import re
from dataclasses import dataclass

LIMITS = {"first": 80, "followup": 80, "switch": 80, "reply": 130, "linkedin_note": 40, "instagram": 40}

OPT_OUT = [
    r"\bjust reply (with )?[\"']?no\b", r"won'?t (email|bother|contact) (you )?again", r"\bunsubscribe\b",
    r"\bopt[- ]?out\b", r"not for you\?", r"let me know if you'?d rather not", r"no hard feelings",
]
TIMING = [
    r"\b(today|tonight|tomorrow|yesterday|this (week|weekend|month|morning|afternoon|evening|season|year))\b",
    r"\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b", r"\bhappy (new year|holidays|christmas)\b",
    r"\b(this|the) (winter|summer|spring|autumn|fall)\b", r"\bhope (you'?re|you are) (having|well)\b",
    r"\bhope this (email|message) finds you\b",
]
VENDOR = [r"I set up the systems that", r"\bI run\b", r"\bleverage\b", r"\bsynerg", r"\bcutting[- ]edge\b",
          r"\brevolutioni[sz]e\b", r"\bgame[- ]changer\b", r"\bseamless(ly)?\b"]


@dataclass
class Check:
    ok: bool
    problems: list[str]


def word_count(text: str) -> int:
    return len(re.findall(r"[A-Za-z0-9'’$%]+", text))


def check(body: str, kind: str, subject: str | None = None) -> Check:
    problems: list[str] = []
    low = body.lower()
    limit = LIMITS.get(kind, 80)
    words = word_count(body)
    if words > limit:
        problems.append(f"{words} words; the limit for a {kind} is {limit}")
    for pat in OPT_OUT:
        if re.search(pat, low):
            problems.append("contains an opt-out line, which is never allowed")
            break
    for pat in TIMING:
        m = re.search(pat, low)
        if m:
            problems.append(f"assumes when it is read ('{m.group(0)}')")
            break
    for pat in VENDOR:
        if re.search(pat, body, re.I):
            problems.append(f"vendor-sounding phrase matching '{pat}'")
            break
    if kind == "first":
        if re.search(r"\bA\.?I\.?\b", body):
            problems.append("mentions AI in a first email")
        if "thanks in advance" in low:
            problems.append("'Thanks in advance' on a first email")
        if subject is not None:
            n = len(subject.split())
            if not 2 <= n <= 4:
                problems.append(f"subject has {n} words; it must have 2 to 4")
            if subject.isupper() or re.search(r"[!\U0001F300-\U0001FAFF]", subject):
                problems.append("subject has caps, '!' or emoji")
    if kind in {"first", "followup", "switch"} and not re.search(r"thanks,\s*\n\s*luca\s*$", low.strip()):
        problems.append("must end with 'Thanks,' then 'Luca' on the next line")
    for para in (re.split(r"\n\s*\n", body.strip()) if kind != "reply" else []):
        if len(re.findall(r"[.!?](\s|$)", para)) > 2:
            problems.append("a paragraph has more than 2 sentences")
            break
    if "—" in body:
        problems.append("contains an em dash")
    return Check(ok=not problems, problems=problems)
