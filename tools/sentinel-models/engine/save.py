"""PyTorch to the file the browser loads. python save.py <weights.pt> <kinds, or face> <out.bin> [test.bin]

Batch norms are folded into the convolution before them, and the numbers are
stored as 16-bit floats in the order the engine multiplies them.
"""
import json
import pathlib
import sys

import numpy as np
import torch

sys.path.insert(0, str(pathlib.Path(__file__).parents[1] / "drone"))
sys.path.insert(1, str(pathlib.Path(__file__).parents[1] / "face"))
from model import Block, Eye  # noqa: E402

src, dst = sys.argv[1], sys.argv[3]
face = sys.argv[2] == "face"
if face:
    from face import Face
m = Face() if face else Eye(kinds=int(sys.argv[2]))
m.load_state_dict(torch.load(src)); m.eval()
if face:  # fold the last centering into the layer before it
    k = (m.center.running_var + m.center.eps) ** -.5
    m.out.weight.data *= k[:, None]; m.out.bias.data = (m.out.bias.data - m.center.running_mean) * k
    m.center = torch.nn.Identity()
P = []


def put(name, v): P.append((name, v.detach().numpy().astype(np.float32)))


def conv(name, c, bn=None):  # weights [window * in, out]
    w, b = c.weight, c.bias if c.bias is not None else torch.zeros(c.out_channels)
    if bn is not None:
        g = bn.weight / (bn.running_var + bn.eps).sqrt(); w = w * g.view(-1, 1, 1, 1); b = (b - bn.running_mean) * g + bn.bias
    if c.groups > 1: put(name + ".w", w[:, 0].permute(1, 2, 0).reshape(-1, w.shape[0]))
    else: put(name + ".w", w.permute(2, 3, 1, 0).reshape(-1, w.shape[0]))
    put(name + ".b", b)


def dense(name, l): put(name + ".w", l.weight.T); put(name + ".b", l.bias)


def block(name, b): conv(name + ".see", b.f[0], b.f[1]); conv(name + ".mix", b.f[2]); conv(name + ".out", b.f[4])


conv("a", m.a[0], m.a[1])
for n in "bcd":
    s = getattr(m, n); conv(n, s[0][0], s[0][1])
    for i, b in enumerate(x for x in s if isinstance(x, Block)): block(f"{n}{i + 1}", b)
put("pos", m.pos[0])
for i, l in enumerate(m.att):
    put(f"att{i}.n1.w", l.n1.weight); put(f"att{i}.n1.b", l.n1.bias); put(f"att{i}.n2.w", l.n2.weight); put(f"att{i}.n2.b", l.n2.bias)
    dense(f"att{i}.qkv", l.qkv); dense(f"att{i}.out", l.out); dense(f"att{i}.up", l.mlp[0]); dense(f"att{i}.down", l.mlp[2])
if face: dense("squeeze", m.squeeze); dense("out", m.out)
else: conv("up1", m.up1); conv("up2", m.up2); block("m1", m.m1); block("m2", m.m2)
for n in () if face else ("where", "shape"): conv(n + "1", getattr(m, n)[0]); conv(n + "2", getattr(m, n)[2])
head = json.dumps([[n, list(v.shape)] for n, v in P], separators=(",", ":"))
head += " " * ((len(head) + 1) % 2)  # the numbers start at an even byte
with open(dst, "wb") as f:
    f.write(head.encode() + b"\n")
    for _, v in P: f.write(v.astype("<f2").tobytes())
print(sum(v.size for _, v in P), "numbers")
if len(sys.argv) > 4:  # one input and the right answer, to check the browser's engine
    x = torch.rand(1, 3, *((112, 112) if face else (256, 320)), generator=torch.Generator().manual_seed(1))
    with torch.no_grad(): y = m(x)
    y = [y[0]] if face else [v[0].permute(1, 2, 0) for v in y]
    np.concatenate([v.numpy().ravel() for v in [x[0].permute(1, 2, 0), *y]]).astype("<f4").tofile(sys.argv[4])
