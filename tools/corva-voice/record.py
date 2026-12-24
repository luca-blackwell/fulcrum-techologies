#!/usr/bin/env python3
"""Records Corva's night call, sales film and field questions.

    .venv/bin/python tools/corva-voice/record.py

Same setup and voice model as tools/guide-voice (Kokoro, Apache 2.0). Reads
public/corva/voice/script.json and writes one MP3 per line, plus voice.json
with how long each line takes and when each word starts. Only changed lines are
recorded again.
"""
import hashlib, json, pathlib, subprocess, sys

import numpy as np

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools/guide-voice"))
from record import envelope, model  # noqa: E402

VOICES = {"s": ("af_heart", 0.98), "c": ("af_sarah", 1.04), "n": ("am_michael", 0.93), "m": ("am_puck", 1.0)}
OUT = ROOT / "public/corva/voice"
script, index = json.loads((OUT / "script.json").read_text()), OUT / "voice.json"
old = json.loads(index.read_text()) if index.exists() else {}
new, k = {}, None
for part, lines in script.items():
    for i, (who, text) in enumerate(lines):
        key, (voice, speed) = f"{part}-{i + 1}", VOICES[who]
        h = hashlib.sha256(f"2|{voice}|{speed}|{text}".encode()).hexdigest()[:12]
        if old.get(key, {}).get("hash") == h and (OUT / f"{key}.mp3").exists():
            new[key] = old[key]; continue
        k = k or model()
        audio, rate, _ = k.create_timed(text, voice, speed, "en-us", sentence_pause=0.26, clause_pause=0.1)
        loud = np.abs(audio) > 0.02
        audio = np.tanh(audio * (0.085 / np.sqrt((audio[loud] ** 2).mean())) * 1.05) / 1.05
        # The caller sounds like a phone: no lows, no highs.
        fx = ["-af", "highpass=f=320,lowpass=f=3300,volume=1.5"] if who == "c" else []
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(rate), "-ac", "1", "-i", "-", *fx, "-b:a", "48k", str(OUT / f"{key}.mp3")], input=audio.astype("<f4").tobytes(), check=True)
        new[key] = {"hash": h, "dur": round(len(audio) / rate, 2), "level": envelope(audio, rate)}
        print(key, new[key]["dur"], "s")
for f in OUT.glob("*.mp3"):
    if f.stem not in new: f.unlink()
index.write_text(json.dumps(new, separators=(",", ":")) + "\n")
