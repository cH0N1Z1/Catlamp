"""把豆包生成的房间大图裁成 360x230、缩到 56 色，输出到 art/rooms2/<theme>.png。

用法：python tools/prep_rooms2.py
依赖：Pillow。
源图约定：art/rooms2/build/<doubao-xxxx>/*.png（每间取第一张）。
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "art" / "rooms2"

THEMES = [
    ("rain", "doubao-rain3"),
    ("lamp", "doubao-lamp"),
    ("stars", "doubao-stars"),
    ("morning", "doubao-morning"),
    ("shelf", "doubao-shelf"),
]


def main():
    (SRC / "build").mkdir(parents=True, exist_ok=True)
    for name, folder in THEMES:
        files = sorted((SRC / "build" / folder).glob("*.png"))
        if not files:
            print(f"skip {name}: no source in {folder}")
            continue
        im = Image.open(files[0]).convert("RGB")
        w, h = im.size
        cw = int(h * 360 / 230)
        # 右边界停在 0.912*w，刚好裁掉右下角的生成水印
        right = min(w, int(w * 0.912))
        left = max(0, right - cw)
        right = min(w, left + cw)
        im = im.crop((left, 0, right, h))
        small = im.resize((360, 230), Image.LANCZOS)
        out = small.quantize(colors=56, method=Image.MEDIANCUT, dither=Image.NONE).convert("RGB")
        out.save(SRC / f"{name}.png")
        out.resize((720, 460), Image.NEAREST).save(SRC / "build" / f"{name}-2x.png")
        print(f"{name}: crop {left}..{right}")


if __name__ == "__main__":
    main()
