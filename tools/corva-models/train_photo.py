"""Trains the photo reader: node photo-data.mjs out.bin, then this.

    python train_photo.py out.bin ../../public/corva/js/ai/w-photo.js
"""
import sys
import jax, jax.numpy as jnp, numpy as np
from pack import pack, write

L = ["leak", "outlet", "duct", "vent", "ac", "alarm", "light", "none"]; H, W = 36, 48
raw = np.fromfile(sys.argv[1], np.uint8).reshape(-1, 1 + H * W * 3)
Y, X = raw[:, 0].astype(int), raw[:, 1:].reshape(-1, H, W, 3).astype(np.float32) / 255 - .5
nt = 1600; tx, ty, X, Y = X[-nt:], Y[-nt:], X[:-nt], Y[:-nt]     # the last four batches are only for testing
key = jax.random.PRNGKey(0); C = [(5, 3, 12), (3, 12, 20), (3, 20, 28)]
P = {f"c{i}": jax.random.normal(jax.random.fold_in(key, i), (k, k, a, b)) * (2 / (k * k * a)) ** .5 for i, (k, a, b) in enumerate(C)}
P |= {f"b{i}": jnp.zeros(c[2]) for i, c in enumerate(C)} | dict(o=jax.random.normal(key, (56, 8)) * .1, ob=jnp.zeros(8))


def fwd(p, x):
    for i, (k, _, _) in enumerate(C):
        q = k // 2; h, w = x.shape[1:3]; pad = [(q, q), (q, q)]
        x = jax.nn.relu(jax.lax.conv_general_dilated(x, p[f"c{i}"], (2, 2), pad, dimension_numbers=("NHWC", "HWIO", "NHWC")) + p[f"b{i}"])
    return jnp.concatenate([x.mean((1, 2)), x.max((1, 2))], 1) @ p["o"] + p["ob"]


def loss(p, x, y):
    t = jax.nn.one_hot(y, 8) * .94 + .06 / 8
    return -(t * jax.nn.log_softmax(fwd(p, x))).sum(1).mean() + 1e-4 * sum((v ** 2).sum() for v in p.values())


T = 1500


@jax.jit
def step(p, m, v, i, x, y, r):
    a, b, c, d = jax.random.split(r, 4); n = x.shape[0]
    x = x * jax.random.uniform(a, (n, 1, 1, 1), minval=.7, maxval=1.3) + jax.random.uniform(b, (n, 1, 1, 3), minval=-.12, maxval=.12) + jax.random.normal(c, x.shape) * .03
    x = jnp.where(jax.random.bernoulli(d, .5, (n, 1, 1, 1)), x[:, :, ::-1], x)
    l, g = jax.value_and_grad(loss)(p, x, y); lr = .003 * jnp.minimum(1, i / 100) * .5 * (1 + jnp.cos(jnp.pi * i / T))
    m = jax.tree.map(lambda a, b: .9 * a + .1 * b, m, g); v = jax.tree.map(lambda a, b: .999 * a + .001 * b * b, v, g)
    return jax.tree.map(lambda w, a, b: w - lr * (a / (1 - .9 ** i)) / (jnp.sqrt(b / (1 - .999 ** i)) + 1e-8), p, m, v), m, v, l


m = v = jax.tree.map(jnp.zeros_like, P); rng = np.random.default_rng(0)
for i in range(1, T + 1):
    b = rng.integers(0, len(Y), 96); P, m, v, l = step(P, m, v, i, X[b], Y[b], jax.random.fold_in(key, i))
f = np.array(fwd(P, tx)); acc = float((f.argmax(1) == ty).mean()); print("unseen", nt, "accuracy", round(acc, 4))
for a in range(8): print(L[a], round(float((f.argmax(1)[ty == a] == a).mean()), 3))
temps = np.linspace(.4, 2, 40); temp = float(temps[int(np.argmin([-np.log(np.array(jax.nn.softmax(jnp.array(f) / t))[np.arange(nt), ty] + 1e-9).mean() for t in temps]))])
n = sum(int(np.prod(w.shape)) for w in P.values()); print(n, "weights, temperature", round(temp, 2))
write(sys.argv[2], "Reads the drawn sample photos. Trained on 8,000 pictures from scenes.js.", "PHOTO", dict(labels=L, temp=round(temp, 3), params=n, trained=len(Y), tested=nt, acc=round(acc, 4), conv=[dict(w=pack(P[f"c{i}"]), b=pack(P[f"b{i}"])) for i in range(3)], o=pack(P["o"]), ob=pack(P["ob"])))
