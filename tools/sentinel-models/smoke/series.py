"""Pictures of one tower, one after the other. python series.py <data folder> <camera> <first date> <count> <out.webp>"""
import sys

import cv2
import numpy as np

d, cam, first, count, out = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), sys.argv[5]
Z = np.load(f"{d}/rows.npz"); B = np.memmap(f"{d}/jpg.bin", np.uint8, "r"); at = Z["at"]
I = sorted((i for i in np.flatnonzero(Z["camera"] == cam) if Z["date"][i] >= first), key=lambda i: Z["date"][i])[:count]
assert Z["held"][I].all(), "this tower was used in training"
print([str(Z["date"][i]) for i in I], [Z["boxes"][Z["boxes"][:, 0] == i][:, 1:].round().tolist() for i in I])
cv2.imwrite(out, np.vstack([cv2.imdecode(np.asarray(B[at[i]:at[i + 1]]), 1) for i in I]), [cv2.IMWRITE_WEBP_QUALITY, 78])
