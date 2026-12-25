"""Face crops of people who don't exist, to one array. python -I data.py <out folder>

willalexm/synthetic-identity-faces, CC BY 4.0. Only the columns needed are read,
2 GB instead of 36.
"""
import io
import os
import sys
import time
import urllib.error
import urllib.request

import cv2
import numpy as np
import pyarrow.parquet as pq

BASE = "https://huggingface.co/datasets/willalexm/synthetic-identity-faces/resolve/main/data/"
FILES = [(s, i, n) for s, n in (("train", 18), ("validation", 2), ("test", 3)) for i in range(n)]


def ask(url, a, b):
    """Bytes a to b. When the server says it is too much, wait as long as it asks."""
    for t in range(8):
        try: return urllib.request.urlopen(urllib.request.Request(url, headers={"Range": f"bytes={a}-{b}"}), timeout=90)
        except urllib.error.HTTPError as e:
            if e.code != 429 and e.code < 500: raise
            time.sleep(int(e.headers.get("Retry-After") or 0) or 20 * 2 ** t)
        except OSError: time.sleep(5 * 2 ** t)
    raise OSError("the server keeps refusing")


class Far(io.RawIOBase):
    """A file on a server, read piece by piece."""
    def __init__(self, url):
        r = ask(url, 0, 0)
        self.url, self.at, self.n = r.geturl(), 0, int(r.headers["Content-Range"].split("/")[1])  # straight to the storage

    def seekable(self): return True
    def readable(self): return True
    def tell(self): return self.at

    def seek(self, o, w=0):
        self.at = [o, self.at + o, self.n + o][w]
        return self.at

    def read(self, k=-1):
        k = self.n - self.at if k < 0 else k
        b = ask(self.url, self.at, self.at + k - 1).read() if k else b""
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
    for a in FILES:
        f = f"{out}/{a[0]}-{a[1]}.npz"
        if not os.path.exists(f):
            x, r = part(a)
            np.savez(f, x=np.stack(x), split=[q[0] for q in r], who=[q[1] for q in r], var=[q[2] for q in r], marks=np.array([q[3] for q in r], np.float32))
        Z = np.load(f); X.append(Z["x"]); R.append([Z[k] for k in ("split", "who", "var", "marks")]); print(f, len(X[-1]), flush=True)
    np.save(f"{out}/crops.npy", np.concatenate(X))
    np.savez(f"{out}/rows.npz", **{k: np.concatenate([r[i] for r in R]) for i, k in enumerate(("split", "who", "var", "marks"))})
    print("done", sum(map(len, X)))
