"""Local model calls through Ollama. Every call asks for a fixed JSON shape, so no free text is ever parsed."""
from __future__ import annotations

import json
from pathlib import Path

import requests

PROMPTS = Path(__file__).resolve().parent.parent / "prompts"


class ModelUnavailable(Exception):
    pass


def prompt(name: str) -> str:
    return (PROMPTS / f"{name}.md").read_text(encoding="utf-8")


def available(cfg) -> bool:
    try:
        res = requests.get(f"{cfg.ollama_url}/api/tags", timeout=5)
        names = {m.get("name", "") for m in res.json().get("models", [])}
        return any(n == cfg.model or n.split(":")[0] == cfg.model.split(":")[0] for n in names)
    except (requests.RequestException, ValueError):
        return False


def generate_json(cfg, system: str, user: str, schema: dict) -> dict:
    body = {
        "model": cfg.model,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "format": schema,
        "stream": False,
        "think": cfg.think,
        "options": {"temperature": cfg.temperature},
    }
    last_err = None
    for _ in range(2):
        try:
            res = requests.post(f"{cfg.ollama_url}/api/chat", json=body, timeout=cfg.model_timeout)
            res.raise_for_status()
            return json.loads(res.json()["message"]["content"])
        except requests.ConnectionError as err:
            raise ModelUnavailable(f"Ollama is not running at {cfg.ollama_url}") from err
        except (requests.RequestException, ValueError, KeyError) as err:
            last_err = err
    raise ModelUnavailable(f"Model call failed twice: {last_err}")
