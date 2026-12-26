"""Turns screenshots 0.png, 1.png, ... into a homepage card's pictures.

python3 tools/previews/save.py <demo> <folder>     (needs Pillow)
The last one is also the still picture. Set data-frames in index.html to match.
"""
import sys
from pathlib import Path
from PIL import Image

demo, folder = sys.argv[1], Path(sys.argv[2])
img = Path(__file__).parents[2] / "public" / "img"
shots = sorted(folder.glob("[0-9]*.png"), key=lambda f: int(f.stem))


def save(picture, width, to):
    small = picture.resize((width, round(width * picture.height / picture.width)), Image.LANCZOS)
    small.save(to, quality=86, method=6)


for i, f in enumerate(shots):
    picture = Image.open(f).convert("RGB")
    save(picture, 1060, img / "play" / f"{demo}-{i}.webp")
    save(picture, 640, img / "play" / f"{demo}-{i}-s.webp")
save(picture, 1200, img / f"{demo}-shot.webp")
print(len(shots), "pictures saved")
