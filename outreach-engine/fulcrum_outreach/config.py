"""Settings loaded from config.toml (copy of config.example.toml)."""
from __future__ import annotations

import tomllib
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


@dataclass
class Config:
    sender: str
    sender_name: str
    summary_to: str
    home_timezone: str
    data_dir: Path
    credentials: Path
    token: Path
    spreadsheet_id: str
    leads_tab: str
    pipeline_tab: str
    window_start: str
    window_end: str
    min_gap_minutes: int
    weekdays_only: bool
    follow_up_days: list[int]
    switch_channel_day: int
    us_email_mode: str
    postal_address: str
    ollama_url: str
    model: str
    temperature: float
    think: bool
    model_timeout: int
    label_prefix: str
    raw: dict = field(default_factory=dict, repr=False)

    @property
    def db_path(self) -> Path:
        return self.data_dir / "outreach.db"

    def label(self, name: str) -> str:
        return f"{self.label_prefix}/{name}"


def _p(value: str) -> Path:
    path = Path(value)
    return path if path.is_absolute() else ROOT / path


def load(path: str | Path | None = None) -> Config:
    path = Path(path) if path else ROOT / "config.toml"
    if not path.exists():
        path = ROOT / "config.example.toml"
    with open(path, "rb") as fh:
        raw = tomllib.load(fh)
    ident, paths, sheet = raw["identity"], raw["paths"], raw["sheet"]
    send, model, labels = raw["sending"], raw["model"], raw["labels"]
    mode = send.get("us_email_mode", "undecided")
    if mode not in {"undecided", "footer", "linkedin_only"}:
        raise ValueError(f"us_email_mode must be undecided, footer or linkedin_only, not {mode!r}")
    cfg = Config(
        sender=ident["sender"],
        sender_name=ident["sender_name"],
        summary_to=ident["summary_to"],
        home_timezone=ident.get("home_timezone", "Europe/Madrid"),
        data_dir=_p(paths["data_dir"]),
        credentials=_p(paths["credentials"]),
        token=_p(paths["token"]),
        spreadsheet_id=sheet["spreadsheet_id"],
        leads_tab=sheet.get("leads_tab", "Leads"),
        pipeline_tab=sheet.get("pipeline_tab", "Pipeline"),
        window_start=send["window_start"],
        window_end=send["window_end"],
        min_gap_minutes=int(send["min_gap_minutes"]),
        weekdays_only=bool(send.get("weekdays_only", True)),
        follow_up_days=[int(d) for d in send["follow_up_days"]],
        switch_channel_day=int(send["switch_channel_day"]),
        us_email_mode=mode,
        postal_address=send.get("postal_address", ""),
        ollama_url=model["ollama_url"].rstrip("/"),
        model=model["name"],
        temperature=float(model.get("temperature", 0.4)),
        think=bool(model.get("think", False)),
        model_timeout=int(model.get("timeout_seconds", 600)),
        label_prefix=labels.get("prefix", "Fulcrum"),
        raw=raw,
    )
    cfg.data_dir.mkdir(parents=True, exist_ok=True)
    return cfg
