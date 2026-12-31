#!/usr/bin/env python3
"""Generate the five pixel-art diorama rooms (360x230) for the study room.

Each room is an open box seen from a high three-quarter angle: two back walls
meeting in a corner, a diamond floor, and no pedestal. Furniture and the
window scene change with the theme; the spot coordinates are shared with
server/server.js.
"""
import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

W, H = 360, 230
HERE = Path(__file__).resolve().parent.parent
OUT = HERE / "art" / "rooms"
OUT.mkdir(parents=True, exist_ok=True)


def C(h, a=255):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


def F(u, v, z=0.0):
    """floor (u,v) -> screen point."""
    return (180 + 154 * (u - v), 102 + 50 * (u + v) - z)


class Wall:
    """s runs along the wall from the outer edge (0) to the back corner (1),
    t runs from the top of the wall (0) down to the floor (1)."""

    def __init__(self, a, b, d):
        self.a, self.b, self.d = a, b, d
        self.U = (b[0] - a[0], b[1] - a[1])
        self.V = (d[0] - a[0], d[1] - a[1])
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        det = self.U[0] * self.V[1] - self.U[1] * self.V[0]
        dx, dy = xx - a[0], yy - a[1]
        self.S = (dx * self.V[1] - dy * self.V[0]) / det
        self.T = (self.U[0] * dy - self.U[1] * dx) / det

    def p(self, s, t):
        return (self.a[0] + s * self.U[0] + t * self.V[0],
                self.a[1] + s * self.U[1] + t * self.V[1])

    def rect(self, s0, t0, s1, t1):
        return [self.p(s0, t0), self.p(s1, t0), self.p(s1, t1), self.p(s0, t1)]


THEMES = {
    "rain": dict(
        label="雨夜窗边", outside="#141a2b", outside2="#1c2538",
        wl="#586785", wr="#4d5b78", wl_dark="#4a5873", wr_dark="#414e68",
        wl_hi="#6d7d9b", wr_hi="#627190", line="#3d4861",
        trim="#eadbc4", trim_dark="#b29c86", base="#3b3348",
        floor="#8b6b56", floor_alt="#82634f", floor_line="#6a5040", floor_edge="#523c32",
        rug="#c36f68", rug2="#e3b07d", rug_line="#f4ddb9",
        blanket="#d38b7b", blanket_hi="#e8ad9d", pillow="#f6eadb",
        bed_side="#6f4f3e", bed_side2="#5e4335",
        wood="#9a6e4c", wood_dark="#5f4534", wood_hi="#bf9168",
        cardboard="#c99c69", cardboard_dark="#a57849", cardboard_light="#e0b985",
        lamp="#ffe4a0", lamp_dark="#d7a35f",
        leaf="#6f9a78", leaf2="#89b18a", leaf_dark="#4e7a5f", pot="#cf8668",
        sticky="#f2d58d", ink="#3b3032",
    ),
    "lamp": dict(
        label="暖黄台灯", outside="#1b1310", outside2="#2a1c15",
        wl="#805843", wr="#744e3d", wl_dark="#72503c", wr_dark="#664535",
        wl_hi="#997059", wr_hi="#8c6450", line="#553a2f",
        trim="#f2e1c6", trim_dark="#c0a582", base="#40302a",
        floor="#a87a57", floor_alt="#9b6f4f", floor_line="#7e5a40", floor_edge="#634533",
        rug="#b66b5b", rug2="#e7b47d", rug_line="#f5ddb2",
        blanket="#c67c63", blanket_hi="#dd9a82", pillow="#f6e6cf",
        bed_side="#6b4838", bed_side2="#5a3c30",
        wood="#b07c52", wood_dark="#6b4a35", wood_hi="#d3a377",
        cardboard="#c79a66", cardboard_dark="#a17445", cardboard_light="#e0b883",
        lamp="#ffe9a8", lamp_dark="#e0aa5e",
        leaf="#6e9469", leaf2="#8caf80", leaf_dark="#4f7352", pot="#c97e5f",
        sticky="#f3d68e", ink="#3e2e28",
    ),
    "stars": dict(
        label="星空小屋", outside="#0d1224", outside2="#161e38",
        wl="#3e4969", wr="#37425f", wl_dark="#35405c", wr_dark="#2e3850",
        wl_hi="#526085", wr_hi="#48557a", line="#2a334c",
        trim="#e8dcc8", trim_dark="#a89786", base="#2a2740",
        floor="#6e5c6b", floor_alt="#655563", floor_line="#524353", floor_edge="#40343f",
        rug="#7b6bb0", rug2="#c9b1d9", rug_line="#f1e3c0",
        blanket="#8b7bb5", blanket_hi="#a596ce", pillow="#f2e9dc",
        bed_side="#564257", bed_side2="#493748",
        wood="#8a6b5a", wood_dark="#574138", wood_hi="#b08d74",
        cardboard="#bf9468", cardboard_dark="#96704a", cardboard_light="#dab282",
        lamp="#ffe4a0", lamp_dark="#d6a25f",
        leaf="#6b8a86", leaf2="#88a7a0", leaf_dark="#4c6b6a", pot="#bf7d6a",
        sticky="#ecd496", ink="#2a2534",
    ),
    "morning": dict(
        label="晨光小角", outside="#c9d6c7", outside2="#d6e1d2",
        wl="#e9dfcb", wr="#e2d4bd", wl_dark="#dfd1b8", wr_dark="#d6c6ab",
        wl_hi="#f5ecdd", wr_hi="#efe4d2", line="#c3b095",
        trim="#c9a87c", trim_dark="#a9855d", base="#bfa37f",
        floor="#d3ac7f", floor_alt="#c8a074", floor_line="#b08a61", floor_edge="#94714c",
        rug="#a8b995", rug2="#e9d7ad", rug_line="#f8eed7",
        blanket="#d9a38c", blanket_hi="#ecc0ac", pillow="#fff6e8",
        bed_side="#b98f6a", bed_side2="#a57e5c",
        wood="#c39769", wood_dark="#8f6c4c", wood_hi="#e0bb90",
        cardboard="#cda476", cardboard_dark="#a9835a", cardboard_light="#e5c295",
        lamp="#fff1c2", lamp_dark="#dab77b",
        leaf="#7fa27d", leaf2="#9cbd98", leaf_dark="#5f8463", pot="#d49672",
        sticky="#f5dc98", ink="#4a3830",
    ),
    "shelf": dict(
        label="书架角落", outside="#171c19", outside2="#222a25",
        wl="#687b60", wr="#5d7058", wl_dark="#5c6e55", wr_dark="#52644d",
        wl_hi="#7d9072", wr_hi="#718568", line="#4a5a46",
        trim="#ecdfc8", trim_dark="#b6a48a", base="#40392f",
        floor="#9c7553", floor_alt="#906a4a", floor_line="#76573d", floor_edge="#5d4330",
        rug="#c28a5e", rug2="#e4c08e", rug_line="#f3e2c2",
        blanket="#c98a65", blanket_hi="#e0a684", pillow="#f3e7d2",
        bed_side="#71503b", bed_side2="#5f4231",
        wood="#a37850", wood_dark="#674a34", wood_hi="#c59a6c",
        cardboard="#c89d6c", cardboard_dark="#a07b4e", cardboard_light="#deb98a",
        lamp="#ffe4a0", lamp_dark="#d7a35f",
        leaf="#71916b", leaf2="#8eae86", leaf_dark="#536f55", pot="#c48669",
        sticky="#efd28d", ink="#332e28",
    ),
}


def line(d, pts, col, w=1):
    d.line([(round(x), round(y)) for x, y in pts], fill=col, width=w)


def poly(d, pts, fill=None, outline=None, w=1):
    d.polygon([(round(x), round(y)) for x, y in pts], fill=fill)
    if outline:
        d.line([(round(x), round(y)) for x, y in pts] + [(round(pts[0][0]), round(pts[0][1]))], fill=outline, width=w)


def glass_paint(img, wall, scene):
    """Paint the sky gradient / rain / stars inside the window opening
    directly in wall local coordinates."""
    arr = np.array(img.convert("RGBA"))
    S, T = wall.S, wall.T
    s0, s1, t0, t1 = 0.19, 0.61, 0.17, 0.55
    inner = (S >= s0) & (S <= s1) & (T >= t0) & (T <= t1)
    tn = np.clip((T - t0) / (t1 - t0), 0, 0.9999)
    if scene == "rain":
        bands = ["#273452", "#384568", "#4e567c", "#6f6386"]
        rain = (np.arange(H)[:, None] * 2 + np.arange(W)[None, :] * 3) % 19 == 0
        for i, c in enumerate(bands):
            m = inner & (tn >= i / len(bands)) & (tn < (i + 1) / len(bands))
            arr[m] = C(c)
        arr[inner & rain & (tn > 0.12)] = C("#9db1d8")
        # a few warm city lights blurred behind the rain
        for s, t, w_, h_ in ((0.26, 0.40, 0.035, 0.02), (0.35, 0.47, 0.025, 0.02),
                             (0.47, 0.43, 0.03, 0.02), (0.53, 0.33, 0.02, 0.02),
                             (0.40, 0.32, 0.015, 0.015)):
            m = (S >= s) & (S <= s + w_) & (T >= t) & (T <= t + h_)
            arr[m] = C("#f8c981")
    elif scene == "stars":
        bands = ["#0d1631", "#152143", "#1f2f5c", "#30426f"]
        for i, c in enumerate(bands):
            m = inner & (tn >= i / len(bands)) & (tn < (i + 1) / len(bands))
            arr[m] = C(c)
        rng = random.Random(7)
        for _ in range(46):
            s = rng.uniform(s0 + 0.01, s1 - 0.01)
            t = rng.uniform(t0 + 0.01, t1 - 0.01)
            m = (np.abs(S - s) < 1.1 / 154) & (np.abs(T - t) < 1.1 / 44) & inner
            arr[m] = C(rng.choice(["#fff6dc", "#ffe9a8", "#d7e6ff"]))
    elif scene == "morning":
        bands = ["#a9d8dc", "#c5e5dd", "#e3ecd4", "#f7e4c0", "#f3d3a5"]
        for i, c in enumerate(bands):
            m = inner & (tn >= i / len(bands)) & (tn < (i + 1) / len(bands))
            arr[m] = C(c)
    elif scene == "lamp":
        bands = ["#d78c5c", "#e6a264", "#f0bd7b", "#f6d59b", "#f4dcb3"]
        for i, c in enumerate(bands):
            m = inner & (tn >= i / len(bands)) & (tn < (i + 1) / len(bands))
            arr[m] = C(c)
        # venetian blind slats, half lowered
        for t in np.arange(t0 + 0.025, t0 + 0.22, 0.035):
            m = (S >= s0) & (S <= s1) & (np.abs(T - t) < 0.008)
            arr[m] = C("#c58150")
    else:  # garden
        bands = ["#a8cdbf", "#c0dbbf", "#d9e7bf", "#eef0c7"]
        for i, c in enumerate(bands):
            m = inner & (tn >= i / len(bands)) & (tn < (i + 1) / len(bands))
            arr[m] = C(c)
        rng = random.Random(11)
        for _ in range(40):
            s = rng.uniform(s0, s1)
            t = rng.uniform(t0 + 0.15, t1)
            m = (np.abs(S - s) < 0.04) & (np.abs(T - t) < 0.045) & inner & (T > t0 + 0.18)
            arr[m] = C(rng.choice(["#7ea37a", "#93b58b", "#6a916f", "#a9c79b"]))
    img.paste(Image.fromarray(arr, "RGBA").convert("RGB"))


def window(d, img, wall, t):
    s0, s1, t0, t1 = 0.18, 0.62, 0.15, 0.57
    fs, ft = 0.045, 0.05
    # frame
    poly(d, wall.rect(s0 - fs, t0 - ft, s1 + fs, t1 + ft), t["trim"], t["trim_dark"], 2)
    # glass
    glass_paint(img, wall, t.get("scene", "rain"))
    # scene extras
    if t.get("scene") == "stars":
        cx, cy = wall.p(s0 + 0.36 * (s1 - s0), t0 + 0.28 * (t1 - t0))
        d.ellipse((cx - 6, cy - 6, cx + 6, cy + 6), fill="#ffe9b0")
        d.ellipse((cx - 3, cy - 7, cx + 8, cy + 5), fill="#162243")
    elif t.get("scene") == "rain":
        # a dark skyline with tiny lit windows
        for x0, hgt in ((0.02, 0.20), (0.16, 0.30), (0.34, 0.24), (0.52, 0.34), (0.68, 0.26)):
            poly(d, wall.rect(s0 + x0 * (s1 - s0), t1 - hgt * (t1 - t0),
                              min(s1 - 0.003, s0 + (x0 + 0.16) * (s1 - s0)), t1), "#1e2740")
            for ds in (0.045, 0.10):
                for dt in (0.06, 0.13, 0.19):
                    if dt < hgt - 0.02:
                        px, py = wall.p(s0 + (x0 + ds) * (s1 - s0), t1 - dt * (t1 - t0))
                        d.rectangle((px, py, px + 1, py + 1), fill=t["sticky"])
    elif t.get("scene") == "morning":
        cx, cy = wall.p(s0 + 0.30 * (s1 - s0), t0 + 0.35 * (t1 - t0))
        d.ellipse((cx - 7, cy - 7, cx + 7, cy + 7), fill="#fff2c8")
        for ox, oy, r in ((16, 7, 7), (27, 6, 9), (38, 9, 6)):
            d.ellipse((cx + ox - r, cy + oy - 3, cx + ox + r, cy + oy + 3), fill="#fbf6ea")
        for x0, h0, col in ((0.0, 0.12, "#b7c7a4"), (0.3, 0.19, "#a3b995"), (0.55, 0.10, "#c0cda8")):
            poly(d, wall.rect(s0 + x0 * (s1 - s0), t1 - h0 * (t1 - t0),
                              min(s1, s0 + (x0 + 0.45) * (s1 - s0)), t1), col)
    elif t.get("scene") == "lamp":
        cx, cy = wall.p(s0 + 0.42 * (s1 - s0), t0 + 0.58 * (t1 - t0))
        d.ellipse((cx - 9, cy - 9, cx + 9, cy + 9), fill="#ffe9ae")
        for x0, h0 in ((0.0, 0.16), (0.22, 0.25), (0.48, 0.14), (0.70, 0.22)):
            poly(d, wall.rect(s0 + x0 * (s1 - s0), t1 - h0 * (t1 - t0),
                              min(s1, s0 + (x0 + 0.28) * (s1 - s0)), t1), "#7b4e3c")
    # glass inner shadow at the top
    poly(d, wall.rect(s0, t0, s1, t0 + 0.012), "#000000")
    # muntins
    sm, tm = (s0 + s1) / 2, (t0 + t1) / 2
    poly(d, wall.rect(sm - 0.014, t0, sm + 0.014, t1), t["trim"], t["trim_dark"], 1)
    poly(d, wall.rect(s0, tm - 0.022, s1, tm + 0.022), t["trim"], t["trim_dark"], 1)
    # sill
    poly(d, wall.rect(s0 - fs - 0.025, t1 + ft, s1 + fs + 0.025, t1 + ft + 0.055), t["trim"], t["trim_dark"], 2)
    # curtain rods + simple side curtains
    cur = t["blanket"]
    cur_d = t["bed_side"]
    for cs in (s0 - fs - 0.02, s1 + fs - 0.04):
        poly(d, wall.rect(cs, t0 - ft - 0.075, cs + 0.07, t1 + ft - 0.02), cur, cur_d, 1)
        poly(d, wall.rect(cs + 0.02, t0 - ft - 0.06, cs + 0.045, t1 + ft - 0.05), t.get("blanket_hi", cur), None)
    line(d, [wall.p(s0 - fs - 0.06, t0 - ft - 0.09), wall.p(s1 + fs + 0.06, t0 - ft - 0.09)], t["wood_dark"], 2)


def wall_base(d, wall, base_col, dark_col, t):
    # wainscot
    poly(d, wall.rect(0, 0.74, 1, 1), dark_col)
    line(d, [wall.p(0, 0.74), wall.p(1, 0.74)], t["line"], 2)
    poly(d, wall.rect(0, 0.955, 1, 1), t["base"])
    line(d, [wall.p(0, 0.955), wall.p(1, 0.955)], t["line"], 1)


def right_wall_decor(d, rw, t):
    # bookshelf plank
    poly(d, rw.rect(0.10, 0.36, 0.50, 0.405), t["wood"], t["wood_dark"], 2)
    books = ["#c96f62", "#e3b06d", "#789b86", "#8b7bb5", "#e9d2a8", "#b56d55"]
    rng = random.Random(3)
    s = 0.125
    for i, bc in enumerate(books):
        w = rng.uniform(0.032, 0.05)
        h = rng.uniform(0.10, 0.165)
        poly(d, rw.rect(s, 0.36 - h, s + w, 0.36), bc, t["line"], 1)
        line(d, [rw.p(s + 0.012, 0.36 - h + 0.03), rw.p(s + 0.012, 0.345)], t["wood_hi"], 1)
        s += w + 0.008
        if s > 0.47:
            break
    # framed picture
    poly(d, rw.rect(0.545, 0.12, 0.81, 0.36), t["wood_dark"], t["line"], 2)
    poly(d, rw.rect(0.565, 0.14, 0.79, 0.335), "#cfded6", None)
    px, py = rw.p(0.66, 0.19)
    d.ellipse((px - 3, py - 3, px + 3, py + 3), fill="#ffe7a6")
    poly(d, rw.rect(0.565, 0.265, 0.79, 0.335), "#8eae96", None)
    poly(d, rw.rect(0.70, 0.235, 0.79, 0.335), "#6f927d", None)
    # sticky notes on the left wall
    # wall clock near the corner
    cx, cy = rw.p(0.915, 0.30)
    d.ellipse((cx - 8, cy - 8, cx + 8, cy + 8), fill=t["ink"])
    d.ellipse((cx - 6, cy - 6, cx + 6, cy + 6), fill=t["trim"])
    line(d, [(cx, cy), (cx, cy - 4)], t["ink"], 1)
    line(d, [(cx, cy), (cx + 3, cy + 2)], t["ink"], 1)
    for dx, dy in ((0, -6), (0, 6), (-6, 0), (6, 0)):
        d.point((cx + dx, cy + dy), fill=t["ink"])


def sticky_notes(d, lw, t):
    for s, tt, w_, h_, col in ((0.70, 0.23, 0.07, 0.10, t["sticky"]), (0.76, 0.36, 0.06, 0.085, "#efb9a2")):
        poly(d, lw.rect(s, tt, s + w_, tt + h_), col, t["line"], 1)
        for k in (0.02, 0.045, 0.07):
            if tt + k < tt + h_ - 0.01:
                line(d, [lw.p(s + 0.012, tt + k), lw.p(s + w_ - 0.012, tt + k)], t["line"], 1)


def floor_draw(d, t, rng):
    # base diamond with alternating planks
    for k in range(8):
        u0, u1 = k / 8, (k + 1) / 8
        poly(d, [F(u0, 0), F(u1, 0), F(u1, 1), F(u0, 1)], t["floor"] if k % 2 == 0 else t["floor_alt"])
    for k in range(1, 8):
        line(d, [F(k / 8, 0), F(k / 8, 1)], t["floor_line"], 1)
    # a few knots / scratches
    for _ in range(26):
        u, v = rng.uniform(0.03, 0.97), rng.uniform(0.03, 0.97)
        x, y = F(u, v)
        d.point((x, y), fill=t["floor_line"])
    # rug
    ru0, rv0, ru1, rv1 = 0.30, 0.42, 0.72, 0.82
    poly(d, [F(ru0, rv0), F(ru1, rv0), F(ru1, rv1), F(ru0, rv1)], t["rug"], t["rug_line"], 2)
    iu, iv = 0.045, 0.05
    poly(d, [F(ru0 + iu, rv0 + iv), F(ru1 - iu, rv0 + iv), F(ru1 - iu, rv1 - iv), F(ru0 + iu, rv1 - iv)],
         t["rug2"], t["rug"], 1)
    cu, cv = (ru0 + ru1) / 2, (rv0 + rv1) / 2
    for du, dv in ((0, 0.12), (0.10, 0), (0, -0.12), (-0.10, 0)):
        poly(d, [F(cu + du, cv + dv), F(cu + 0.04, cv + dv + 0.02), F(cu, cv + dv + 0.04), F(cu - 0.04, cv + dv + 0.02)],
             t["rug"] if du == 0 and dv < 0 else t["rug_line"])
    # front edge trims
    line(d, [F(0, 1), F(1, 1)], t["floor_edge"], 3)
    line(d, [F(1, 0), F(1, 1)], t["floor_edge"], 3)
    line(d, [F(0, 0), F(0, 1)], t["line"], 1)
    line(d, [F(0, 0), F(1, 0)], t["line"], 1)


def prism(d, u0, v0, u1, v1, z0, z1, top, side_u, side_v, outline):
    a, b, c, dd = F(u0, v0), F(u1, v0), F(u1, v1), F(u0, v1)
    def up(p, z):
        return (p[0], p[1] - z)
    # side along u=u1 (facing right/front)
    poly(d, [up(b, z1), up(c, z1), up(c, z0), up(b, z0)], side_u, outline, 1)
    # side along v=v1 (facing left/front)
    poly(d, [up(c, z1), up(dd, z1), up(dd, z0), up(c, z0)], side_v, outline, 1)
    # top
    poly(d, [up(a, z1), up(b, z1), up(c, z1), up(dd, z1)], top, outline, 2)


def draw_bed(d, t):
    u0, v0, u1, v1 = 0.04, 0.10, 0.40, 0.36
    prism(d, u0, v0, u1, v1, 0, 10, t["pillow"], t["bed_side"], t["bed_side2"], t["ink"])
    # blanket covers the front (larger u) part of the mattress
    z = 11
    bu0, bv0, bu1, bv1 = 0.185, 0.105, 0.405, 0.365
    a, b, c, dd = F(bu0, bv0, z), F(bu1, bv0, z), F(bu1, bv1, z), F(bu0, bv1, z)
    poly(d, [a, b, c, dd], t["blanket"], t["ink"], 1)
    # fold highlight
    line(d, [F(bu0 + 0.02, bv0 + 0.015, z - 0.5), F(bu0 + 0.02, bv1 - 0.015, z - 0.5)], t["blanket_hi"], 2)
    # pillow
    pu0, pv0, pu1, pv1 = 0.065, 0.145, 0.155, 0.315
    poly(d, [F(pu0, pv0, 14), F(pu1, pv0, 14), F(pu1, pv1, 14), F(pu0, pv1, 14)], t["pillow"], t["ink"], 1)
    poly(d, [F(pu0 + 0.012, pv0 + 0.02, 15), F(pu1 - 0.02, pv0 + 0.02, 15), F(pu1 - 0.02, pv1 - 0.02, 15), F(pu0 + 0.012, pv1 - 0.02, 15)],
         t.get("bed_side", "#ccc"), None)
    line(d, [F(u0, v0), F(u1, v0)], t["ink"], 2)


def draw_desk(d, t):
    u0, v0, u1, v1 = 0.60, 0.06, 0.96, 0.34
    # four legs
    for u, v in ((u0 + 0.015, v0 + 0.02), (u1 - 0.015, v0 + 0.02), (u0 + 0.015, v1 - 0.02), (u1 - 0.015, v1 - 0.02)):
        x, y = F(u, v)
        d.rectangle((x - 2, y - 12, x + 1, y + 1), fill=t["wood_dark"])
    # slab
    prism(d, u0, v0, u1, v1, 11, 14, t["wood_hi"], t["wood"], t["wood_dark"], t["ink"])
    # notebook on the desk
    poly(d, [F(0.64, 0.15, 15), F(0.76, 0.15, 15), F(0.76, 0.27, 15), F(0.64, 0.27, 15)], t["pillow"], t["ink"], 1)
    line(d, [F(0.67, 0.19, 15), F(0.73, 0.19, 15)], t["line"], 1)
    line(d, [F(0.67, 0.225, 15), F(0.73, 0.225, 15)], t["line"], 1)
    # stacked books
    prism(d, 0.80, 0.10, 0.92, 0.21, 14, 16, "#b9675e", "#9e524c", "#8e4844", t["ink"])
    prism(d, 0.82, 0.11, 0.91, 0.20, 16, 18, "#7e9e91", "#688679", "#5c7a6d", t["ink"])
    # mug
    mx, my = F(0.84, 0.28, 14)
    d.rectangle((mx - 3, my - 6, mx + 2, my - 1), fill=t["pillow"], outline=t["ink"])
    d.arc((mx - 1, my - 5, mx + 5, my - 1), -90, 90, fill=t["ink"])
    # desk lamp
    lx, ly = F(0.68, 0.08, 14)
    d.rectangle((lx - 5, ly - 2, lx + 4, ly), fill=t["wood_dark"])
    line(d, [(lx, ly - 2), (lx - 2, ly - 14)], t["wood_dark"], 2)
    poly(d, [(lx - 12, ly - 18), (lx + 5, ly - 18), (lx + 9, ly - 11), (lx - 15, ly - 11)], t["lamp_dark"], t["ink"], 1)
    poly(d, [(lx - 11, ly - 16), (lx + 4, ly - 16), (lx + 7, ly - 12), (lx - 13, ly - 12)], t["lamp"], None)
    # warm glow around the lamp
    for r, col in ((26, "#ffd98a"), (17, "#ffe5a4"), (9, "#fff3c8")):
        pass


def lamp_glow(d, t):
    lx, ly = F(0.68, 0.08, 14)
    # cheap pixel dither halo: sparse points in concentric diamond rings
    for i in range(28):
        a = i * 13
        rx = 18 + (i % 4) * 5
        ry = 9 + (i % 3) * 3
        px = lx + 3 + int(rx * np.cos(a))
        py = ly - 14 + int(ry * np.sin(a))
        d.point((px, py), fill=t["lamp_dark"])


def draw_box(d, t):
    u0, v0, u1, v1 = 0.78, 0.70, 0.94, 0.86
    prism(d, u0, v0, u1, v1, 0, 10, t["cardboard_light"], t["cardboard"], t["cardboard_dark"], t["ink"])
    # open top
    poly(d, [F(u0 + 0.03, v0 + 0.03, 11), F(u1 - 0.03, v0 + 0.03, 11), F(u1 - 0.03, v1 - 0.03, 11), F(u0 + 0.03, v1 - 0.03, 11)],
         t["cardboard_dark"], t["ink"], 1)
    poly(d, [F(u0 + 0.055, v0 + 0.055, 11), F(u1 - 0.055, v0 + 0.055, 11), F(u1 - 0.055, v1 - 0.055, 11), F(u0 + 0.055, v1 - 0.055, 11)],
         t["ink"], None)
    # flaps
    poly(d, [F(u0 + 0.01, v0 + 0.01, 11), F(u0 + 0.01, v0 - 0.06, 16), F(u1 - 0.01, v0 - 0.06, 16), F(u1 - 0.01, v0 + 0.01, 11)],
         t["cardboard_light"], t["ink"], 1)
    poly(d, [F(u1 + 0.01, v0 + 0.01, 11), F(u1 + 0.01, v1 - 0.01, 11), F(u1 + 0.06, v1 - 0.01, 15), F(u1 + 0.06, v0 + 0.01, 15)],
         t["cardboard"], t["ink"], 1)
    line(d, [F(u0 + 0.25, v1 - 0.03, 11), F(u1 - 0.25, v1 - 0.03, 11)], t["cardboard_dark"], 1)


def draw_plant(d, t):
    px, py = 180, 112
    # pot
    poly(d, [(px - 9, py - 14), (px + 9, py - 14), (px + 6, py + 2), (px - 6, py + 2)], t["pot"], t["ink"], 1)
    d.rectangle((px - 10, py - 16, px + 10, py - 13), fill=t["leaf_dark"], outline=t["ink"])
    # stems and leaves
    rng = random.Random(5)
    for i, (dx, dy, ang) in enumerate(((0, -46, 0), (-13, -36, -25), (12, -40, 22), (-18, -24, -46), (17, -26, 38), (-6, -28, -10), (7, -22, 12))):
        x0, y0 = px + dx * 0.2, py - 16
        x1, y1 = px + dx, py - 16 + dy
        line(d, [(x0, y0), ((x0 + x1) / 2, (y0 + y1) / 2), (x1, y1)], t["leaf_dark"], 1)
        # a little leaf cluster at the tip
        col = (t["leaf"], t["leaf2"], t["leaf"])[i % 3]
        d.ellipse((x1 - 6, y1 - 4, x1 + 5, y1 + 4), fill=col, outline=t["leaf_dark"])
        d.point((x1 - 2, y1 - 2), fill=t["leaf2"])


def make_room(theme, scene):
    t = dict(THEMES[theme])
    t["scene"] = scene
    rng = random.Random(hash(theme) & 0xFFFF)
    img = Image.new("RGB", (W, H), t["outside"])
    d = ImageDraw.Draw(img)
    # speckled outside backdrop
    for _ in range(160):
        x, y = rng.randrange(W), rng.randrange(H)
        if rng.random() < 0.6:
            d.point((x, y), fill=t["outside2"])

    lw = Wall((26, 64), (180, 14), (26, 152))
    rw = Wall((334, 64), (180, 14), (334, 152))

    # walls
    poly(d, [(26, 64), (180, 14), (180, 102), (26, 152)], t["wl"])
    poly(d, [(334, 64), (180, 14), (180, 102), (334, 152)], t["wr"])
    # subtle wall plank / paper seams
    for s in (0.25, 0.5, 0.75):
        line(d, [lw.p(s, 0.0), lw.p(s, 1.0)], t["wl_dark"], 1)
        line(d, [rw.p(s, 0.0), rw.p(s, 1.0)], t["wr_dark"], 1)
    # corner shading
    poly(d, [lw.p(0.95, 0), lw.p(1, 0), lw.p(1, 1), lw.p(0.95, 1)], t["wl_hi"], None)
    poly(d, [rw.p(0.95, 0), rw.p(1, 0), rw.p(1, 1), rw.p(0.95, 1)], t["wr_hi"], None)
    wall_base(d, lw, t["wl"], t["wl_dark"], t)
    wall_base(d, rw, t["wr"], t["wr_dark"], t)

    # window on the left wall
    window(d, img, lw, t)
    # decor on the right wall
    right_wall_decor(d, rw, t)
    sticky_notes(d, lw, t)
    # room outlines
    line(d, [(26, 64), (180, 14), (334, 64)], t["ink"], 3)
    line(d, [(180, 14), (180, 102)], t["ink"], 2)
    line(d, [(26, 64), (26, 152)], t["ink"], 3)
    line(d, [(334, 64), (334, 152)], t["ink"], 3)
    line(d, [(26, 64), (180, 14)], t["ink"], 2)
    line(d, [(334, 64), (180, 14)], t["ink"], 2)

    # floor
    floor_draw(d, t, rng)
    # floor outline
    line(d, [(180, 102), (334, 152), (180, 202), (26, 152), (180, 102)], t["ink"], 3)

    # furniture, painted back-to-front
    draw_plant(d, t)
    draw_bed(d, t)
    draw_desk(d, t)
    lamp_glow(d, t)
    draw_box(d, t)
    # a couple of stray dust pixels inside the room
    for _ in range(18):
        x, y = rng.randrange(40, 320), rng.randrange(90, 200)
        d.point((x, y), fill=t["outside2"])
    # re-assert the front corner outline
    line(d, [(26, 152), (180, 202), (334, 152)], t["ink"], 3)

    # frame: none, room floats on the backdrop (no pedestal)
    out = OUT / f"{theme}.png"
    img.save(out)
    # 2x check copy
    (OUT / "build").mkdir(exist_ok=True)
    img.resize((W * 2, H * 2), Image.NEAREST).save(OUT / "build" / f"{theme}_2x.png")
    return img


def font(size, bold=False):
    name = "C:/Windows/Fonts/msyhbd.ttc" if bold else "C:/Windows/Fonts/msyh.ttc"
    try:
        return ImageFont.truetype(name, size)
    except OSError:
        return ImageFont.truetype("C:/Windows/Fonts/arial.ttf", size)


def main():
    scenes = {"rain": "rain", "lamp": "lamp", "stars": "stars", "morning": "morning", "shelf": "garden"}
    rooms = []
    for theme, scene in scenes.items():
        img = make_room(theme, scene)
        rooms.append((theme, img))
        print("saved", theme)
    # preview grid, 1x
    cols, rows = 3, 2
    pad = 22
    PW = cols * W + (cols + 1) * pad
    PH = rows * (H + 36) + (rows + 1) * pad + 40
    bg = Image.new("RGB", (PW, PH), "#fdf3e3")
    d = ImageDraw.Draw(bg)
    d.text((pad, 16), "五个小盒子 · 雨夜 / 台灯 / 星空 / 晨光 / 书架", font=font(20, True), fill="#574137")
    for i, (theme, img) in enumerate(rooms):
        cx = pad + (i % cols) * (W + pad)
        cy = 56 + (i // cols) * (H + 36 + pad)
        bg.paste(img, (cx, cy))
        d.rectangle((cx - 1, cy - 1, cx + W, cy + H), outline="#574137")
        d.text((cx + 4, cy + H + 6), f"{THEMES[theme]['label']}  ·  {theme}", font=font(16), fill="#7a6454")
    bg.save(OUT / "preview.png")
    print("saved preview.png")


if __name__ == "__main__":
    main()
