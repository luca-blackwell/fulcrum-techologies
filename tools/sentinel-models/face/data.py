"""Face crops of people who don't exist, to one array. python -I data.py <out folder>

willalexm/synthetic-identity-faces, CC BY 4.0. Only the columns needed are read,
2 GB instead of 36.
"""
import concurrent.futures as cf
import io
import os
import sys
import urllib.request

import cv2
import numpy as np
import pyarrow.parquet as pq

BASE = "https://huggingface.co/datasets/willalexm/synthetic-identity-faces/resolve/main/data/"
FILES = [(s, i, n) for s, n in (("train", 18), ("validation", 2), ("test", 3)) for i in range(n)]


class Far(io.RawIOBase):
    """A file on a server, read piece by piece."""
    def __init__(self, url):
        r = urllib.request.urlopen(urllib.request.Request(url, headers={"Range": "bytes=0-0"}))
        self.url, self.at, self.n = url, 0, int(r.headers["Content-Range"].split("/")[1])

    def seekable(self): return True
    def readable(self): return True
    def tell(self): return self.at

    def seek(self, o, w=0):
        self.at = [o, self.at + o, self.n + o][w]
        return self.at

    def read(self, k=-1):
        k = self.n - self.at if k < 0 else k
        if not k: return b""
        for t in range(5):
            try:
                b = urllib.request.urlopen(urllib.request.Request(self.url, headers={"Range": f"bytes={self.at}-{self.at + k - 1}"}), timeout=60).read()
                break
            except OSError:
                if t == 4: raise
        self.at += len(b)
        return b


def part(a):
    s, i, n = a
    f, X, R = pq.ParquetFile(Far(f"{BASE}{s}-{i:05d}-of-{n:05d}.parquet")), [], []
    for g in range(f.metadata.num_row_groups):
        for r in f.read_row_group(g, columns=["crop", "identity", "var", "landmarks"]).to_pylist():
            if not r["crop"]: continue
            X.append(cv2.imdecode(np.frombuffer(r["crop"]["bytes"], np.uint8), 1)); R.append((s, r["identity"], r["var"], r["landmarks"]))
    return X, R


if __name__ == "__main__":
    out = sys.argv[1]; os.makedirs(out, exist_ok=True); X, R = [], []
    with cf.ThreadPoolExecutor(4) as p:
        for x, r in p.map(part, FILES): X += x; R += r; print(len(X), flush=True)
    np.save(f"{out}/crops.npy", np.stack(X))
    np.savez(f"{out}/rows.npz", split=[r[0] for r in R], who=[r[1] for r in R], var=[r[2] for r in R], marks=np.array([r[3] for r in R], np.float32))
    print("done", np.stack(X[:1]).shape, len(set(r[1] for r in R)), "people")
