"""One held-out clip as a sheet of pictures. python clip.py <data folder> <clip> <first> <count> <out.webp>"""
import sys

import cv2
import numpy as np

data, name, first, count, out = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), sys.argv[5]
X, Z = np.load(f"{data}/frames.npy", mmap_mode="r"), np.load(f"{data}/rows.npz")
I = np.flatnonzero(Z["rows"][:, 0] == list(Z["names"]).index(name))
assert Z["rows"][I[0], 2], "this clip was used in training"
f = [np.asarray(X[i]) for i in I[first:first + count]]
f += [np.zeros_like(f[0])] * (-len(f) % 8)
cv2.imwrite(out, np.vstack([np.hstack(f[i:i + 8]) for i in range(0, len(f), 8)]), [cv2.IMWRITE_WEBP_QUALITY, 88])
