"""Trains the sentence reader: node text-data.mjs > data.json, then this.

    python train_text.py data.json ../../public/corva/js/ai/w-text.js
"""
import json, sys
import jax, jax.numpy as jnp, numpy as np
from pack import pack, write

raw = json.load(open(sys.argv[1])); labels = raw["labels"]; B, D, H, L = 2048, 24, 40, 96


def table(rows):
    x = np.full((len(rows), L), B); n = np.zeros(len(rows))
    for i, (_, f) in enumerate(rows):
        f = f[:L]; x[i, :len(f)] = f; n[i] = max(1, len(f))
    return jnp.array(x), jnp.array(n), jnp.array([r[0] for r in rows])


X, N, Y = table(raw["train"]); HX, HN, HY = table(raw["held"]); QX, QN, QY = table(raw["test"])
key = jax.random.PRNGKey(3); k = jax.random.split(key, 4)
P = dict(e=jax.random.normal(k[0], (B, D)) * .1, h=jax.random.normal(k[1], (D, H)) * .2, hb=jnp.zeros(H), o=jax.random.normal(k[2], (H, len(labels))) * .15, ob=jnp.zeros(len(labels)))


def fwd(p, x, n, drop=None):
    m = (x < B)
    if drop is not None: m = m & (jax.random.uniform(drop, x.shape) > .25)
    v = (p["e"][jnp.minimum(x, B - 1)] * m[..., None]).sum(1) / jnp.sqrt(jnp.maximum(1, m.sum(1)))[:, None]
    return jax.nn.relu(v @ p["h"] + p["hb"]) @ p["o"] + p["ob"]


def loss(p, x, n, y, r):
    lp = jax.nn.log_softmax(fwd(p, x, n, r)); t = jax.nn.one_hot(y, len(labels)) * .95 + .05 / len(labels)
    return -(t * lp).sum(1).mean() + 2e-5 * sum((v ** 2).sum() for v in p.values())


@jax.jit
def step(p, m, v, i, x, n, y, r):
    g = jax.grad(loss)(p, x, n, y, r); lr = .004 * jnp.minimum(1, i / 200) * .5 * (1 + jnp.cos(jnp.pi * i / T))
    m = jax.tree.map(lambda a, b: .9 * a + .1 * b, m, g); v = jax.tree.map(lambda a, b: .999 * a + .001 * b * b, v, g)
    return jax.tree.map(lambda w, a, b: w - lr * (a / (1 - .9 ** i)) / (jnp.sqrt(b / (1 - .999 ** i)) + 1e-8), p, m, v), m, v


T = 3500; z = jax.tree.map(jnp.zeros_like, P); m, v = z, z; rng = np.random.default_rng(1)
for i in range(1, T + 1):
    b = rng.integers(0, len(Y), 256); P, m, v = step(P, m, v, i, X[b], N[b], Y[b], jax.random.fold_in(key, i))
pred = np.array(fwd(P, HX, HN)); y = np.array(HY); acc = (pred.argmax(1) == y).mean()
print("held out", len(y), "accuracy", round(float(acc), 3), "| train", round(float((np.array(fwd(P, X, N)).argmax(1) == np.array(Y)).mean()), 3))
for a, b in zip(y[pred.argmax(1) != y], pred.argmax(1)[pred.argmax(1) != y]): print("  ", labels[a], "->", labels[b])
# One temperature so that "80% sure" is right about 80% of the time.
temps = np.linspace(.3, 2, 60); nll = [-np.log(np.array(jax.nn.softmax(jnp.array(pred) / t))[np.arange(len(y)), y] + 1e-9).mean() for t in temps]
temp = float(temps[int(np.argmin(nll))]); print("temperature", round(temp, 2))
test = np.array(fwd(P, QX, QN)).argmax(1); ty = np.array(QY); tacc = float((test == ty).mean()); print("test", len(ty), "accuracy", round(tacc, 3))
for a, b in zip(ty[test != ty], test[test != ty]): print("  ", labels[a], "->", labels[b])
n = sum(int(np.prod(w.shape)) for w in P.values())
write(sys.argv[2], "Reads what a customer means. Trained on written examples, tested on others.", "TEXT", dict(labels=labels, words=raw["words"], temp=round(temp, 3), params=n, tested=len(ty), acc=round(tacc, 3), emb=pack(P["e"]), h=pack(P["h"]), hb=pack(P["hb"]), o=pack(P["o"]), ob=pack(P["ob"])))
print(n, "weights")
