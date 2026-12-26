"""The two people of the film, with movements recorded from real people.

    python build.py <folder with the .glb files> <public/sentinel/data>

Looks  : Microsoft Rocketbox (MIT), male-adult-02 and security-male-01.
Walks  : CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu, funded by NSF EIA-0196217).
Standing with raised arms, and with a phone: 100STYLE, Ian Mason (CC BY 4.0).
Get them with fetch.sh. Nothing is drawn by hand: every angle of every joint is measured.

walkers.bin: 4 bytes with the length of the JSON head, the head, then the numbers.
A clip holds for each of 22 bones a turn (4 x int16) and a move (3 x int16, in 1/8000 m).
"""
import io, json, struct, sys

import cv2
import numpy as np
from glb import GLB

SRC, OUT = sys.argv[1:3]
SIDE = ['Clavicle', 'UpperArm', 'Forearm', 'Hand', 'Thigh', 'Calf', 'Foot', 'Toe0']
BONES = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'] + [f'{s} {b}' for s in 'LR' for b in SIDE]
UP = {'Pelvis': None, 'Spine': 'Pelvis', 'Spine1': 'Spine', 'Spine2': 'Spine1', 'Neck': 'Spine2', 'Head': 'Neck'}
for s in 'LR': UP |= {f'{s} Clavicle': 'Spine2', f'{s} UpperArm': f'{s} Clavicle', f'{s} Forearm': f'{s} UpperArm', f'{s} Hand': f'{s} Forearm', f'{s} Thigh': 'Pelvis', f'{s} Calf': f'{s} Thigh', f'{s} Foot': f'{s} Calf', f'{s} Toe0': f'{s} Foot'}
CMU = dict(zip(BONES, ['root', 'lowerback', 'upperback', 'thorax', 'lowerneck', 'head'] + [s + b for s in 'lr' for b in ['clavicle', 'humerus', 'radius', 'radius', 'femur', 'tibia', 'foot', 'toes']]))
STYLE = dict(zip(BONES, ['Hips', 'Chest', 'Chest2', 'Chest4', 'Neck', 'Head'] + [s + b for s in ('Left', 'Right') for b in ['Collar', 'Shoulder', 'Elbow', 'Wrist', 'Hip', 'Knee', 'Ankle', 'Toe']]))
NEXT = {'UpperArm': 'Forearm', 'Forearm': 'Hand', 'Thigh': 'Calf', 'Calf': 'Foot'}


# ---------- turns, as quaternions x y z w ----------
def mul(a, b):
    ax, ay, az, aw = np.moveaxis(np.asarray(a), -1, 0); bx, by, bz, bw = np.moveaxis(np.asarray(b), -1, 0)
    return np.stack([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz], -1)
def spin(q, v): t = 2 * np.cross(q[..., :3], v); return v + q[..., 3:] * t + np.cross(q[..., :3], t)
def arc(a, b): a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); q = np.append(np.cross(a, b), 1 + a @ b); return q / np.linalg.norm(q)
def about(axis, a): return np.concatenate([np.multiply.outer(np.sin(np.asarray(a) / 2), axis), np.cos(np.asarray(a) / 2)[..., None]], -1)
def unit(q): return q / np.linalg.norm(q, axis=-1, keepdims=True)
def matrix(q): return np.stack([spin(np.asarray(q, float), e) for e in np.eye(3)], -1)


# ---------- a body ----------
class Body:
    def __init__(s, name):
        G = GLB(f'{SRC}/{name}.glb'); j = G.j; nodes = j['nodes']; skin = j['skins'][0]; up = {c: i for i, n in enumerate(nodes) for c in n.get('children', [])}
        bare = lambda i: nodes[i]['name'].replace('Bip01 ', ''); joints = skin['joints']; inverse = G.acc(skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float)
        bind = {i: np.linalg.inv(m) for i, m in zip(joints, inverse)}
        # Rest the fingers: in the file they are stretched out like in a fitting room.
        now = {}
        def placed(i):
            if i in now: return now[i]
            u = up.get(i)
            if u not in bind: now[i] = bind[i]; return bind[i]
            m = np.linalg.inv(bind[u]) @ bind[i]; n = bare(i)
            if 'Finger' in n:
                a = {'0': 0.12, '1': 0.30, '2': 0.36, '3': 0.42, '4': 0.48}[n.split('Finger')[1][0]]; r = np.eye(4); r[:3, :3] = matrix(about(np.array([0, 0, 1.]), a)); m = m @ r
            now[i] = placed(u) @ m; return now[i]
        move = np.stack([placed(i) @ m for i, m in zip(joints, inverse)])
        keep = []
        for i in joints:
            while bare(i) not in BONES: i = up[i] if up.get(i) in bind else next(k for k in joints if bare(k) == 'Pelvis')
            keep.append(BONES.index(bare(i)))
        s.J = np.zeros((22, 3))
        for i in joints:
            if bare(i) in BONES: s.J[BONES.index(bare(i))] = bind[i][:3, 3]
        s.parts, P, N, T, B, W, H, I = [], [], [], [], [], [], [], []; at = 0
        atlas = np.zeros((768, 1024, 4), np.uint8); spots = [(0, 0, 512), (512, 0, 512), (0, 512, 256)]
        for k, p in enumerate(j['meshes'][0]['primitives']):
            a = p['attributes']; v, n, uv, jt, w = [G.acc(a[x]).astype(float) for x in ('POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0')]; jt = jt.astype(int); w /= w.sum(1, keepdims=True)
            M = (move[jt] * w[..., None, None]).sum(1); v = np.einsum('nij,nj->ni', M[:, :3, :3], v) + M[:, :3, 3]; n = np.einsum('nij,nj->ni', M[:, :3, :3], n); n /= np.linalg.norm(n, axis=1, keepdims=True)
            full = np.zeros((len(v), 22)); np.add.at(full, (np.arange(len(v))[:, None], np.array(keep)[jt]), w); top = np.argsort(-full, 1)[:, :4]; tw = np.take_along_axis(full, top, 1); tw /= tw.sum(1, keepdims=True)
            tex = j['textures'][j['materials'][p['material']]['pbrMetallicRoughness']['baseColorTexture']['index']]['source']; pic = cv2.imdecode(np.frombuffer(G.img(tex), np.uint8), cv2.IMREAD_UNCHANGED)
            if pic.shape[2] == 3: pic = np.dstack([pic, np.full(pic.shape[:2], 255, np.uint8)])
            X, Y, S = spots[k]; small = cv2.resize(pic, (S, S), interpolation=cv2.INTER_AREA); atlas[Y:Y + S, X:X + S] = small; uv = uv - np.floor(uv.min(0) + 1e-6) if uv.min() < -0.01 or uv.max() > 1.01 else uv; uv = np.clip(uv, 0, 1)
            # How warm each point looks to a night camera: skin glows, hair and cloth do not.
            c = small[np.clip((uv[:, 1] * S).astype(int), 0, S - 1), np.clip((uv[:, 0] * S).astype(int), 0, S - 1)].astype(float); hand = np.isin(top[:, 0], [BONES.index('L Hand'), BONES.index('R Hand')]); foot = np.isin(top[:, 0], [BONES.index(f'{q} {b}') for q in 'LR' for b in ('Foot', 'Toe0')])
            skinny = (c[:, 2] > c[:, 0] * 1.12) & (c[:, 2] > 88); heat = np.where(foot, 0.42, np.where(hand, 0.93, 0.58)) if k == 0 else np.where(skinny & ((n[:, 2] > 0.05) | (v[:, 1] < v[:, 1].max() - 0.20)), 0.98, 0.60) if k == 1 else np.full(len(v), 0.55 if v[:, 1].mean() > 1.3 else 0.36)
            uv = (uv * (S - 2) + 1 + [X, Y]) / [1024, 768]; idx = G.acc(p['indices'])[:, 0].astype(int); I.append(idx + at); at += len(v)
            for L, q in zip((P, N, T, B, W, H), (v, n, uv, top, tw, heat)): L.append(q)
        s.P, s.N, s.T, s.B, s.W, s.H, s.I = [np.concatenate(q) for q in (P, N, T, B, W, H, I)]
        s.leg = np.linalg.norm(s.J[BONES.index('L Calf')] - s.J[BONES.index('L Thigh')]) + np.linalg.norm(s.J[BONES.index('L Foot')] - s.J[BONES.index('L Calf')]); s.tall = s.P[:, 1].max() - s.P[:, 1].min(); s.atlas = atlas; print(name, len(s.P), 'points', len(s.I) // 3, 'triangles', round(s.tall, 2), 'm tall, faces z', round(s.J[BONES.index('L Toe0'), 2] - s.J[BONES.index('L Foot'), 2], 2), 'uv', uv.min(0).round(2), uv.max(0).round(2))
        s.sole = [s.P[(s.B[:, 0] == BONES.index(f'{q} Foot')) | (s.B[:, 0] == BONES.index(f'{q} Toe0'))] for q in 'LR']


# ---------- a movement ----------
class Take:
    def __init__(s, name, names):
        G = GLB(f'{SRC}/{name}.glb'); N = G.j['nodes']; a = G.j['animations'][0]; R = {}; id_ = {n['name']: i for i, n in enumerate(N)}; up = {c: i for i, n in enumerate(N) for c in n.get('children', [])}
        for c in a['channels']:
            v = G.acc(a['samplers'][c['sampler']]['output']).astype(float)
            if c['target']['path'] == 'rotation': R[c['target']['node']] = v
            else: s.path = v
        s.n = len(s.path); whole = {}
        def world(i):
            if i not in whole: r = R.get(i, np.tile([0, 0, 0, 1.], (s.n, 1))); whole[i] = mul(world(up[i]), r) if i in up else r
            return whole[i]
        s.turn = np.stack([unit(world(id_[names[b]])) for b in BONES], 1); off = lambda b: np.array(N[id_[names[b]]].get('translation', [0, 0, 0]), float)
        s.dir = {b: off(b[:2] + NEXT[b[2:]]) for b in BONES if b[2:] in NEXT}; s.leg = np.linalg.norm(s.dir['L Thigh']) + np.linalg.norm(s.dir['L Calf'])


def smooth(v, n): k = np.hanning(n + 2)[1:-1]; k /= k.sum(); p = np.pad(v, ((n // 2, n // 2), (0, 0)), 'edge'); return np.stack([np.convolve(p[:, i], k, 'valid') for i in range(v.shape[1])], 1)


def play(body, take, a, b, face=None):
    """The movement from picture a to b, on this body, walking straight ahead (+z)."""
    Q = np.empty((take.n, 22, 4))
    for i, n in enumerate(BONES):
        fix = [0, 0, 0, 1.]
        if n in take.dir: fix = arc(body.J[BONES.index(n[:2] + NEXT[n[2:]])] - body.J[i], take.dir[n])
        elif n[2:] == 'Hand': fix = arc(body.J[i] - body.J[BONES.index(n[:2] + 'Forearm')], take.dir[n[:2] + 'Forearm'])
        Q[:, i] = mul(take.turn[:, i], fix)
    k = body.leg / take.leg; road = smooth(take.path[:, [0, 2]], min(61, take.n // 2 * 2 - 1)); step = road[b - 1] - road[a]; way = np.arctan2(*step) if face is None else face
    back = about(np.array([0, 1., 0]), np.full(take.n, -way)); Q = mul(back[:, None], Q); path = take.path.copy(); path[:, [0, 2]] -= road if face is None else road[a:b].mean(0); path = spin(back, path) * k
    gone = np.r_[0, np.cumsum(np.hypot(*np.diff(road, axis=0).T))] * k
    Q, path, gone = Q[a:b], path[a:b], gone[a:b] - gone[a]
    P = np.empty((b - a, 22, 3))
    for i, n in enumerate(BONES): P[:, i] = path if UP[n] is None else P[:, BONES.index(UP[n])] + spin(Q[:, BONES.index(UP[n])], body.J[i] - body.J[BONES.index(UP[n])])
    # The lower foot stands on the ground.
    low = np.min([np.min([(spin(Q[:, i], c - body.J[i]) + P[:, i])[:, 1] for c in S[np.argsort(S[:, 1])[::9]][:60]], 0) for S, q in zip(body.sole, 'LR') for i in [BONES.index(f'{q} Foot')]], 0)
    return Q, P, low, gone


def loop(Q, P, gone, least, most, mix):
    """Cut where the body is in the same pose again, and melt the ends together."""
    best = min(((np.abs((Q[i] * Q[j]).sum(-1)).clip(0, 1) * -1).sum() + 22 + 3 * np.linalg.norm(P[i, 0] - P[j, 0]) + 6 * np.abs(np.abs((Q[i + 3] * Q[j + 3]).sum(-1)) - 1).sum(), i, j) for i in range(mix, len(Q) - least - 3, 2) for j in range(i + least, min(len(Q) - 3, i + most), 1)); _, i, j = best
    q, p = Q[i:j].copy(), P[i:j].copy()
    for m in range(mix):
        w = (m + 1) / (mix + 1); w = w * w * (3 - 2 * w); a, b = q[j - i - mix + m], Q[i - mix + m]; b = b * np.sign((a * b).sum(-1, keepdims=True)); q[j - i - mix + m] = unit(a * (1 - w) + b * w); p[j - i - mix + m] = p[j - i - mix + m] * (1 - w) + P[i - mix + m] * w
    print('   loop', i, j, 'difference', round(best[0], 3)); return q, p, gone[j] - gone[i]


def glance(body, Q, P, to, start, long):
    """Looks over the shoulder while walking: head most, then neck and chest."""
    n = len(Q); t = (np.arange(n) - start) / long; e = np.clip(np.minimum(t, 1 - t) * 3.2, 0, 1); e = e * e * (3 - 2 * e)
    for b, share in (('Spine1', .12), ('Spine2', .14), ('Neck', .24), ('Head', .5)):
        i = BONES.index(b); turn = about(np.array([0, 1., 0]), e * to * share)
        for k in [i] + [k for k in range(22) if under(k, i)]: P[:, k] = P[:, i] + spin(turn, P[:, k] - P[:, i]); Q[:, k] = mul(turn, Q[:, k])
def under(k, i):
    while UP[BONES[k]]:
        k = BONES.index(UP[BONES[k]])
        if k == i: return True
    return False


# ---------- pack ----------
data = bytearray(); head = {'bones': 22, 'people': {}}


def put(a):
    while len(data) % 4: data.append(0)
    at = len(data); data.extend(a.tobytes()); return at


def add(body, who, name, Q, P, fps, gone=0, ground=None):
    P = P.copy(); P[..., 1] -= ground if np.isscalar(ground) else ground[:, None]
    for f in range(1, len(Q)): Q[f] *= np.where((Q[f] * Q[f - 1]).sum(-1, keepdims=True) < 0, -1, 1)
    T = P - spin(Q, np.broadcast_to(body.J, P.shape)); w = np.concatenate([Q * 32767, T * 8000], -1); assert np.abs(w).max() < 32768
    who['clips'][name] = {'at': put(w.round().astype('<i2')), 'n': len(Q), 'fps': fps, 'far': round(float(gone), 3)}


def walk(body, who, name, clip, a, b, least, most, mix, fps, look=()):
    Q, P, low, gone = play(body, Take(clip, CMU), a, b); s = 60 // fps
    print('  ', name, 'speed', round((gone[-1] - gone[0]) / (b - a) * 60, 2), 'm/s, lowest foot', low.min().round(3), low.max().round(3))
    P[..., 1] -= (np.percentile(low, 3) if name == 'run' else smooth(low[:, None], 9)[:, 0])[..., None] if name != 'run' else np.percentile(low, 3)
    Q, P, far = loop(Q, P, gone, least, most, mix)
    first = P[:, BONES.index('L Foot'), 2].argmax(); Q, P = np.roll(Q, -first, 0), np.roll(P, -first, 0)   # every walk starts with the left foot in front, so they mix
    if look: Q, P, far = np.tile(Q, (look[0], 1, 1)), np.tile(P, (look[0], 1, 1)), far * look[0]; [glance(body, Q, P, *l) for l in look[1:]]
    add(body, who, name, Q[::s].copy(), P[::s], fps, far, 0.0); who['clips'][name]['steps'] = look[0] if look else 1


def stand(body, who, name, clip, a, b, fps, look=()):
    t = Take(clip, STYLE); f = spin(t.turn[a:b, 0], np.array([0, 0, 1.])).mean(0); Q, P, low, _ = play(body, t, a, b, np.arctan2(f[0], f[2])); print('  ', name, 'lowest foot', low.min().round(3), low.max().round(3)); P[..., 1] -= smooth(low[:, None], 31)[:, :1]
    Q, P, _ = loop(Q, P, np.zeros(len(Q)), (b - a) * 3 // 4, b - a, 40); s = 60 // fps; [glance(body, Q, P, *l) for l in look]; add(body, who, name, Q[::s].copy(), P[::s], fps, 0, 0.0)


for key, model in (('stranger', 'male-adult-02'), ('guard', 'security-male-01')):
    B = Body(model); who = head['people'][key] = {'tall': round(B.tall, 3), 'points': len(B.P), 'corners': len(B.I), 'clips': {}}; low = B.P.min(0); size = np.ptp(B.P, 0)
    who |= {'low': low.round(4).tolist(), 'size': size.round(4).tolist(), 'joints': B.J.round(4).tolist()}
    who['place'] = put(np.hstack([((B.P - low) / size * 65535).round().astype('<u2'), (B.H * 65535).round().astype('<u2')[:, None]])); who['normal'] = put(np.hstack([(B.N * 127).round().astype('i1'), np.zeros((len(B.P), 1), 'i1')]))
    who['uv'] = put((B.T * 65535).round().astype('<u2')); who['bone'] = put(B.B.astype('u1')); w = (B.W * 255).round().astype(int); w[:, 0] += 255 - w.sum(1); who['weight'] = put(w.astype('u1')); who['index'] = put(B.I.astype('<u2'))
    cv2.imwrite(f'{OUT}/{key}.webp', B.atlas, [cv2.IMWRITE_WEBP_QUALITY, 82])
    if key == 'stranger':
        walk(B, who, 'walk', '07_01', 0, 158, 50, 80, 12, 30, (6, (1.15, 60, 105), (-0.95, 235, 95)))
        walk(B, who, 'run', '16_35', 0, 81, 36, 60, 8, 60)
        stand(B, who, 'still', 'Neutral_ID', 100, 700, 15, ((1.0, 90, 130), (-1.15, 300, 150))); stand(B, who, 'up', 'ArmsAboveHead_ID', 200, 500, 15)
    else:
        walk(B, who, 'walk', '08_01', 0, 139, 50, 80, 12, 30); stand(B, who, 'still', 'OnPhoneRight_ID', 200, 560, 15)
h = json.dumps(head, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4)
open(f'{OUT}/walkers.bin', 'wb').write(struct.pack('<I', len(h)) + h + bytes(data)); print(len(data) // 1024, 'KB')
