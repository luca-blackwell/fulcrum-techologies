"""The faces in the demo, as one sheet. python people.py <data folder> <out.webp>

Three on staff with five pictures each, then the stranger as the night camera
sees them, then the photo held up at the door. All from the test set.
"""
import sys

import cv2
import numpy as np

X, Z = np.load(f"{sys.argv[1]}/crops.npy", mmap_mode="r"), np.load(f"{sys.argv[1]}/rows.npz")
STAFF, STRANGER = ["b_id0680", "b_id0530", "b_id0976"], "b_id0935"


def get(who, var):
    i = np.flatnonzero((Z["who"] == who) & (Z["var"] == var))
    assert len(i) and Z["split"][i[0]] == "test", (who, var)
    return np.asarray(X[i[0]])


P = []
for s in STAFF:
    have = [v for v in Z["var"][Z["who"] == s] if v in ("v01", "v02", "v03", "v05", "v06", "v07", "v08", "v14", "v15", "v16", "v17", "v18")]
    P += [get(s, "base")] + [get(s, v) for v in sorted(have)[:4]]
P += [get(STRANGER, "v20"), get(STAFF[2], "v28" if "v28" in Z["var"][Z["who"] == STAFF[2]] else "v27"), np.zeros_like(P[0])]
cv2.imwrite(sys.argv[2], np.vstack([np.hstack(P[i:i + 6]) for i in range(0, 18, 6)]), [cv2.IMWRITE_WEBP_QUALITY, 90])
