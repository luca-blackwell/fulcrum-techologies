"""Writes a network's weights as a small JavaScript module (8-bit, base64)."""
import base64, json
import numpy as np


def pack(w):
    w = np.asarray(w, np.float32)
    scale = float(np.abs(w).max() / 127) or 1.0
    return {"shape": list(w.shape), "scale": float(f"{scale:.6g}"), "data": base64.b64encode(np.round(w / scale).astype(np.int8).tobytes()).decode()}


def write(path, note, name, obj):
    with open(path, "w") as f:
        f.write(f"// {note}\n// Made by tools/corva-models. Do not edit by hand.\nexport const {name} = {json.dumps(obj, separators=(',', ':'))};\n")
