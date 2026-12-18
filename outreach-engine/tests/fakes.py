"""In-memory stand-in for the Gmail wrapper, so tests never touch a real inbox."""
from __future__ import annotations

import email
import itertools
from email import policy

from fulcrum_outreach.gmail import HistoryExpired  # noqa: F401  (re-exported for tests)

_ids = itertools.count(1000)


def _text_of(raw: bytes) -> tuple[dict, str]:
    msg = email.message_from_bytes(raw, policy=policy.default)
    body = msg.get_body(preferencelist=("plain",))
    return msg, body.get_content() if body else ""


class FakeGmail:
    def __init__(self, sender="luca@fulcrum.contact"):
        self.sender = sender
        self.labels: dict[str, str] = {}
        self.threads: dict[str, list[dict]] = {}
        self.thread_labels: dict[str, set[str]] = {}
        self.drafts: dict[str, dict] = {}
        self.sent: list[dict] = []
        self.history = "1"

    # labels
    def label_ids(self, names):
        for n in names:
            self.labels.setdefault(n, f"Label_{len(self.labels) + 1}")
        return {n: self.labels[n] for n in names}

    def threads_with_label(self, label_id):
        return [t for t, labs in self.thread_labels.items() if label_id in labs]

    def modify_thread(self, thread_id, add=(), remove=()):
        labs = self.thread_labels.setdefault(thread_id, set())
        labs.update(add)
        labs.difference_update(remove)

    def apply(self, thread_id, name):
        """Test helper: what Luca does in Gmail."""
        self.modify_thread(thread_id, add=[self.labels[name]])

    # threads
    def add_message(self, thread_id, frm, text, subject="Josh, after 5pm?", ts=1_765_000_000_000):
        mid = f"m{next(_ids)}"
        m = {"id": mid, "threadId": thread_id, "labelIds": [], "from": frm, "to": "", "subject": subject,
             "message_id_header": f"<{mid}@mail>", "references": "", "internalDate": ts, "text": text}
        self.threads.setdefault(thread_id, []).append(m)
        return m

    def search_threads(self, query, limit=20):
        if "mailer-daemon" in query:
            return [t for t, ms in self.threads.items() if any("mailer-daemon" in m["from"].lower() for m in ms)][:limit]
        return [t for t, ms in self.threads.items() if any(a in query for m in ms for a in [m["to"]] if a)][:limit]

    def get_thread(self, thread_id):
        return list(self.threads.get(thread_id, []))

    def history_id(self):
        return self.history

    def changed_threads(self, start):
        raise HistoryExpired()

    # drafts
    def create_draft(self, raw, thread_id=None):
        did = f"d{next(_ids)}"
        msg, text = _text_of(raw)
        self.drafts[did] = {"threadId": thread_id, "text": text, "subject": msg["Subject"], "to": msg["To"],
                            "in_reply_to": msg["In-Reply-To"]}
        return did

    def get_draft(self, draft_id):
        d = self.drafts.get(draft_id)
        if not d:
            return None
        return {"id": f"msg-{draft_id}", "threadId": d["threadId"], "labelIds": ["DRAFT"], "from": self.sender,
                "to": d["to"], "subject": d["subject"], "message_id_header": "", "references": "",
                "internalDate": 0, "text": d["text"]}

    def edit_draft(self, draft_id, new_text):
        """Test helper: Luca edits the draft body (signature stays below)."""
        self.drafts[draft_id]["text"] = new_text + "\n\nLuca Blackwell\nFounder, Fulcrum Technologies\nwww.fulcrum.contact"

    def send_draft(self, draft_id):
        d = self.drafts.pop(draft_id)
        m = self.add_message(d["threadId"], self.sender, d["text"], subject=d["subject"])
        self.sent.append(m)
        return {"id": m["id"], "threadId": d["threadId"]}

    def delete_draft(self, draft_id):
        self.drafts.pop(draft_id, None)

    def send_message(self, raw, thread_id=None):
        msg, text = _text_of(raw)
        m = {"id": f"m{next(_ids)}", "to": msg["To"], "subject": msg["Subject"], "text": text}
        self.sent.append(m)
        return m
