"""Time zones per lead and random human-looking send slots in the recipient's morning."""
from __future__ import annotations

import random
import re
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

COUNTRY_TZ = {
    "US": "America/New_York", "USA": "America/New_York", "UNITED STATES": "America/New_York",
    "UK": "Europe/London", "GB": "Europe/London", "UNITED KINGDOM": "Europe/London", "ENGLAND": "Europe/London",
    "SCOTLAND": "Europe/London", "WALES": "Europe/London", "NORTHERN IRELAND": "Europe/London",
    "IE": "Europe/Dublin", "IRELAND": "Europe/Dublin",
    "CA": "America/Toronto", "CANADA": "America/Toronto",
    "AU": "Australia/Sydney", "AUSTRALIA": "Australia/Sydney",
}

# Place words that move a lead out of its country's default zone.
PLACE_TZ = [
    (r"\b(california|los angeles|san diego|san francisco|san jose|sacramento|seattle|washington state|oregon|portland|nevada|las vegas)\b", "America/Los_Angeles"),
    (r"\b(arizona|phoenix|tucson|scottsdale)\b", "America/Phoenix"),
    (r"\b(colorado|denver|utah|salt lake|idaho|boise|montana|new mexico|albuquerque)\b", "America/Denver"),
    (r"\b(texas|houston|dallas|austin|san antonio|illinois|chicago|minnesota|minneapolis|missouri|wisconsin|iowa|kansas|oklahoma|tennessee|nashville|alabama|louisiana|arkansas|nebraska)\b", "America/Chicago"),
    (r"\b(hawaii|honolulu|maui|oahu)\b", "Pacific/Honolulu"),
    (r"\b(british columbia|vancouver|victoria, bc)\b", "America/Vancouver"),
    (r"\b(alberta|calgary|edmonton)\b", "America/Edmonton"),
    (r"\b(queensland|brisbane|gold coast)\b", "Australia/Brisbane"),
    (r"\b(western australia|perth)\b", "Australia/Perth"),
    (r"\b(south australia|adelaide)\b", "Australia/Adelaide"),
]


def guess_timezone(country: str | None, place: str = "") -> str | None:
    text = (place or "").lower()
    for pattern, tz in PLACE_TZ:
        if re.search(pattern, text):
            return tz
    return COUNTRY_TZ.get((country or "").strip().upper())


def _hm(value: str) -> time:
    h, m = value.split(":")
    return time(int(h), int(m))


def next_slot(tz_name: str, now_utc: datetime, taken_utc: list[datetime], *, window_start: str = "07:40",
              window_end: str = "10:20", min_gap_minutes: int = 6, weekdays_only: bool = True,
              rng: random.Random | None = None, max_days: int = 14) -> datetime:
    """A random moment inside the recipient's morning window, today if still possible, else the next weekday.

    Keeps at least min_gap_minutes from every other scheduled send (across all recipients)."""
    rng = rng or random.Random()
    tz = ZoneInfo(tz_name)
    start_t, end_t = _hm(window_start), _hm(window_end)
    gap = timedelta(minutes=min_gap_minutes)
    local_now = now_utc.astimezone(tz)
    day: date = local_now.date()
    for _ in range(max_days):
        if weekdays_only and day.weekday() >= 5:
            day += timedelta(days=1)
            continue
        lo = datetime.combine(day, start_t, tz)
        hi = datetime.combine(day, end_t, tz)
        earliest = max(lo, local_now + timedelta(minutes=2))
        if earliest < hi:
            span = int((hi - earliest).total_seconds() // 60)
            candidates = list(range(span + 1))
            rng.shuffle(candidates)
            for minute in candidates:
                slot = (earliest + timedelta(minutes=minute)).replace(second=rng.randint(0, 59), microsecond=0)
                slot_utc = slot.astimezone(timezone.utc)
                if all(abs(slot_utc - t) >= gap for t in taken_utc):
                    return slot_utc
        day += timedelta(days=1)
    raise RuntimeError("No free send slot in the next two weeks; lower volume or widen the window.")

