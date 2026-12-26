"""A head that turns like a real one, for the card "a person or a photo".

    python turn.py <LivePortrait folder> <weights folder> <picture 768x768> <out folder>   draws the pictures
    python turn.py --pack <out folder> <public/sentinel/data>                              makes head.webp and head.json

The person does not exist (synthetic-identity-faces, picture "base" of b_id0976).
LivePortrait (MIT, github.com/KwaiVGI/LivePortrait) draws the same face from every side.
What makes the turn look real is the timing: the eyes go first, people blink while
they turn, the head dips a little and speeds up and slows down softly, and at the
ends it never stands perfectly still. The blue points are found again in every
picture by LivePortrait's own landmark network, so they sit on the real spot.
"""
import json, os, sys

import cv2
import numpy as np

SIDE, ACROSS, LOOP, MOST, CUT = 352, 9, 6.4, 33.0, 10
ease = lambda u: (lambda v: v ** 3 * (10 - 15 * v + 6 * v * v))(min(1, max(0, u)))   # soft start, soft stop
TURNS = [(0.5, 1.05, 0, -1), (2.35, 1.45, -1, 1), (4.7, 1.05, 1, 0)]                   # when, how long, from, to
BLINKS = [0.62, 2.75, 4.95]


def side(t):
    at = 0.0
    for t0, long, a, b in TURNS:
        if t >= t0: at = a + (b - a) * ease((t - t0) / long)
    return at


def pose(t):
    head, eyes = side(t), side(t + 0.17)
    speed = (side(t + 0.05) - side(t - 0.05)) / 0.1
    w = 2 * np.pi * t / LOOP   # tiny drift that fits the loop
    shut = max([0] + [min((t - b) / 0.10, 1, (b + 0.30 - t) / 0.17) for b in BLINKS])
    return dict(yaw=MOST * head + 0.8 * np.sin(2 * w + 1), pitch=2.4 * abs(speed) + 0.7 * np.sin(3 * w) - 1.2 * abs(head), roll=-2.6 * head + 0.5 * np.sin(2 * w), shut=max(0, shut), ex=float(np.clip((eyes - head) * 42, -17, 17)))


def moments():
    """More pictures where more moves."""
    out, last, t = [0.0], pose(0), 0.0
    while t < LOOP - 0.02:
        t += 0.01; p = pose(t)
        if abs(p['yaw'] - last['yaw']) / 2.3 + abs(p['shut'] - last['shut']) / 0.34 + abs(p['ex'] - last['ex']) / 7 + (t - out[-1]) / 0.4 >= 1: out.append(round(t, 2)); last = p
    return out


def draw(code, weights, picture, out):
    import torch, yaml, onnxruntime
    sys.path.insert(0, code)
    from src.modules.appearance_feature_extractor import AppearanceFeatureExtractor
    from src.modules.motion_extractor import MotionExtractor
    from src.modules.spade_generator import SPADEDecoder
    from src.modules.stitching_retargeting_network import StitchingRetargetingNetwork
    from src.modules.warping_network import WarpingNetwork
    torch.set_grad_enabled(False); torch.set_num_threads(int(os.environ.get('THREADS', 4)))
    part, parts = int(os.environ.get('PART', 0)), int(os.environ.get('PARTS', 1))
    P = yaml.safe_load(open(f'{code}/src/config/models.yaml'))['model_params']
    load = lambda name: torch.load(f'{weights}/{name}.pth', map_location='cpu', weights_only=True)
    def net(kind, params, state): n = kind(**params); n.load_state_dict(state); return n.eval()
    F = net(AppearanceFeatureExtractor, P['appearance_feature_extractor_params'], load('appearance_feature_extractor'))
    M = net(MotionExtractor, P['motion_extractor_params'], load('motion_extractor'))
    W = net(WarpingNetwork, P['warping_module_params'], load('warping_module'))
    G = net(SPADEDecoder, P['spade_generator_params'], load('spade_generator'))
    lids = net(StitchingRetargetingNetwork, P['stitching_retargeting_module_params']['eye'], {k.replace('module.', ''): v for k, v in load('stitch')['retarget_eye'].items()})
    marks = onnxruntime.InferenceSession(f'{weights}/landmark.onnx', providers=['CPUExecutionProvider'])

    deg = lambda p: float((torch.softmax(p, 1) * torch.arange(66.)).sum() * 3 - 97.5)
    def turn(p, y, r):
        (a, b), (c, d), (e, f) = [(np.cos(v), np.sin(v)) for v in np.radians([p, y, r])]
        X, Y, Z = np.array([[1, 0, 0], [0, a, -b], [0, b, a]]), np.array([[c, 0, d], [0, 1, 0], [-d, 0, c]]), np.array([[e, -f, 0], [f, e, 0], [0, 0, 1]])
        return torch.from_numpy((Z @ Y @ X).T).float()
    im = cv2.resize(cv2.imread(picture), (256, 256), interpolation=cv2.INTER_AREA)
    x = torch.from_numpy(im[..., ::-1].copy()).permute(2, 0, 1)[None].float() / 255
    k = M(x); p0 = [deg(k[q]) for q in ('pitch', 'yaw', 'roll')]; kp, ex = k['kp'].view(1, 21, 3), k['exp'].view(1, 21, 3); deep = F(x)
    def points(p, e):
        q = (kp @ turn(*p) + e) * k['scale'][..., None]; q[:, :, :2] += k['t'][:, None, :2]; return q
    first = points(p0, ex); os.makedirs(out, exist_ok=True)
    for i, t in enumerate(moments()):
        if i % parts != part: continue
        s = pose(t); e = ex.clone(); a = s['ex']
        e[0, 11, 0] -= a * (.001 if a > 0 else .0007); e[0, 15, 0] -= a * (.0007 if a > 0 else .001)      # the eyes
        q = points([p0[0] + s['pitch'], p0[1] - s['yaw'], p0[2] + s['roll']], e)
        if s['shut'] > 0: q = q + lids(torch.cat([first.view(1, -1), torch.tensor([[.36, .36, .36 * (1 - s['shut'])]])], 1)).view(1, 21, 3)
        o = G(feature=W(deep, kp_source=first, kp_driving=q)['out'])[0].permute(1, 2, 0).clamp(0, 1).numpy()
        small = cv2.resize(o, (224, 224), interpolation=cv2.INTER_AREA).transpose(2, 0, 1)[None].astype(np.float32)
        found = marks.run(None, {marks.get_inputs()[0].name: small})[2].reshape(-1, 2)
        np.save(f'{out}/{i:03}.npy', found); cv2.imwrite(f'{out}/{i:03}.png', (o[..., ::-1] * 255).round().astype(np.uint8))


# eye corners, brows, nose, mouth, cheeks and chin, in the first picture (0 to 1)
WANT = [(.316, .447), (.428, .458), (.566, .454), (.674, .449), (.376, .43), (.616, .427), (.282, .407), (.428, .408), (.52, .408), (.715, .411), (.499, .515), (.499, .565), (.428, .576), (.569, .573), (.392, .689), (.599, .689), (.497, .666), (.497, .727), (.253, .576), (.736, .576), (.307, .738), (.685, .738), (.5, .853)]


def pack(folder, data):
    T = moments(); n = len(T); rows = -(-n // ACROSS); sheet = np.zeros((rows * SIDE, ACROSS * SIDE, 3), np.uint8)
    L = np.stack([np.load(f'{folder}/{i:03}.npy') for i in range(n)]); pick = []
    for w in WANT:
        d = np.hypot(*(L[0] - w).T); d[pick] = 9; pick.append(int(d.argmin()))
    L = (L * 512 - CUT) / (512 - 2 * CUT)   # the outermost pixels are not clean, so they go
    for i in range(n): sheet[i // ACROSS * SIDE:(i // ACROSS + 1) * SIDE, i % ACROSS * SIDE:(i % ACROSS + 1) * SIDE] = cv2.resize(cv2.imread(f'{folder}/{i:03}.png')[CUT:512 - CUT, CUT:512 - CUT], (SIDE, SIDE), interpolation=cv2.INTER_AREA)
    cv2.imwrite(f'{data}/head.webp', sheet, [cv2.IMWRITE_WEBP_QUALITY, 76])
    json.dump({'loop': LOOP, 'times': T, 'turn': [round(side(t), 3) for t in T], 'points': np.round(L[:, pick], 3).tolist()}, open(f'{data}/head.json', 'w'), separators=(',', ':'))
    print(n, 'pictures', sheet.shape, os.path.getsize(f'{data}/head.webp') // 1024, 'KB')


if __name__ == '__main__': pack(*sys.argv[2:]) if sys.argv[1] == '--pack' else draw(*sys.argv[1:])
