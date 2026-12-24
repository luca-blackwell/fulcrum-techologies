#!/usr/bin/env python3
"""Records the guide's voice from a demo's script.json.

    python3 -m venv .venv && .venv/bin/pip install -r tools/guide-voice/requirements.txt
    .venv/bin/python tools/guide-voice/record.py public/corva/guide

Needs ffmpeg. The first run downloads the Kokoro voice model (Apache 2.0,
about 350 MB) to ~/.cache/guide-voice. Only lines whose text changed are
recorded again. They go in a folder with the guide's name, sophie/, with one
MP3 per line and a voice.json: when each word starts, and how open the mouth is 20 times a second.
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
SPEED = 0.84       # about 155 words a minute: calm, and easy to read along with
LOUDNESS = 0.085   # RMS of the spoken parts, the same for every line
MOUTH_FPS = 20
<<<<<<< HEAD
# Names the voice gets wrong, written the way they sound. The subtitles keep the real spelling.
SOUNDS = {"Fresnel": "Frenell", "Mahalanobis": "Maha-la-nohbis", "ArcFace": "Arkface"}
=======
VOICE = "bf_emma"   # the name Kokoro gives this voice, not the guide's name
NAME = "sophie"     # the guide
>>>>>>> origin/main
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


<<<<<<< HEAD
def spoken(text):
    for name, sound in SOUNDS.items():
        text = text.replace(name, sound)
    return text


def digest(text, voice):
    return hashlib.sha256(f"{FORMAT}|{voice}|{text}".encode()).hexdigest()[:12]
=======
def digest(text):
    return hashlib.sha256(f"{FORMAT}|{VOICE}|{text}".encode()).hexdigest()[:12]
>>>>>>> origin/main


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
    starts, g, i, shared = [], 0, 0, len(words) - len(groups)
    while i < len(words) and g < len(groups):
        start, end = groups[g]
        starts.append(round(start, 2))
        if shared > 0 and i + 1 < len(words) and " " not in phonemize(f"{words[i]} {words[i + 1]}", "en-gb").strip():
            starts.append(round(start + (end - start) * 0.45, 2))
            i, shared = i + 1, shared - 1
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
    a = ap.parse_args()
    script = json.loads((a.folder / "script.json").read_text())
    lines = {f"{s}-{i + 1}": t for s, step in script["steps"].items() for i, t in enumerate(step["lines"])}
    out = a.folder / NAME
    out.mkdir(exist_ok=True)
    index = out / "voice.json"
    saved = json.loads(index.read_text()) if index.exists() else {}
    old = saved.get("lines", {})
    keep = {k: old[k] for k, t in lines.items() if old.get(k, {}).get("hash") == digest(t) and (out / f"{k}.mp3").exists()}
    todo = [k for k in lines if k not in keep]
    save = lambda: index.write_text(json.dumps({"speed": SPEED, "lines": {key: keep[key] for key in lines if key in keep}}, separators=(",", ":")) + "\n")
    if todo:
        k = model()
<<<<<<< HEAD
        for key in todo:  # a name spoken as two words can't be lined up: say so before recording anything
            if len(k.tokenizer.phonemize(spoken(lines[key]), "en-gb").split()) > len(lines[key].split()):
                raise SystemExit(f"Some word is spoken as two in: {lines[key]}\nReword the line, or add it to SOUNDS.")
        make = lambda text: k.create_timed(spoken(text), a.voice, SPEED, "en-gb", sentence_pause=0.32, clause_pause=0.14)
=======
        make = lambda text: k.create_timed(text, VOICE, SPEED, "en-gb", sentence_pause=0.32, clause_pause=0.14)
>>>>>>> origin/main
        for key in todo:
            audio, rate, timings = make(lines[key])
            loud = np.abs(audio) > 0.02
            audio = audio * (LOUDNESS / np.sqrt((audio[loud] ** 2).mean()))
            audio = np.tanh(audio * 1.05) / 1.05  # no clipped peaks
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(rate), "-ac", "1", "-i", "-",
                            "-b:a", "56k", str(out / f"{key}.mp3")], input=audio.astype("<f4").tobytes(), check=True)
<<<<<<< HEAD
            keep[key] = {"hash": digest(lines[key], a.voice), "dur": round(len(audio) / rate, 2),
                         "words": word_starts(spoken(lines[key]), timings, k.tokenizer.phonemize), "mouth": envelope(audio, rate)}
            print(" ", key, keep[key]["dur"], "s", flush=True)
            save()
=======
            keep[key] = {"hash": digest(lines[key]), "dur": round(len(audio) / rate, 2),
                         "words": word_starts(lines[key], timings, k.tokenizer.phonemize), "mouth": envelope(audio, rate)}
            print(" ", key, keep[key]["dur"], "s")
>>>>>>> origin/main
    for f in out.glob("*.mp3"):
        if f.stem not in lines:
            f.unlink()
    save()


if __name__ == "__main__":
    main()
