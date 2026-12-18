# Fulcrum outreach engine

Runs Fulcrum's cold outreach from Luca's PC for the cost of nothing beyond Claude Pro: a local open model drafts, plain code checks the rules, Gmail is where Luca approves, and SQLite is the one record.

Setup: [SETUP.md](SETUP.md). Design: the architecture proposal in the project.

## What runs when

| When | Command | What it does |
| --- | --- | --- |
| 06:00 (wakes the PC) | `morning` | Inbox sync, approvals, day-14 flags, follow-up drafts, sends |
| Every 15 minutes | `tick` | Inbox sync, approvals, sends; summary email after 18:00; Sheet mirror and backup after 23:00 |
| Once | `auth`, `import-leads` | Google sign-in and labels; Leads tab import |
| Any time | `status`, `summary --print-only`, `mirror` | Checks |

Run any command with `.\.venv\Scripts\python.exe -m fulcrum_outreach <command>`.

## Phase status

- **Phase 1 (this code): the spine.** Database, Gmail sync, reply and bounce handling, follow-up and reply drafts with the local model, approval by Gmail label, random-time sending in the recipient's morning, day-14 channel-switch flag, daily summary, Pipeline tab mirror, Windows schedule.
- Phase 2: lead finder, research and first emails (SearXNG, Crawl4AI, Reacher).
- Phase 3: Chrome side panel for LinkedIn and Instagram.
- Phase 4: weekly `/outreach-review` Claude Code skill.

## Code map

| File | Job |
| --- | --- |
| `fulcrum_outreach/engine.py` | All scheduled jobs |
| `fulcrum_outreach/drafting.py` | The short brief the model reads, and drafting with rule checks |
| `fulcrum_outreach/rules.py` | Cold-email rules as plain code checks |
| `fulcrum_outreach/gmail.py` | Gmail and Sheets API wrapper |
| `fulcrum_outreach/importer.py` | Leads tab import |
| `fulcrum_outreach/timing.py` | Time zones and random send slots |
| `prompts/` | What the model is told; the weekly review edits these |
| `tests/` | Tests on fake data: `pip install -r requirements-dev.txt; python -m pytest` |
