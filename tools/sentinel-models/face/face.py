"""The face network: a picture of 112 x 112 in, a direction in 256 dimensions out."""
import pathlib
import sys

import torch
import torch.nn as nn

sys.path.insert(0, str(pathlib.Path(__file__).parents[1] / "drone"))
from model import Attend, Block, down  # noqa: E402


class Face(nn.Module):
    def __init__(self, c=(32, 64, 128, 192), out=256):
        super().__init__()
        self.a = down(3, c[0])
        self.b = nn.Sequential(down(c[0], c[1]), Block(c[1]), Block(c[1]))
        self.c = nn.Sequential(down(c[1], c[2]), Block(c[2]), Block(c[2]), Block(c[2]))
        self.d = nn.Sequential(down(c[2], c[3]), Block(c[3]), Block(c[3]))
        self.pos = nn.Parameter(torch.zeros(1, 49, c[3]))
        self.att = nn.ModuleList(Attend(c[3]) for _ in range(2))
        self.squeeze, self.out = nn.Linear(c[3], 32), nn.Linear(49 * 32, out)
        self.center = nn.BatchNorm1d(out, affine=False)  # without it all faces point the same way

    def forward(self, x):
        x = self.d(self.c(self.b(self.a(x)))).flatten(2).transpose(1, 2) + self.pos
        for l in self.att: x = l(x)
        return self.center(self.out(self.squeeze(x).flatten(1)))
