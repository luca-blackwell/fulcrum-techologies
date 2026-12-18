"""Thin wrapper around the Gmail and Sheets APIs, so the rest of the code (and the tests) never touch Google directly."""
from __future__ import annotations

import base64
import html
import re
from typing import Iterable

SCOPES = [
    "https://www.googleapis.com/auth/gmail.modify",       # read, draft, label and send mail
    "https://www.googleapis.com/auth/spreadsheets",       # read Leads, write the Pipeline mirror
]


class HistoryExpired(Exception):
    """The stored Gmail history id is too old; do a full scan instead."""


def get_credentials(cfg, interactive: bool = False):
    from google.auth.transport.requests import Request
    from google.oauth2.credentials import Credentials

    creds = None
    if cfg.token.exists():
        creds = Credentials.from_authorized_user_file(str(cfg.token), SCOPES)
    if creds and creds.valid:
        return creds
    if creds and creds.expired and creds.refresh_token:
        creds.refresh(Request())
    else:
        if not interactive:
            raise RuntimeError("Not signed in to Google. Run: python -m fulcrum_outreach auth")
        if not cfg.credentials.exists():
            raise RuntimeError(f"Missing {cfg.credentials}. Follow SETUP.md step 4.")
        from google_auth_oauthlib.flow import InstalledAppFlow

        flow = InstalledAppFlow.from_client_secrets_file(str(cfg.credentials), SCOPES)
        creds = flow.run_local_server(port=0, login_hint=cfg.sender)
    cfg.token.parent.mkdir(parents=True, exist_ok=True)
    cfg.token.write_text(creds.to_json(), encoding="utf-8")
    return creds


def _header(headers: list[dict], name: str) -> str:
    for h in headers:
        if h.get("name", "").lower() == name.lower():
            return h.get("value", "")
    return ""


def _decode(data: str) -> str:
    return base64.urlsafe_b64decode(data.encode() + b"===").decode("utf-8", errors="replace")


def html_to_text(raw: str) -> str:
    raw = re.sub(r"(?is)<(script|style).*?</\1>", "", raw)
    raw = re.sub(r"(?i)<br\s*/?>|</p>|</div>|</tr>", "\n", raw)
    text = html.unescape(re.sub(r"<[^>]+>", "", raw))
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def payload_text(payload: dict) -> str:
    """Best plain-text body of a Gmail message payload."""
    plain, rich = [], []

    def walk(part):
        mime = part.get("mimeType", "")
        data = part.get("body", {}).get("data")
        if data and mime == "text/plain":
            plain.append(_decode(data))
        elif data and mime == "text/html":
            rich.append(html_to_text(_decode(data)))
        for sub in part.get("parts", []) or []:
            walk(sub)

    walk(payload)
    return (plain[0] if plain else rich[0] if rich else "").strip()


def strip_quoted(text: str) -> str:
    """Drop the quoted earlier conversation from a reply, keep only the new words."""
    out = []
    for line in text.splitlines():
        if re.match(r"^\s*On .+wrote:\s*$", line) or re.match(r"^\s*El .+escribi", line):
            break
        if line.startswith(">") or re.match(r"^-{2,}\s*Original Message", line, re.I):
            break
        if re.match(r"^From: .+", line) and out:
            break
        out.append(line)
    return "\n".join(out).strip()


def simplify_message(msg: dict) -> dict:
    payload = msg.get("payload", {})
    headers = payload.get("headers", [])
    return {
        "id": msg["id"],
        "threadId": msg.get("threadId"),
        "labelIds": msg.get("labelIds", []),
        "from": _header(headers, "From"),
        "to": _header(headers, "To"),
        "subject": _header(headers, "Subject"),
        "message_id_header": _header(headers, "Message-ID") or _header(headers, "Message-Id"),
        "references": _header(headers, "References"),
        "internalDate": int(msg.get("internalDate", 0)),
        "text": payload_text(payload),
    }


class Gmail:
    """Real Gmail client. Tests use tests/fakes.py:FakeGmail with the same methods."""

    def __init__(self, creds):
        from googleapiclient.discovery import build

        self.svc = build("gmail", "v1", credentials=creds, cache_discovery=False)
        self._labels: dict[str, str] | None = None

    # labels -----------------------------------------------------------
    def label_ids(self, names: Iterable[str]) -> dict[str, str]:
        if self._labels is None:
            res = self.svc.users().labels().list(userId="me").execute()
            self._labels = {lab["name"]: lab["id"] for lab in res.get("labels", [])}
        for name in names:
            if name not in self._labels:
                lab = self.svc.users().labels().create(
                    userId="me", body={"name": name, "labelListVisibility": "labelShow", "messageListVisibility": "show"}
                ).execute()
                self._labels[name] = lab["id"]
        return {n: self._labels[n] for n in names}

    def threads_with_label(self, label_id: str) -> list[str]:
        ids, token = [], None
        while True:
            res = self.svc.users().threads().list(userId="me", labelIds=[label_id], pageToken=token, maxResults=100).execute()
            ids += [t["id"] for t in res.get("threads", [])]
            token = res.get("nextPageToken")
            if not token:
                return ids

    def modify_thread(self, thread_id: str, add: list[str] = (), remove: list[str] = ()) -> None:
        self.svc.users().threads().modify(
            userId="me", id=thread_id, body={"addLabelIds": list(add), "removeLabelIds": list(remove)}
        ).execute()

    # reading ----------------------------------------------------------
    def search_threads(self, query: str, limit: int = 20) -> list[str]:
        res = self.svc.users().threads().list(userId="me", q=query, maxResults=limit).execute()
        return [t["id"] for t in res.get("threads", [])]

    def get_thread(self, thread_id: str) -> list[dict]:
        res = self.svc.users().threads().get(userId="me", id=thread_id, format="full").execute()
        return [simplify_message(m) for m in res.get("messages", [])]

    def history_id(self) -> str:
        return str(self.svc.users().getProfile(userId="me").execute()["historyId"])

    def changed_threads(self, start_history_id: str) -> tuple[set[str], str]:
        from googleapiclient.errors import HttpError

        threads, token, latest = set(), None, start_history_id
        try:
            while True:
                res = self.svc.users().history().list(
                    userId="me", startHistoryId=start_history_id, pageToken=token,
                    historyTypes=["messageAdded", "labelAdded"],
                ).execute()
                latest = res.get("historyId", latest)
                for h in res.get("history", []):
                    for key in ("messagesAdded", "labelsAdded"):
                        for item in h.get(key, []):
                            threads.add(item["message"]["threadId"])
                token = res.get("nextPageToken")
                if not token:
                    return threads, str(latest)
        except HttpError as err:
            if err.resp.status == 404:
                raise HistoryExpired() from err
            raise

    # drafts and sending ---------------------------------------------------
    @staticmethod
    def _raw(mime_bytes: bytes) -> str:
        return base64.urlsafe_b64encode(mime_bytes).decode()

    def create_draft(self, mime_bytes: bytes, thread_id: str | None = None) -> str:
        msg = {"raw": self._raw(mime_bytes)}
        if thread_id:
            msg["threadId"] = thread_id
        return self.svc.users().drafts().create(userId="me", body={"message": msg}).execute()["id"]

    def get_draft(self, draft_id: str) -> dict | None:
        from googleapiclient.errors import HttpError

        try:
            res = self.svc.users().drafts().get(userId="me", id=draft_id, format="full").execute()
        except HttpError as err:
            if err.resp.status == 404:
                return None
            raise
        return simplify_message(res["message"])

    def drafts_in_thread(self, thread_id: str) -> list[str]:
        ids, token = [], None
        while True:
            res = self.svc.users().drafts().list(userId="me", pageToken=token, maxResults=100).execute()
            ids += [d["id"] for d in res.get("drafts", []) if d["message"].get("threadId") == thread_id]
            token = res.get("nextPageToken")
            if not token:
                return ids

    def send_draft(self, draft_id: str) -> dict:
        return self.svc.users().drafts().send(userId="me", body={"id": draft_id}).execute()

    def delete_draft(self, draft_id: str) -> None:
        from googleapiclient.errors import HttpError

        try:
            self.svc.users().drafts().delete(userId="me", id=draft_id).execute()
        except HttpError as err:
            if err.resp.status != 404:
                raise

    def send_message(self, mime_bytes: bytes, thread_id: str | None = None) -> dict:
        body = {"raw": self._raw(mime_bytes)}
        if thread_id:
            body["threadId"] = thread_id
        return self.svc.users().messages().send(userId="me", body=body).execute()


class Sheets:
    def __init__(self, creds):
        from googleapiclient.discovery import build

        self.svc = build("sheets", "v4", credentials=creds, cache_discovery=False)

    def read(self, spreadsheet_id: str, rng: str) -> list[list[str]]:
        res = self.svc.spreadsheets().values().get(spreadsheetId=spreadsheet_id, range=rng).execute()
        return res.get("values", [])

    def ensure_tab(self, spreadsheet_id: str, title: str) -> None:
        meta = self.svc.spreadsheets().get(spreadsheetId=spreadsheet_id, fields="sheets.properties.title").execute()
        if title not in {s["properties"]["title"] for s in meta.get("sheets", [])}:
            self.svc.spreadsheets().batchUpdate(
                spreadsheetId=spreadsheet_id, body={"requests": [{"addSheet": {"properties": {"title": title}}}]}
            ).execute()

    def replace(self, spreadsheet_id: str, title: str, rows: list[list]) -> None:
        self.ensure_tab(spreadsheet_id, title)
        self.svc.spreadsheets().values().clear(spreadsheetId=spreadsheet_id, range=f"'{title}'!A:Z").execute()
        self.svc.spreadsheets().values().update(
            spreadsheetId=spreadsheet_id, range=f"'{title}'!A1", valueInputOption="RAW", body={"values": rows}
        ).execute()
