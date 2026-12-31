"""自绘简易斜视角小盒子房间（360x230）。

不依赖 AI 生图：只用 Pillow 画几何形、简单家具和治愈系配色。
输出：art/rooms/<theme>.png、art/rooms/preview-simple.png

用法：python tools/make_rooms_simple.py
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "art" / "rooms"

W, H = 360, 230
INK = (91, 70, 62)

# --- isometric frame -------------------------------------------------------
L_TOP = (24, 68)
C_TOP = (180, 16)
R_TOP = (336, 68)
L_BOT = (24, 156)
C_BOT = (180, 104)
R_BOT = (336, 156)
F_BOT = (180, 208)
WALL_H = 88


def floor(u, v, z=0.0):
    """u 沿左墙（左下→后角），v 沿右墙方向（左下→前角），u,v ∈ [0,1]."""
    return (24 + 156 * (u + v), 156 - 52 * u + 52 * v - z)


def wall_l(s, t):
    """左墙参数点：s 0..1 从左角到后角，t 0..88 从上到下."""
    return (24 + 156 * s, 68 - 52 * s + t)


def wall_r(s, t):
    """右墙参数点：s 0..1 从后角到右角，t 0..88 从上到下."""
    return (180 + 156 * s, 16 + 52 * s + t)


def poly(d, pts, fill=None, outline=INK, width=1):
    d.polygon(pts, fill=fill)
    if outline:
        d.line(pts + [pts[0]], fill=outline, width=width, joint="curve")


def prism(d, u0, u1, v0, v1, z0, z1, side, top, edge=INK, width=1):
    """一个放在地板上的小方块，画出朝前的两个侧面和顶面."""
    a = floor(u0, v1, z1)
    b = floor(u1, v1, z1)
    c = floor(u1, v0, z1)
    # 面 v=v1
    poly(d, [a, b, floor(u1, v1, z0), floor(u0, v1, z0)], fill=side, outline=edge, width=width)
    # 面 u=u1
    poly(d, [b, c, floor(u1, v0, z0), floor(u1, v1, z0)], fill=side, outline=edge, width=width)
    # 顶面
    top_pts = [floor(u0, v0, z1), floor(u1, v0, z1), floor(u1, v1, z1), floor(u0, v1, z1)]
    poly(d, top_pts, fill=top, outline=edge, width=width)


THEMES = {
    "rain": dict(
        name="薄荷听雨", bg="#DCEFE8", wall_l="#EFF8F2", wall_r="#DFEFE7", floor="#CBE2D6",
        base="#BBD7C9", wood="#EAD8C4", wood_d="#CDB49C", mattress="#FFF9F0", blanket="#A6D5C4",
        rug="#F4C9C6", rug2="#FBE5DF", curtain="#FBF3E8", sky="#BFE0E7", sky2="#E1F1F2",
        hill="#B7D8C8", accent="#F4B8B0", scenery="rain", glow=None, sparkle="#FFFFFF",
    ),
    "lamp": dict(
        name="奶油夜灯", bg="#F9E8CC", wall_l="#FFF5E1", wall_r="#FBEAD4", floor="#F1D8B8",
        base="#DFC4A2", wood="#E8D2B3", wood_d="#C9AA88", mattress="#FFFAF1", blanket="#F6C7A5",
        rug="#FFE0A6", rug2="#FFF1D2", curtain="#FFF9EE", sky="#A8C0E6", sky2="#D7E2F5",
        hill="#B9C9DD", accent="#F5B7A0", scenery="night", glow="#FFE6A0", sparkle="#FFF4D6",
    ),
    "stars": dict(
        name="雾蓝星夜", bg="#DDE7F5", wall_l="#EFF4FC", wall_r="#E0EAf7", floor="#CBD9EE",
        base="#B9C8E2", wood="#E6D9C8", wood_d="#C9B7A2", mattress="#FFFAF3", blanket="#B7C7ED",
        rug="#E5DBF7", rug2="#F4EEFC", curtain="#F9F4EC", sky="#9EB6E7", sky2="#C9D8F4",
        hill="#93A7D4", accent="#F4C7D7", scenery="moon", glow=None, sparkle="#FFF6D9",
    ),
    "morning": dict(
        name="蜜桃清晨", bg="#FBE6DD", wall_l="#FFF2EC", wall_r="#FBE1D9", floor="#F0D5C9",
        base="#DFC3B7", wood="#EFDCC7", wood_d="#D3B9A1", mattress="#FFFBF4", blanket="#F5BFB0",
        rug="#FCE2C4", rug2="#FFF2E0", curtain="#FFFAF3", sky="#FFE8C2", sky2="#FFF5E3",
        hill="#F7D6C0", accent="#F6B7A8", scenery="sun", glow="#FFEFC4", sparkle="#FFFFFF",
    ),
    "shelf": dict(
        name="燕麦小屋", bg="#F0E8D6", wall_l="#F9F3E6", wall_r="#EDE1CE", floor="#E3D3BB",
        base="#D1C1A9", wood="#E5D1B6", wood_d="#C9B192", mattress="#FFFBF3", blanket="#D9B99B",
        rug="#F2DEBE", rug2="#FAF0DD", curtain="#FDF8EE", sky="#F1E4C9", sky2="#FBF3E3",
        hill="#CFD3B2", accent="#E0B7A0", scenery="hill", glow="#FFF0CC", sparkle="#FFF9EA",
    ),
}


def draw_window(img, d, cfg):
    s0, s1, t0, t1 = 0.16, 0.56, 16, 64
    pts = [wall_l(s0, t0), wall_l(s1, t0), wall_l(s1, t1), wall_l(s0, t1)]
    poly(d, pts, fill="#FFF9F0", outline=INK, width=2)

    i0, i1, it0, it1 = s0 + 0.035, s1 - 0.035, t0 + 5, t1 - 5
    glass = [wall_l(i0, it0), wall_l(i1, it0), wall_l(i1, it1), wall_l(i0, it1)]
    d.polygon(glass, fill=cfg["sky"])
    # 窗景：低处的山丘/海面
    lower = [wall_l(i0, it1 - 13), wall_l(i1, it1 - 10), wall_l(i1, it1), wall_l(i0, it1)]
    d.polygon(lower, fill=cfg["hill"])
    # 太阳/月亮
    if cfg["scenery"] == "sun":
        cx, cy = wall_l(0.31, it0 + 12)
        d.ellipse((cx - 6, cy - 6, cx + 6, cy + 6), fill="#FFF2B8", outline="#F2C97A")
    elif cfg["scenery"] in ("night", "moon"):
        cx, cy = wall_l(0.34, it0 + 11)
        d.ellipse((cx - 6, cy - 6, cx + 6, cy + 6), fill="#FFF2C4", outline="#F0D694")
        if cfg["scenery"] == "moon":
            d.ellipse((cx - 1, cy - 8, cx + 10, cy + 3), fill=cfg["sky"])
    # 小星星
    if cfg["scenery"] in ("night", "moon"):
        for s, t in ((0.24, it0 + 22), (0.42, it0 + 8), (0.48, it0 + 20), (0.28, it0 + 34)):
            x, y = wall_l(s, t)
            d.point((x, y), fill="#FFF7DC")
            d.point((x + 1, y), fill="#FFF7DC")
            d.point((x, y + 1), fill="#FFF7DC")
    # 云
    if cfg["scenery"] in ("rain", "sun", "hill"):
        cx, cy = wall_l(0.41, it0 + 16)
        for dx, dy, r in ((-6, 2, 4), (0, 0, 5), (7, 2, 4)):
            d.ellipse((cx + dx - r, cy + dy - r, cx + dx + r, cy + dy + r), fill=cfg["sky2"])
    # 雨丝
    if cfg["scenery"] == "rain":
        for i in range(5):
            x, y = wall_l(0.22 + i * 0.06, it0 + 18 + (i % 3) * 5)
            d.line((x, y, x - 1, y + 6 + (i % 2) * 2), fill="#F3FBFC", width=1)
    # 窗框十字
    mid_s, mid_t = (i0 + i1) / 2, (it0 + it1) / 2
    d.line([wall_l(mid_s, it0), wall_l(mid_s, it1)], fill="#FFF9F0", width=2)
    d.line([wall_l(i0, mid_t), wall_l(i1, mid_t)], fill="#FFF9F0", width=2)
    d.line([wall_l(mid_s, it0), wall_l(mid_s, it1)], fill=INK + (0,) if False else "#E2CFC0", width=1)
    # 窗帘
    for a, b in ((s0 - 0.075, s0 + 0.02), (s1 - 0.02, s1 + 0.075)):
        cpts = [wall_l(a, t0 - 4), wall_l(b, t0 - 4), wall_l(b, t1 + 8), wall_l(a, t1 + 8)]
        poly(d, cpts, fill=cfg["curtain"], outline=INK, width=1)
        for k in (0.35, 0.65):
            ss = a + (b - a) * k
            d.line([wall_l(ss, t0 - 1), wall_l(ss, t1 + 5)], fill="#E9DCCB", width=1)
    # 窗帘杆
    d.line([wall_l(s0 - 0.09, t0 - 6), wall_l(s1 + 0.09, t0 - 6)], fill=INK, width=2)


def draw_wall_art(d, cfg):
    s0, s1, t0, t1 = 0.43, 0.68, 24, 50
    frame = [wall_r(s0, t0), wall_r(s1, t0), wall_r(s1, t1), wall_r(s0, t1)]
    poly(d, frame, fill="#FFF9F0", outline=INK, width=2)
    inner = [wall_r(s0 + 0.025, t0 + 3), wall_r(s1 - 0.025, t0 + 3), wall_r(s1 - 0.025, t1 - 3), wall_r(s0 + 0.025, t1 - 3)]
    poly(d, inner, fill=cfg["sky2"], outline=None)
    # 墙上小图案：一颗小爱心（用两个圆和三角拼出）
    cx, cy = wall_r((s0 + s1) / 2, (t0 + t1) / 2)
    col = cfg["accent"]
    d.ellipse((cx - 6, cy - 5, cx - 1, cy), fill=col)
    d.ellipse((cx + 1, cy - 5, cx + 6, cy), fill=col)
    d.polygon([(cx - 6, cy - 1), (cx + 6, cy - 1), (cx, cy + 6)], fill=col)
    # 串灯
    line_col = "#DCC8B4"
    bulb_cols = ("#FFE08A", "#F7C6C8", "#BDE3D1", "#FFF8EC")
    for i in range(7):
        s = 0.08 + i * 0.115
        x, y = wall_l(s, 9)
        col = bulb_cols[i % len(bulb_cols)]
        d.ellipse((x - 2, y - 2, x + 2, y + 2), fill=col, outline=INK)
        x2, y2 = wall_r(s, 9)
        d.ellipse((x2 - 2, y2 - 2, x2 + 2, y2 + 2), fill=col, outline=INK)
    d.line([wall_l(0.08, 9), wall_l(0.77, 9)], fill=line_col, width=1)
    d.line([wall_r(0.08, 9), wall_r(0.77, 9)], fill=line_col, width=1)


def draw_room(cfg):
    img = Image.new("RGB", (W, H), cfg["bg"])
    d = ImageDraw.Draw(img)

    # 背景小点点
    for x in range(16, W, 36):
        for y in range(18, H, 36):
            if (x + y) % 72 == 0:
                d.point((x, y), fill=cfg["sparkle"])
                d.point((x + 1, y), fill=cfg["sparkle"])

    # 房间三面
    poly(d, [L_TOP, C_TOP, C_BOT, L_BOT], fill=cfg["wall_l"], outline=INK, width=2)
    poly(d, [C_TOP, R_TOP, R_BOT, C_BOT], fill=cfg["wall_r"], outline=INK, width=2)
    poly(d, [L_BOT, C_BOT, R_BOT, F_BOT], fill=cfg["floor"], outline=INK, width=2)

    # 踢脚线
    poly(d, [ (L_BOT[0], L_BOT[1] - 7), (C_BOT[0], C_BOT[1] - 7), C_BOT, L_BOT ], fill=cfg["base"], outline=None)
    poly(d, [ (C_BOT[0], C_BOT[1] - 7), (R_BOT[0], R_BOT[1] - 7), R_BOT, C_BOT ], fill=cfg["base"], outline=None)
    d.line([(L_BOT[0], L_BOT[1] - 7), (C_BOT[0], C_BOT[1] - 7), (R_BOT[0], R_BOT[1] - 7)], fill=INK, width=1)

    # 木地板细纹
    for k in (0.18, 0.36, 0.54, 0.72):
        a = (L_BOT[0] + (C_BOT[0] - L_BOT[0]) * k, L_BOT[1] + (C_BOT[1] - L_BOT[1]) * k)
        b = (a[0] + 156, a[1] + 52)
        d.line([a, b], fill=cfg["base"], width=1)

    # 窗、画、灯串
    draw_window(img, d, cfg)
    draw_wall_art(d, cfg)

    # 地毯
    rx, ry = 64, 25
    cx, cy = 194, 162
    d.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=cfg["rug"], outline=INK)
    d.ellipse((cx - rx + 10, cy - ry + 6, cx + rx - 10, cy + ry - 6), fill=cfg["rug2"], outline=None)
    d.ellipse((cx - rx + 20, cy - ry + 11, cx + rx - 20, cy + ry - 11), outline=cfg["rug"], width=1)

    # 书桌投影
    d.ellipse((224, 132, 300, 150), fill=cfg["base"])

    # 床（靠左墙）
    d.ellipse((40, 132, 158, 168), fill=cfg["base"])
    prism(d, 0.07, 0.45, 0.05, 0.33, 0, 8, cfg["wood_d"], cfg["wood"])
    # 床头板
    prism(d, 0.052, 0.082, 0.045, 0.335, 8, 20, cfg["wood_d"], cfg["wood"])
    prism(d, 0.085, 0.435, 0.065, 0.315, 8, 11, cfg["mattress"], cfg["mattress"])
    # 被子
    def bed_top(u, v, z=12):
        return (floor(u, v, z)[0], floor(u, v, z)[1])
    d.polygon([bed_top(0.24, 0.07), bed_top(0.432, 0.07), bed_top(0.432, 0.312), bed_top(0.24, 0.312)], fill=cfg["blanket"])
    d.line([bed_top(0.24, 0.07), bed_top(0.432, 0.07), bed_top(0.432, 0.312), bed_top(0.24, 0.312), bed_top(0.24, 0.07)], fill=INK, width=1)
    d.line([bed_top(0.31, 0.07), bed_top(0.31, 0.312)], fill=cfg["mattress"], width=1)
    # 枕头
    d.polygon([bed_top(0.095, 0.10), bed_top(0.20, 0.10), bed_top(0.20, 0.29), bed_top(0.095, 0.29)], fill=cfg["pillow"] if "pillow" in cfg else "#FFFDF7")
    d.line([bed_top(0.095, 0.10), bed_top(0.20, 0.10), bed_top(0.20, 0.29), bed_top(0.095, 0.29), bed_top(0.095, 0.10)], fill=INK, width=1)

    # 书桌（靠右墙，桌腿+桌面）
    for u, v in ((0.74, 0.50), (0.98, 0.50), (0.98, 0.72), (0.74, 0.72)):
        x, y = floor(u, v, 0)
        xt, yt = floor(u, v, 14)
        d.line([(xt, yt), (x, y)], fill=INK, width=2)
    top = [floor(0.72, 0.48, 14), floor(1.0, 0.48, 14), floor(1.0, 0.74, 14), floor(0.72, 0.74, 14)]
    top_edge = [(p[0], p[1] + 3) for p in top]
    poly(d, [top[3], top[2], top_edge[2], top_edge[3]], fill=cfg["wood_d"], outline=INK, width=1)
    poly(d, top, fill=cfg["wood"], outline=INK, width=1)

    # 台灯光晕与台灯、书本
    lx, ly = floor(0.88, 0.60, 14)
    if cfg["glow"]:
        ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        od = ImageDraw.Draw(ov)
        for r, a in ((46, 16), (30, 22), (18, 28)):
            od.ellipse((lx - r, ly - r - 6, lx + r, ly + r - 6), fill=tuple(int(c) for c in bytes.fromhex(cfg["glow"][1:])) + (a,))
        img = Image.alpha_composite(img.convert("RGBA"), ov).convert("RGB")
        d = ImageDraw.Draw(img)
        # 重新画一遍前景桌面与床上的东西会丢失，这里光晕只叠在已有画面上
    # 台灯杆/罩
    d.line((lx, ly, lx, ly - 10), fill=INK, width=1)
    d.polygon([(lx - 5, ly - 10), (lx + 5, ly - 10), (lx + 9, ly - 21), (lx - 9, ly - 21)], fill="#FFE7A8", outline=INK)
    d.line((lx - 8, ly - 16, lx + 8, ly - 16), fill="#F3D08C", width=1)
    # 桌上的书
    d.polygon([floor(0.76, 0.52, 15), floor(0.85, 0.52, 15), floor(0.85, 0.60, 15), floor(0.76, 0.60, 15)], fill=cfg["accent"], outline=INK)
    d.line([floor(0.76, 0.56, 15), floor(0.85, 0.56, 15)], fill="#FFF8EE", width=1)

    # 小圆凳 / 椅子
    sx, sy = floor(0.64, 0.56, 0)
    d.ellipse((sx - 14, sy - 4, sx + 14, sy + 6), fill=cfg["base"])
    d.rectangle((sx - 10, sy - 12, sx + 10, sy - 2), fill=cfg["wood_d"], outline=INK)
    d.ellipse((sx - 12, sy - 18, sx + 12, sy - 8), fill=cfg["accent"], outline=INK)

    # 右前角盆栽
    px, py = 300, 160
    d.ellipse((px - 14, py - 2, px + 14, py + 5), fill=cfg["base"])
    d.polygon([(px - 6, py - 13), (px + 6, py - 13), (px + 4, py), (px - 4, py)], fill="#E8B49A", outline=INK)
    d.line((px - 7, py - 13, px + 7, py - 13), fill=INK, width=1)
    for dx, dy, r, col in ((-8, -23, 6, "#A9D2B8"), (2, -29, 7, "#8FC5A4"), (9, -21, 6, "#B7D9C0"), (0, -19, 6, "#9BC9A9")):
        d.line((px, py - 13, px + dx, py + dy), fill="#6E9B80", width=1)
        d.ellipse((px + dx - r, py + dy - r, px + dx + r, py + dy + r), fill=col, outline="#5F8A72")

    return img


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    rooms = []
    for key, cfg in THEMES.items():
        img = draw_room(cfg)
        img.save(OUT / f"{key}.png")
        img.resize((720, 460), Image.NEAREST).save(OUT / f"{key}-2x.png")
        rooms.append((key, cfg["name"], img))
        print("wrote", key)

    pad = 18
    cols = 2
    rows = (len(rooms) + 1) // 2
    cw, ch = 360, 230
    sheet = Image.new("RGB", (pad + cols * (cw + pad), 78 + rows * (ch + 44) + pad), (249, 240, 227))
    sd = ImageDraw.Draw(sheet)
    font_path = r"C:\Windows\Fonts\msyh.ttc"
    try:
        title_font = ImageFont.truetype(font_path, 22)
        label_font = ImageFont.truetype(font_path, 15)
    except OSError:
        title_font = label_font = ImageFont.load_default()
    sd.text((pad, 16), "五个小盒子 · 自绘治愈配色（360×230）", font=title_font, fill=(94, 72, 58))
    for i, (key, name, img) in enumerate(rooms):
        x = pad + (i % cols) * (cw + pad)
        y = 66 + (i // cols) * (ch + 44)
        sheet.paste(img, (x, y))
        sd.rectangle((x - 1, y - 1, x + cw, y + ch), outline=(120, 95, 75))
        sd.text((x + 4, y + ch + 7), f"{name} · {key}", font=label_font, fill=(94, 72, 58))
    sheet.save(OUT / "preview-simple.png")


if __name__ == "__main__":
    main()
