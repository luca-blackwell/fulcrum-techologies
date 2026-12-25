"""The thermal network: three frames in, every flying thing out.

A convolutional backbone finds small hot shapes, a transformer lets every part
of the picture look at every other part, and the heads say where, what, how big
and where it was a fifth of a second ago (that links the frames into tracks).
"""
import torch
import torch.nn as nn
import torch.nn.functional as F


class Block(nn.Module):
    """Depthwise 5x5, then two dense layers per pixel, added to the input (ConvNeXt)."""
    def __init__(self, c):
        super().__init__()
        self.f = nn.Sequential(nn.Conv2d(c, c, 5, padding=2, groups=c), nn.BatchNorm2d(c), nn.Conv2d(c, 3 * c, 1), nn.ReLU(), nn.Conv2d(3 * c, c, 1))

    def forward(self, x):
        return x + self.f(x)


class Attend(nn.Module):
    def __init__(self, c, heads=4):
        super().__init__()
        self.n1, self.n2, self.h = nn.LayerNorm(c), nn.LayerNorm(c), heads
        self.qkv, self.out = nn.Linear(c, 3 * c), nn.Linear(c, c)
        self.mlp = nn.Sequential(nn.Linear(c, 2 * c), nn.ReLU(), nn.Linear(2 * c, c))

    def forward(self, x):
        B, N, C = x.shape
        q, k, v = self.qkv(self.n1(x)).reshape(B, N, 3, self.h, C // self.h).permute(2, 0, 3, 1, 4)
        w = (q @ k.transpose(-1, -2) * (C // self.h) ** -0.5).softmax(-1)
        self.seen = w  # which patches look at which
        x = x + self.out((w @ v).transpose(1, 2).reshape(B, N, C))
        return x + self.mlp(self.n2(x))


def down(a, b):
    return nn.Sequential(nn.Conv2d(a, b, 3, 2, 1), nn.BatchNorm2d(b), nn.ReLU())


class Eye(nn.Module):
    def __init__(self, c=(16, 32, 64, 128), kinds=4, layers=3):
        super().__init__()
        self.a = down(3, c[0])
        self.b = nn.Sequential(down(c[0], c[1]), Block(c[1]), Block(c[1]))
        self.c = nn.Sequential(down(c[1], c[2]), Block(c[2]), Block(c[2]))
        self.d = nn.Sequential(down(c[2], c[3]), Block(c[3]))
        self.pos = nn.Parameter(torch.zeros(1, 320, c[3]))
        self.att = nn.ModuleList(Attend(c[3]) for _ in range(layers))
        self.up1, self.up2 = nn.Conv2d(c[3], c[2], 1), nn.Conv2d(c[2], c[1], 1)
        self.m1, self.m2 = Block(c[2]), Block(c[1])
        self.where = nn.Sequential(nn.Conv2d(c[1], 48, 3, padding=1), nn.ReLU(), nn.Conv2d(48, kinds, 1))
        self.shape = nn.Sequential(nn.Conv2d(c[1], 48, 3, padding=1), nn.ReLU(), nn.Conv2d(48, 6, 1))
        nn.init.constant_(self.where[-1].bias, -4.6)

    def forward(self, x):
        b = self.b(self.a(x)); c = self.c(b); d = self.d(c)
        t = d.flatten(2).transpose(1, 2) + self.pos
        for l in self.att:
            t = l(t)
        d = t.transpose(1, 2).reshape(d.shape)
        c = self.m1(c + F.interpolate(self.up1(d), scale_factor=2.0, mode="nearest"))
        b = self.m2(b + F.interpolate(self.up2(c), scale_factor=2.0, mode="nearest"))
        return self.where(b), self.shape(b)  # 64x80: 4 kinds, and dx dy log w log h, moved x y


if __name__ == "__main__":
    import time
    m = Eye(); print(sum(p.numel() for p in m.parameters()), "learned numbers")
    x = torch.rand(16, 3, 256, 320); t = time.time()
    for _ in range(4):
        a, b = m(x); (a.mean() + b.mean()).backward()
    print((time.time() - t) / 4, "s for a batch of 16", a.shape)
