#!/usr/bin/env python3
"""Records the guide's voice from a demo's script.json.

    python3 -m venv .venv && .venv/bin/pip install -r tools/guide-voice/requirements.txt
    .venv/bin/python tools/guide-voice/record.py public/demo/guide --voice bf_emma

Needs ffmpeg. The first run downloads the Kokoro voice model (Apache 2.0,
about 350 MB) to ~/.cache/guide-voice. Only lines whose text changed are
recorded again. Each voice gets a folder with one MP3 per line and a
voice.json: when each word starts, and how open the mouth is 20 times a second.
"""
import argparse
import hashlib
import json
import pathlib
import subprocess
import urllib.request

import numpy as np

MODEL_URL = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/"
CACHE = pathlib.Path.home() / ".cache/guide-voice"
WPM = 155          # calm, and easy to read along with
LOUDNESS = 0.085   # RMS of the spoken parts, the same for every line
MOUTH_FPS = 20
FORMAT = "2"       # change it to force every line to be recorded again


def model():
    """The model with its phoneme durations exposed as a second output."""
    CACHE.mkdir(parents=True, exist_ok=True)
    for name in ("kokoro-v1.0.onnx", "voices-v1.0.bin"):
        if not (CACHE / name).exists():
            print("downloading", name)
            part = CACHE / (name + ".part")
            urllib.request.urlretrieve(MODEL_URL + name, part)
            part.rename(CACHE / name)
    timed = CACHE / "kokoro-timed.onnx"
    if not timed.exists():
        import onnx
        from onnx import TensorProto, helper
        m = onnx.load(CACHE / "kokoro-v1.0.onnx")
        clip = next(n for n in m.graph.node if n.name == "/encoder/Clip")
        m.graph.node.append(helper.make_node("Cast", [clip.output[0]], ["duration"], to=TensorProto.INT64))
        m.graph.output.append(helper.make_tensor_value_info("duration", TensorProto.INT64, None))
        onnx.save(m, timed)
    from kokoro_onnx import Kokoro
    return Kokoro(str(timed), str(CACHE / "voices-v1.0.bin"))


def digest(text, voice):
    return hashlib.sha256(f"{FORMAT}|{voice}|{text}".encode()).hexdigest()[:12]


def word_starts(text, timings, phonemize):
    """Start time of each written word, from the phonemes between spaces.

    Small words are sometimes spoken as one ("in the"), so a pair that comes
    back without a space shares one group.
    """
    groups, new = [], True
    for t in timings:
        if t.phoneme == " ":
            new = True
        elif new:
            groups.append([t.start, t.end])
            new = False
        else:
            groups[-1][1] = t.end
    words = text.split()
    starts, g, i = [], 0, 0
    while i < len(words) and g < len(groups):
        start, end = groups[g]
        starts.append(round(start, 2))
        if i + 1 < len(words) and " " not in phonemize(f"{words[i]} {words[i + 1]}", "en-gb").strip():
            starts.append(round(start + (end - start) * 0.45, 2))
            i += 1
        i, g = i + 1, g + 1
    if len(starts) != len(words) or g != len(groups):
        raise SystemExit(f"{len(words)} words don't line up with {len(groups)} spoken groups in: {text}\nReword the line.")
    return starts


def envelope(audio, rate):
    """Mouth openness, one digit (0-9) per frame."""
    n = rate // MOUTH_FPS
    padded = np.pad(audio, (0, -len(audio) % n)).reshape(-1, n)
    rms = np.sqrt((padded ** 2).mean(1))
    top = np.percentile(rms, 92)
    return "".join(str(int(v)) for v in np.clip(rms / top * 9, 0, 9))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder", type=pathlib.Path, help="folder with script.json")
    ap.add_argument("--voice", default="bf_emma")
    a = ap.parse_args()
    script = json.loads((a.folder / "script.json").read_text())
    lines = {f"{s}-{i + 1}": t for s, step in script["steps"].items() for i, t in enumerate(step["lines"])}
    out = a.folder / a.voice.split("_")[1]
    out.mkdir(exist_ok=True)
    index = out / "voice.json"
    saved = json.loads(index.read_text()) if index.exists() else {}
    old = saved.get("lines", {})
    speed = saved.get("speed")
    keep = {k: old[k] for k, t in lines.items() if old.get(k, {}).get("hash") == digest(t, a.voice) and (out / f"{k}.mp3").exists()}
    todo = [k for k in lines if k not in keep]
    if todo:
        k = model()
        make = lambda text, speed: k.create_timed(text, a.voice, speed, "en-gb", sentence_pause=0.32, clause_pause=0.14)
        if not speed:  # one speed for the whole script, so she never rushes a line
            probe = [make(t, 1.0)[0] for t in lines.values()]
            wpm = sum(len(t.split()) for t in lines.values()) / (sum(map(len, probe)) / 24000 / 60)
            speed = round(max(0.75, min(1.1, WPM / wpm)), 2)
            print(f"{a.voice}: {wpm:.0f} words a minute at speed 1, using {speed}")
        for key in todo:
            audio, rate, timings = make(lines[key], speed)
            loud = np.abs(audio) > 0.02
            audio = audio * (LOUDNESS / np.sqrt((audio[loud] ** 2).mean()))
            audio = np.tanh(audio * 1.05) / 1.05  # no clipped peaks
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(rate), "-ac", "1", "-i", "-",
                            "-b:a", "56k", str(out / f"{key}.mp3")], input=audio.astype("<f4").tobytes(), check=True)
            keep[key] = {"hash": digest(lines[key], a.voice), "dur": round(len(audio) / rate, 2),
                         "words": word_starts(lines[key], timings, k.tokenizer.phonemize), "mouth": envelope(audio, rate)}
            print(" ", key, keep[key]["dur"], "s")
    for f in out.glob("*.mp3"):
        if f.stem not in lines:
            f.unlink()
    index.write_text(json.dumps({"speed": speed, "lines": {key: keep[key] for key in lines}}, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
