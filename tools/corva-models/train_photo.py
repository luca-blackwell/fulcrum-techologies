"""Teaches the photo reader what is broken, and writes public/corva/js/ai/photo.bin.

    pip install torch timm pillow numpy
    python train_photo.py out.bin train-folder... --test test-folder...

A picture's label is its file name up to the first dash (leak-3.png). The shipped sample
photos are always in the test folders, so the reader never learned the ones on screen.
It starts from MobileNetV3-small-050 (timm, Apache 2.0, trained on ImageNet), without its
two last layers. Three trainings with a part held out give a second opinion next to the test
score, and set how sure the reader may sound.
"""
import glob, json, os, struct, sys
import numpy as np, timm, torch, torch.nn as nn, torch.nn.functional as F
from PIL import Image

L = ["leak", "outlet", "duct", "vent", "ac", "alarm", "light", "none"]; H, W = 192, 256
out, rest = sys.argv[1], sys.argv[2:]; cut = rest.index("--test"); torch.manual_seed(0); rng = np.random.default_rng(0)


def read(dirs):
    fs = sorted(f for d in dirs for f in glob.glob(d + "/*") if f.lower().endswith((".png", ".webp", ".jpg")))
    x = np.stack([np.asarray(Image.open(f).convert("RGB").resize((320, 240), Image.LANCZOS)) for f in fs])
    return torch.tensor(x).permute(0, 3, 1, 2).float() / 255, torch.tensor([L.index(os.path.basename(f).split("-")[0]) for f in fs]), fs


class Eye(nn.Module):
    def __init__(s):
        super().__init__(); m = timm.create_model("mobilenetv3_small_050.lamb_in1k", pretrained=True)
        s.stem, s.bn, s.blocks, s.drop, s.head = m.conv_stem, m.bn1, m.blocks, nn.Dropout(.3), nn.Linear(288, len(L))
        s.register_buffer("m", torch.tensor([.485, .456, .406]).view(1, 3, 1, 1)); s.register_buffer("d", torch.tensor([.229, .224, .225]).view(1, 3, 1, 1))
    def maps(s, x): return s.blocks(s.bn(s.stem((x - s.m) / s.d)))
    def forward(s, x): return s.head(s.drop(s.maps(x).mean((2, 3))))


def vary(x):   # another camera position, light, sharpness and noise every time
    n = x.shape[0]; a = (torch.rand(n) - .5) * .5; z = .62 + torch.rand(n) * .5; f = (torch.rand(n) < .5).float() * 2 - 1
    t = torch.stack([torch.stack([z * f * a.cos(), -z * a.sin(), (torch.rand(n) - .5) * .35], 1), torch.stack([z * f * a.sin(), z * a.cos(), (torch.rand(n) - .5) * .35], 1)], 1)
    x = F.grid_sample(x, F.affine_grid(t, (n, 3, H, W), align_corners=False), padding_mode="reflection", align_corners=False)
    x = (x * (.6 + .8 * torch.rand(n, 1, 1, 1)) * (.86 + .28 * torch.rand(n, 3, 1, 1)) + (torch.rand(n, 1, 1, 1) - .5) * .12); g = x.mean(1, keepdim=True)
    x = g + (x - g) * (.3 + 1.1 * torch.rand(n, 1, 1, 1))
    if torch.rand(1) < .35: x = F.interpolate(F.avg_pool2d(x, 2), (H, W), mode="bilinear")
    return (x + torch.randn_like(x) * .03 * torch.rand(n, 1, 1, 1)).clamp(0, 1)


def fit(X, Y, steps):
    m = Eye().train(); body = [p for k, p in m.named_parameters() if not k.startswith("head")]
    opt = torch.optim.AdamW([dict(params=body, lr=4e-4), dict(params=m.head.parameters(), lr=4e-3)], weight_decay=.02); s = torch.optim.lr_scheduler.OneCycleLR(opt, [4e-4, 4e-3], steps)
    for q in m.modules():
        if isinstance(q, nn.BatchNorm2d): q.eval()   # too few pictures to measure again
    w = torch.bincount(Y, minlength=len(L)).float(); w = (1 / w)[Y]
    for i in range(steps):
        b = torch.multinomial(w, 32, replacement=True); loss = F.cross_entropy(m(vary(X[b])), Y[b], label_smoothing=.05); opt.zero_grad(); loss.backward(); opt.step(); s.step()
    return m.eval()


small = lambda x: F.interpolate(x, (H, W), mode="bilinear", antialias=True)
def score(m, X):
    with torch.no_grad(): return m(small(X))


X, Y, _ = read(rest[:cut]); TX, TY, tf = read(rest[cut + 1:]); print(len(Y), "to learn from,", len(TY), "to test")
STEPS, FOLDS = int(os.environ.get("STEPS", 160)), int(os.environ.get("FOLDS", 3)); fold = torch.tensor(rng.permutation(len(Y)) % FOLDS); ok = 0; zs = torch.zeros(len(Y), len(L))
for k in range(FOLDS): m = fit(X[fold != k], Y[fold != k], STEPS); zs[fold == k] = score(m, X[fold == k])
print("held out in turn:", (zs.argmax(1) == Y).float().mean().item())
temps = torch.linspace(.5, 3, 51); temp = temps[torch.stack([F.cross_entropy(zs / t, Y) for t in temps]).argmin()].item()
m = fit(X, Y, STEPS); z = score(m, TX); hit = z.argmax(1) == TY; print("test:", int(hit.sum()), "of", len(TY), "temperature", temp)
for i in (~hit).nonzero()[:, 0]: print("  wrong:", tf[i], "read as", L[z[i].argmax()])

# ---------- write it down ----------
data = b""; total = 0
def layer(c, bn=None, act="", linear=False):
    global data, total
    w = c.weight.detach().clone(); b = c.bias.detach().clone() if c.bias is not None else torch.zeros(w.shape[0])
    if bn is not None: g = bn.weight.detach() / (bn.running_var + bn.eps).sqrt(); w = w * g.view(-1, 1, 1, 1); b = bn.bias.detach() - bn.running_mean * g
    f = w.reshape(w.shape[0], -1); s = f.abs().amax(1).clamp_min(1e-9) / 127; q = (f / s[:, None]).round().to(torch.int8)
    data += s.numpy().astype("<f4").tobytes() + b.numpy().astype("<f4").tobytes() + q.numpy().tobytes(); total += q.numel() + len(b)
    return dict(k=1 if linear else c.kernel_size[0], s=1 if linear else c.stride[0], out=w.shape[0], n=q.numel(), act=act, **({"each": 1} if not linear and c.groups > 1 else {}))
act = lambda bn: {"Hardswish": "hs", "ReLU": "re", "Identity": ""}[type(bn.act).__name__]
B = [dict(layers=[layer(m.stem, m.bn, act(m.bn))])]
for st in m.blocks:
    for b in st:
        se = lambda: [dict(a=layer(b.se.conv_reduce, None, {"ReLU": "re", "Hardswish": "hs"}[type(b.se.act1).__name__]), b=layer(b.se.conv_expand))] if hasattr(b, "se") and hasattr(b.se, "conv_reduce") else []
        if hasattr(b, "conv_pwl"): ls = [layer(b.conv_pw, b.bn1, act(b.bn1)), layer(b.conv_dw, b.bn2, act(b.bn2))]; ls += se(); ls += [layer(b.conv_pwl, b.bn3, act(b.bn3))]
        elif hasattr(b, "conv_dw"): ls = [layer(b.conv_dw, b.bn1, act(b.bn1))]; ls += se(); ls += [layer(b.conv_pw, b.bn2, act(b.bn2))]
        else: ls = [layer(b.conv, b.bn1, act(b.bn1))]
        B.append(dict(layers=ls, skip=bool(getattr(b, "has_skip", False))))
hd = layer(m.head, linear=True)
info = dict(labels=L, size=[H, W], mean=m.m.flatten().tolist(), std=m.d.flatten().tolist(), temp=round(temp, 3), params=total, trained=len(Y), tested=len(TY), right=int(hit.sum()), blocks=B, head=hd)
j = json.dumps(info, separators=(",", ":")).encode(); open(out, "wb").write(struct.pack("<I", len(j)) + j + data); print(os.path.getsize(out) // 1000, "kB,", total, "weights")
# One picture and its answer, for test/corva/photo.test.mjs: the browser must agree.
px = (small(TX[:1]) * 255).round().clamp(0, 255); z = m(px / 255)[0].detach()
open(os.environ.get("CHECK", os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../test/corva/photo-check.bin")), "wb").write(px.to(torch.uint8).numpy().tobytes() + z.numpy().astype("<f4").tobytes())
