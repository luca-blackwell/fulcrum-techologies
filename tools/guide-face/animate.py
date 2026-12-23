"""Turns a still picture of the guide into the frames she blinks and talks with.

    python animate.py still.png [--closed eyes-closed.png] [--open mouth-open.png]

One picture is enough: her eyelids and jaw are moved in the still itself. With
the two extra pictures, the closed eyes and the inside of her mouth are real.
The extra pictures don't have to line up exactly, they are aligned here.

Writes public/guide/emma.webp, one row of square frames (FRAMES below), which
guide.css shows on top of each other. Frames after the first are transparent
except where they differ from it.

Needs face_landmarker.task (Apache 2.0) next to this file:
https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
"""
import argparse
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks.python import BaseOptions, vision

HERE = Path(__file__).parent
WORK = 1536          # everything is moved at this size, then made smaller
SIZE = 384           # the largest tile is 112 px, on screens up to 3x
MOUTHS = 5           # frames from almost closed to wide open
FRAMES = ['still', 'eyes half', 'eyes closed', 'lips closed'] + [f'mouth {i + 1}' for i in range(MOUTHS)]

# Points of the face mesh, from her right (left in the picture) to her left.
LIP_TOP = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308]
LIP_LOW = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308]
EYES = [
    dict(top=[33, 246, 161, 160, 159, 158, 157, 173, 133], low=[33, 7, 163, 144, 145, 153, 154, 155, 133], brow=[46, 53, 52, 65, 55]),
    dict(top=[362, 398, 384, 385, 386, 387, 388, 466, 263], low=[362, 382, 381, 380, 374, 373, 390, 249, 263], brow=[285, 295, 282, 283, 276]),
]
NOSE, CHIN, BROW_TOP, CHEEK_R, CHEEK_L = 2, 152, 10, 234, 454
STEADY = [33, 133, 362, 263, 168, 6, 1, 2, 98, 327, 234, 454, 127, 356]   # don't move when she blinks or talks

smooth = lambda t: (t := np.clip(t, 0, 1)) * t * (3 - 2 * t)


def read(path):
    img = cv2.imread(str(path), cv2.IMREAD_COLOR)
    if img is None:
        raise SystemExit(f'Cannot read {path}')
    return img


def find_face(img):
    options = vision.FaceLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(HERE / 'face_landmarker.task')), min_face_detection_confidence=0.2)
    with vision.FaceLandmarker.create_from_options(options) as finder:
        found = finder.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(img, cv2.COLOR_BGR2RGB)))
    if not found.face_landmarks:
        raise SystemExit('No face found in the picture')
    h, w = img.shape[:2]
    return np.array([(p.x * w, p.y * h) for p in found.face_landmarks[0]], np.float32)


def frame_her(img, pts, zoom):
    """Head and shoulders in a square, her face a little above the middle."""
    tall = pts[CHIN][1] - pts[BROW_TOP][1]
    side = min(tall * zoom, *img.shape[:2])
    x = np.clip((pts[CHEEK_R][0] + pts[CHEEK_L][0]) / 2 - side / 2, 0, img.shape[1] - side)
    y = np.clip((pts[CHIN][1] + pts[BROW_TOP][1]) / 2 - side * 0.47, 0, img.shape[0] - side)
    k = WORK / side
    m = np.float32([[k, 0, -x * k], [0, k, -y * k]])
    return cv2.warpAffine(img, m, (WORK, WORK), flags=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE), pts * k - np.float32([x, y]) * k


def line_up(img, pts):
    """Puts another picture of her exactly over the still."""
    theirs = find_face(img)
    m, _ = cv2.estimateAffinePartial2D(theirs[STEADY], pts[STEADY], method=cv2.LMEDS)
    moved = cv2.warpAffine(img, m, (WORK, WORK), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    return moved, cv2.transform(theirs[None], m)[0]


def across(points, xs):
    """The height of a line of points at every x."""
    points = points[np.argsort(points[:, 0])]
    line = np.interp(xs, points[:, 0], points[:, 1]).astype(np.float32)
    return cv2.GaussianBlur(line[None], (0, 0), np.ptp(points[:, 0]) * 0.04)[0]   # no corners at the points


def move_rows(img, before, after):
    """In every column, moves the heights `before` to `after` and stretches what
    is between them. Both are lists of rows, from top to bottom."""
    xs = np.arange(WORK, dtype=np.float32)
    rows = np.arange(WORK, dtype=np.float32)
    src = np.repeat(rows[:, None], WORK, 1)
    for a0, a1, b0, b1 in zip(after, after[1:], before, before[1:]):
        inside = (rows[:, None] >= a0) & (rows[:, None] < a1)
        t = (rows[:, None] - a0) / np.maximum(a1 - a0, 1e-3)
        src = np.where(inside, b0 + t * (b1 - b0), src)
    return cv2.remap(img, np.repeat(xs[None], WORK, 0), src.astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def close_eyes(img, pts, amount):
    xs = np.arange(WORK, dtype=np.float32)
    for e in EYES:
        top, low = across(pts[e['top']], xs), across(pts[e['low']], xs)
        x0, x1 = pts[e['top']][:, 0].min(), pts[e['top']][:, 0].max()
        inside = (xs > x0) & (xs < x1)
        brow = np.minimum(across(pts[e['brow']], xs) + (x1 - x0) * 0.06, top - 2)
        lid = top + np.where(inside, np.maximum(low - top - 2, 0) * amount, 0)
        low = np.maximum(low, lid + 1)
        img = move_rows(img, [brow, top, low], [brow, lid, low])
    return img


def soft_mask(shape_points, grow, blur):
    mask = np.zeros((WORK, WORK), np.uint8)
    cv2.fillConvexPoly(mask, cv2.convexHull(shape_points.astype(np.int32)), 255)
    mask = cv2.dilate(mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (grow, grow)))
    return cv2.GaussianBlur(mask, (0, 0), blur)


def lay_over(img, other, mask):
    a = mask[..., None].astype(np.float32) / 255
    return np.uint8(np.clip(img * (1 - a) + other * a + 0.5, 0, 255))


def real_closed_eyes(img, pts, closed):
    other, _ = line_up(closed, pts)
    for e in EYES:
        wide = np.ptp(pts[e['top']][:, 0])
        around = np.concatenate([pts[e['top']], pts[e['low']]])
        mask = soft_mask(around, int(wide * 0.5) | 1, wide * 0.08)
        ring = (mask > 5) & (mask < 90)
        other_lit = np.clip(other + (img[ring].mean(0) - other[ring].mean(0)), 0, 255)   # same light as the still
        img = lay_over(img, other_lit, mask)
    return img


def inside_mouth(pts, top, low, wide, opened, smiling):
    """What is behind her lips, stretched into the gap between `top` and `low`."""
    xs = np.arange(WORK, dtype=np.float32)
    rows = np.arange(WORK, dtype=np.float32)[:, None]
    t = np.clip((rows - top) / np.maximum(low - top, 1), 0, 1)
    if opened is not None:
        other, theirs = line_up(opened, pts)
        a, b = across(theirs[LIP_TOP], xs), across(theirs[LIP_LOW], xs)
        return cv2.remap(other, np.repeat(xs[None], WORK, 0), (a + t * (b - a)).astype(np.float32), cv2.INTER_CUBIC)
    dark, tongue, tooth = np.float32([30, 22, 50]), np.float32([88, 78, 150]), np.float32([222, 230, 236])
    out = dark + (tongue - dark) * (smooth((t - 0.35) / 0.65) * 0.8)[..., None]
    down = rows - top                                        # her top teeth keep their size
    edge = np.abs(xs - pts[LIP_TOP][:, 0].mean()) / (wide * 0.40)
    teeth = 0 * down if smiling else (1 - smooth((down - wide * 0.085) / (wide * 0.018))) * (1 - smooth((edge - 0.6) / 0.4))
    shade = 0.72 + 0.28 * smooth(down / (wide * 0.06))       # the lip throws a shadow on them
    return np.uint8(np.clip(out + (tooth * shade[..., None] - out) * teeth[..., None], 0, 255))


def open_mouth(img, pts, amount, opened):
    xs = np.arange(WORK, dtype=np.float32)
    left, right = pts[78], pts[308]
    wide, mid = right[0] - left[0], (left[0] + right[0]) / 2
    face = pts[CHEEK_L][0] - pts[CHEEK_R][0]
    drop = amount * wide * 0.24 * np.cos(np.clip((xs - mid) / (face * 0.46), -1, 1) * np.pi / 2) ** 2
    aside = np.clip(np.abs(xs - mid) / (wide / 2), 0, 1)
    line_top, line_low = across(pts[LIP_TOP], xs), across(pts[LIP_LOW], xs)
    # If her smile already shows teeth, they stay up and the mouth opens below them.
    smiling = (line_low - line_top)[int(mid)] > wide * 0.05
    line = line_low if smiling else (line_top + line_low) / 2
    # Cut a little above the lower lip then, or a pink edge stays on her teeth.
    cut = np.maximum(line - wide * 0.055, line_top) if smiling else line
    # The jaw takes the lower lip down. At the corners the lips stay together.
    top_to, low_to = cut + drop * aside ** 2.4 - drop * 0.06 * (1 - aside ** 2), line + drop
    nose = np.full(WORK, pts[NOSE][1] + wide * 0.04, np.float32)
    chin = np.full(WORK, pts[CHIN][1], np.float32)
    neck = chin + wide * 0.75
    nose = np.minimum(nose, np.minimum(cut, top_to) - 1)
    upper = move_rows(img, [nose, cut, cut + 1], [nose, top_to, top_to + 1])
    lower = move_rows(img, [line, chin, neck], [low_to, chin + drop * 0.62, neck])
    rows = np.arange(WORK, dtype=np.float32)[:, None]
    soft = wide * 0.012
    out = lay_over(upper, lower, np.uint8(255 * (rows >= (top_to + low_to) / 2)))
    gap = np.minimum(smooth((rows - top_to) / soft), smooth((low_to - rows) / soft)) * (low_to - top_to > 1)
    return lay_over(out, inside_mouth(pts, top_to, low_to, wide, opened, smiling), np.uint8(gap * 255))


def close_lips(img, pts):
    """In the still her lips may be a little apart. The jaw brings them together."""
    xs = np.arange(WORK, dtype=np.float32)
    rows = xs[:, None]
    top, low = across(pts[LIP_TOP], xs), across(pts[LIP_LOW], xs)
    wide = pts[308][0] - pts[78][0]
    up = np.maximum(low - top, 0) * ((xs > pts[78][0]) & (xs < pts[308][0]))
    chin = np.full(WORK, pts[CHIN][1], np.float32)
    neck = chin + wide * 0.75
    lower = move_rows(img, [low, chin, neck], [low - up, chin - up.max() * 0.5, neck])
    return lay_over(img, lower, np.uint8(255 * smooth((rows - top) / 3 + 0.5)))


def only_change(still, frame):
    """The frame with everything that is the same as the still left out."""
    differs = np.uint8(cv2.absdiff(still, frame).max(2) > 3) * 255
    differs = cv2.morphologyEx(differs, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    alpha = cv2.GaussianBlur(cv2.dilate(differs, np.ones((25, 25), np.uint8)), (0, 0), 5)
    return small(np.dstack([frame, alpha]))


def small(img):
    return cv2.resize(img, (SIZE, SIZE), interpolation=cv2.INTER_AREA)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('still')
    ap.add_argument('--closed', help='the same picture with her eyes closed')
    ap.add_argument('--open', help='the same picture with her mouth a little open')
    ap.add_argument('--zoom', type=float, default=1.9, help='height of the picture in face heights')
    ap.add_argument('--out', default=HERE.parents[1] / 'public/guide/emma.webp')
    a = ap.parse_args()

    img = read(a.still)
    img, pts = frame_her(img, find_face(img), a.zoom)
    closed = read(a.closed) if a.closed else None
    opened = read(a.open) if a.open else None

    frames = [np.dstack([small(img), np.full((SIZE, SIZE), 255, np.uint8)])]
    frames.append(only_change(img, close_eyes(img, pts, 0.55)))
    frames.append(only_change(img, real_closed_eyes(img, pts, closed) if a.closed else close_eyes(img, pts, 1)))
    frames.append(only_change(img, close_lips(img, pts)))
    for i in range(MOUTHS):
        frames.append(only_change(img, open_mouth(img, pts, (i + 1) / MOUTHS, opened)))
    assert len(frames) == len(FRAMES)

    ok, data = cv2.imencode('.webp', np.hstack(frames), [cv2.IMWRITE_WEBP_QUALITY, 86])
    Path(a.out).write_bytes(data)
    print(f'{a.out}: {len(frames)} frames of {SIZE} px, {len(data) / 1024:.0f} KB')


if __name__ == '__main__':
    main()
