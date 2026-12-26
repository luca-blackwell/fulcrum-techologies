"""One face from the front, turned a little to both sides, for the card "a person or a photo".

    python turn.py <picture 768x768> <out.webp>

The person does not exist (synthetic-identity-faces, picture "base" of b_id0976).
A rough depth of the head (an egg, with a nose on it) moves every point the way it
would move on a real head. Prints the points of the card with their depth.
"""
import sys

import cv2
import numpy as np

N, SIDE, MOST = 21, 300, 0.40   # pictures, their size, how far it turns (radians)
im = cv2.imread(sys.argv[1]); y, x = np.mgrid[0:768, 0:768].astype(np.float32); CX = 383.0


def bump(cx, cy, w, h): return np.exp(-((x - cx) / w) ** 2 - ((y - cy) / h) ** 2)


egg = np.sqrt(np.clip(1 - ((x - CX) / 235) ** 2 - ((y - 330) / 345) ** 2, 0, 1)) * 200
egg = cv2.GaussianBlur(egg, (0, 0), 22)
Z = egg + 46 * bump(382, 425, 34, 40) + 24 * bump(382, 365, 20, 60) - 14 * bump(290, 348, 40, 24) - 14 * bump(465, 348, 40, 24) + 12 * bump(380, 530, 60, 26) + 45 * bump(CX, 760, 420, 120)
Z = np.float32(Z - 95)   # the neck is the axis, so the back of the head hardly moves


def turned(a):
    mx, my = x.copy(), y.copy()
    for _ in range(6):   # which point of the picture ends up here
        z = cv2.remap(Z, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        mx = np.float32(x - z * np.sin(a) * soft_at(mx))
    return cv2.remap(im, mx, my, cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)


soft = np.float32(cv2.GaussianBlur(np.clip(egg / 60 + 0.8 * bump(CX, 760, 420, 130), 0, 1), (0, 0), 30))
def soft_at(mx): return cv2.remap(soft, mx, y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)


out = np.zeros((3 * SIDE, 7 * SIDE, 3), np.uint8)
for i in range(N):
    p = turned((i / (N - 1) * 2 - 1) * MOST)[14:754, 13:753]
    out[i // 7 * SIDE:(i // 7 + 1) * SIDE, i % 7 * SIDE:(i % 7 + 1) * SIDE] = cv2.resize(p, (SIDE, SIDE), interpolation=cv2.INTER_AREA)
cv2.imwrite(sys.argv[2], out, [cv2.IMWRITE_WEBP_QUALITY, 80])
P = [(247, 345), (330, 353), (432, 350), (512, 346), (291, 332), (469, 330), (222, 315), (330, 316), (398, 316), (542, 318), (382, 350), (382, 395), (382, 432), (330, 440), (434, 438), (303, 524), (456, 524), (381, 507), (381, 552), (200, 440), (558, 440), (240, 560), (520, 560), (383, 645)]
print([[round((a - 13) / 740, 3), round((b - 14) / 740, 3), round(float(Z[b, a] * soft[b, a]) / 740, 3)] for a, b in P])
