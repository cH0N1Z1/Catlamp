"""Draw the layered cardboard-box prop (open / back / front / closed).

All four PNGs are 34x32 logical pixels, transparent background, and share the
same origin so the client can stack them: box_back -> animal -> box_front.
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "art" / "box"
OUT.mkdir(parents=True, exist_ok=True)

W, H = 34, 32
OUTLINE = (43, 30, 23, 255)
CARD = (191, 139, 88, 255)
CARD_L = (214, 168, 112, 255)
CARD_D = (152, 104, 63, 255)
CARD_DD = (120, 82, 49, 255)
INSIDE = (66, 45, 31, 255)
INSIDE_L = (96, 68, 46, 255)
TAPE = (231, 196, 142, 255)


def new():
    return Image.new("RGBA", (W, H), (0, 0, 0, 0))


def poly(im, pts, fill, outline=OUTLINE):
    d = ImageDraw.Draw(im)
    d.polygon(pts, fill=fill, outline=outline)


def line(im, pts, fill=OUTLINE, width=1):
    ImageDraw.Draw(im).line(pts, fill=fill, width=width)


def back():
    """Back flaps + dark interior of the open box."""
    im = new()
    # two back flaps standing up
    poly(im, [(4, 7), (13, 7), (10, 1), (0, 2)], CARD_L)
    poly(im, [(14, 7), (24, 7), (29, 2), (18, 1)], CARD)
    line(im, [(9, 2), (8, 5)], CARD_DD)
    line(im, [(20, 2), (21, 5)], CARD_DD)
    # top opening (interior)
    poly(im, [(8, 14), (29, 14), (24, 7), (4, 7)], INSIDE)
    # inner back wall highlight
    poly(im, [(5, 8), (24, 8), (27, 12), (9, 12)], INSIDE_L, INSIDE_L)
    line(im, [(5, 8), (24, 8)], (122, 86, 58, 255))
    return im


def front():
    """Front face + the front flap hanging over it."""
    im = new()
    poly(im, [(8, 14), (29, 14), (29, 29), (8, 29)], CARD)
    # left highlight and right shade
    poly(im, [(9, 15), (11, 15), (11, 28), (9, 28)], CARD_L, CARD_L)
    poly(im, [(25, 15), (28, 15), (28, 28), (25, 28)], CARD_D, CARD_D)
    # front rim line
    line(im, [(8, 14), (29, 14)], CARD_D)
    poly(im, [(8, 14), (29, 14), (27, 20), (10, 20)], CARD_L)
    line(im, [(11, 16), (26, 16)], TAPE)
    # tiny heart stamp
    d = ImageDraw.Draw(im)
    hx, hy = 18, 25
    for dx, dy in [(0, 0), (2, 0), (1, 1), (3, 1), (0, 2), (1, 2), (2, 2), (3, 2), (1, 3), (2, 3)]:
        d.point((hx + dx, hy + dy), fill=CARD_DD)
    return im


def open_box():
    im = back()
    im.alpha_composite(front())
    # redraw the opening's front edge so it stays crisp where the front face meets
    line(im, [(8, 14), (29, 14)], CARD_D)
    return im


def closed():
    im = new()
    # top lid
    poly(im, [(8, 14), (29, 14), (24, 7), (4, 7)], CARD_L)
    # tape stripe across the lid
    poly(im, [(15, 14), (19, 14), (15, 7), (11, 7)], TAPE, TAPE)
    line(im, [(15, 14), (11, 7)], CARD_D)
    line(im, [(19, 14), (15, 7)], CARD_D)
    # front face
    poly(im, [(8, 14), (29, 14), (29, 29), (8, 29)], CARD)
    poly(im, [(9, 15), (11, 15), (11, 28), (9, 28)], CARD_L, CARD_L)
    poly(im, [(25, 15), (28, 15), (28, 28), (25, 28)], CARD_D, CARD_D)
    # tape down the front
    poly(im, [(17, 15), (20, 15), (20, 28), (17, 28)], TAPE, TAPE)
    line(im, [(17, 15), (17, 28)], CARD_D)
    line(im, [(20, 15), (20, 28)], CARD_D)
    line(im, [(8, 14), (29, 14)], OUTLINE)
    # tiny closed-box mark
    d = ImageDraw.Draw(im)
    for dx, dy in [(12, 22), (23, 22), (12, 23), (23, 23)]:
        d.point((dx, dy), fill=CARD_DD)
    return im


def main():
    parts = {"box_back": back(), "box_front": front(), "box_open": open_box(), "box_closed": closed()}
    for name, im in parts.items():
        im.save(OUT / f"{name}.png")

    # preview: each state on a warm room-ish swatch, plus assembly check
    S = 6
    names = ["box_open", "box_closed", "box_back", "box_front"]
    prev = Image.new("RGBA", (W * S * (len(names) + 1) + 20, H * S + 20), (233, 216, 190, 255))
    for i, name in enumerate(names):
        z = parts[name].resize((W * S, H * S), Image.NEAREST)
        prev.alpha_composite(z, (10 + i * W * S, 10))
    # assembled: open box with a mock bunny-like blob inside, then lip overlay
    x0 = 10 + len(names) * W * S
    base = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    base.alpha_composite(parts["box_back"])
    blob = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(blob).ellipse((10, 1, 26, 20), fill=(245, 242, 238, 255), outline=(60, 45, 38, 255))
    base.alpha_composite(blob, (1, 0))
    base.alpha_composite(parts["box_front"])
    prev.alpha_composite(base.resize((W * S, H * S), Image.NEAREST), (x0, 10))
    prev.save(OUT / "preview.png")
    print("wrote", [p.name for p in OUT.glob("*.png")])


if __name__ == "__main__":
    main()
