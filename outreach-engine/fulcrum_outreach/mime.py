"""Builds the emails exactly in the approved Fulcrum style: plain paragraphs, black 16px text, logo signature."""
from __future__ import annotations

import html
import re
from email.message import EmailMessage
from email.utils import formataddr, make_msgid
from pathlib import Path

ASSETS = Path(__file__).resolve().parent.parent / "assets"
BODY_STYLE = ("font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;"
              "font-size:16px;line-height:1.5;color:#000000;text-align:left;")
P_STYLE = "margin:0 0 16px 0;font-size:16px;line-height:1.5;color:#000000;"
FOOTER_STYLE = "margin-top:16px;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:1.4;color:#9a9a9a;"
SIGNATURE_TEXT = "Luca Blackwell\nFounder, Fulcrum Technologies\nwww.fulcrum.contact"


def signature_html() -> str:
    return (ASSETS / "signature.html").read_text(encoding="utf-8")


def paragraphs(body: str) -> list[str]:
    return [p.strip() for p in re.split(r"\n\s*\n", body.strip()) if p.strip()]


def body_html(body: str, footer: str | None = None) -> str:
    paras = "\n".join(
        f'<p style="{P_STYLE}">{html.escape(p).replace(chr(10), "<br>")}</p>' for p in paragraphs(body)
    )
    foot = f'<div style="{FOOTER_STYLE}">{html.escape(footer)}</div>' if footer else ""
    return f'<div style="{BODY_STYLE}">\n{paras}\n{signature_html()}\n{foot}</div>'


def compose(*, sender: str, sender_name: str, to: list[str], subject: str, body: str,
            in_reply_to: str | None = None, references: str | None = None, footer: str | None = None) -> bytes:
    msg = EmailMessage()
    msg["From"] = formataddr((sender_name, sender))
    msg["To"] = ", ".join(to)
    msg["Subject"] = subject
    msg["Message-ID"] = make_msgid(domain=sender.split("@")[-1])
    if in_reply_to:
        msg["In-Reply-To"] = in_reply_to
        msg["References"] = f"{references} {in_reply_to}".strip() if references else in_reply_to
    text = body.strip() + "\n\n" + SIGNATURE_TEXT + (f"\n\n{footer}" if footer else "")
    msg.set_content(text)
    msg.add_alternative(body_html(body, footer), subtype="html")
    return msg.as_bytes()


def reply_subject(subject: str) -> str:
    subject = subject or ""
    return subject if subject.lower().startswith("re:") else f"Re: {subject}".strip()


def strip_signature(text: str) -> str:
    """Body text without the signature block, used to compare Luca's edits with the draft."""
    cut = text.find("Luca Blackwell\n")
    if cut == -1:
        cut = text.find("Luca Blackwell")
    return (text[:cut] if cut != -1 else text).strip()


def us_footer(postal_address: str) -> str:
    return f"Fulcrum Technologies, {postal_address}. If you'd rather not hear from me, just reply and say so."
