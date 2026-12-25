"""Real thermal video to arrays. Every third frame, so three in a row cover 0.2 seconds.

    python -I data.py <Drone-detection-dataset> <out folder>

The footage is CC0: github.com/DroneDetectionThesis/Drone-detection-dataset
Whole blocks of neighboring clips are held out, because clips filmed one after
the other show the same sky.
"""
import glob
import os
import re
import sys

import cv2
import numpy as np
from mcos_decoder import load_groundtruth

KINDS = ["DRONE", "BIRD", "AIRPLANE", "HELICOPTER"]
STEP = 3
src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
files = sorted(glob.glob(f"{src}/Data/Video_IR/IR_*.mp4"))
by = {k: [f for f in files if f"IR_{k}_" in f] for k in KINDS}
held = set()
for fs in by.values():  # two blocks of a tenth each
    n = max(2, len(fs) // 10)
    for a in (len(fs) // 4, 3 * len(fs) // 4):
        held.update(fs[a:a + n])
count = sum((int(cv2.VideoCapture(f).get(7)) + STEP - 1) // STEP + 1 for f in files)
X = np.lib.format.open_memmap(f"{out}/frames.npy", "w+", np.uint8, (count, 256, 320))
rows, names, i = [], [], 0
for c, k in enumerate(KINDS):
    for f in by[k]:
        boxes, v, t = load_groundtruth(f[:-4] + "_LABELS.mat"), cv2.VideoCapture(f), 0
        clip = len(names)
        names.append(os.path.basename(f)[:-4])
        while v.grab():
            if t % STEP == 0:
                im = v.retrieve()[1][..., 0]
                X[i] = im if im.shape == (256, 320) else cv2.resize(im, (320, 256))
                b = boxes[t] if t < len(boxes) else None
                rows.append([clip, c, f in held, *(b if b is not None else [np.nan] * 4)])
                i += 1
            t += 1
np.savez(f"{out}/rows.npz", rows=np.array(rows, np.float32), names=names, kinds=KINDS)
r = np.array(rows, np.float32)
print(i, "frames,", len(names), "clips, held out", len(held), "clips and", int(r[:, 2].sum()), "frames")
