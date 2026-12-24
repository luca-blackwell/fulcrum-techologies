"""Two small models for tables, both logistic regressions so every reason can
be read off the weights: will this quote be won, will this machine fail soon.

    python train_tables.py ../../public/corva/js/ai/w-tables.js

There is no real company behind Corva, so the past it learns from is simulated
here. A client build trains the same way on the client's own history.
"""
import json, sys
import numpy as np

rng = np.random.default_rng(4); sig = lambda x: 1 / (1 + np.exp(-x))


def fit(X, y, l2=1e-3):
    X = np.c_[X, np.ones(len(X))]; w = np.zeros(X.shape[1])
    for _ in range(30):
        p = sig(X @ w); g = X.T @ (p - y) / len(y) + l2 * w; H = (X * (p * (1 - p))[:, None]).T @ X / len(y) + l2 * np.eye(len(w))
        w -= np.linalg.solve(H, g)
    return w


def auc(p, y):
    r = np.argsort(np.argsort(p)) + 1; n1 = y.sum(); return float((r[y == 1].sum() - n1 * (n1 + 1) / 2) / (n1 * (len(y) - n1)))


def calib(p, y): return [[round(float(p[m].mean()), 3), round(float(y[m].mean()), 3), int(m.sum())] for a in np.arange(0, 1, .2) if (m := (p >= a) & (p < a + .2)).sum() > 20]


# ---- quotes: price against the price list, days to answer, known customer, size, urgency, options shown
n = 12000
ratio = np.clip(rng.normal(1.02, .13, n), .7, 1.5); days = rng.exponential(1.8, n).clip(0, 14); known = rng.random(n) < .55; big = rng.normal(0, 1, n); rush = rng.random(n) < .25; opt = rng.random(n) < .4; past = np.where(known, rng.poisson(6, n), 0).clip(0, 20)
z = .55 - 7.2 * (ratio - 1) - 9 * np.maximum(0, ratio - 1.12) - .17 * days + .7 * known + .045 * past - .28 * big + .55 * rush + .3 * opt + rng.normal(0, .35, n)
y = (rng.random(n) < sig(z)).astype(float); X = np.c_[(ratio - 1) * 10, np.maximum(0, ratio - 1.12) * 10, days / 3, known, past / 5, big, rush, opt]
tr = slice(0, 9000); te = slice(9000, n); w = fit(X[tr], y[tr]); p = sig(np.c_[X[te], np.ones(n - 9000)] @ w)
win = dict(w=[round(float(v), 4) for v in w], trained=9000, tested=n - 9000, auc=round(auc(p, y[te]), 3), calib=calib(p, y[te])); print("win", win)

# ---- equipment: each unit wears out on its own curve, service slows it, one row per unit and month
rows, ys = [], []
kinds = ["Boiler", "Rooftop AC unit", "Fire alarm panel", "Elevator", "Water heater", "Electrical panel"]; life = [19, 14, 16, 22, 11, 28]
for u in range(9000):
    k = rng.integers(6); age = rng.uniform(0, 17); since = rng.integers(0, 14); fixes = rng.poisson(.35 + age / 14); hot = rng.random() < .33
    h = .0045 * (1 + (age / life[k]) ** 3.2 * 9) * (1 + since / 7) * (1 + .5 * fixes) * (1.45 if hot and k == 1 else 1)
    rows.append([age / 10, (age / 10) ** 2, since / 6, fixes, hot and k == 1, *(k == i for i in range(6))]); ys.append(rng.random() < 1 - (1 - min(.5, h)) ** 3)
X, y = np.array(rows, float), np.array(ys, float); w = fit(X[:7000], y[:7000]); p = sig(np.c_[X[7000:], np.ones(2000)] @ w)
fail = dict(w=[round(float(v), 4) for v in w], kinds=kinds, trained=7000, tested=2000, auc=round(auc(p, y[7000:]), 3), rate=round(float(y.mean()), 3), calib=calib(p, y[7000:])); print("fail", fail)
open(sys.argv[1], "w").write("// Chance of winning a quote, and chance of a unit failing within 90 days.\n// Made by tools/corva-models/train_tables.py on simulated history. Do not edit by hand.\nexport const TABLES = " + json.dumps(dict(win=win, fail=fail), separators=(",", ":")) + ";\n")
