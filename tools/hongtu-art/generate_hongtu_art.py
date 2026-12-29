#!/usr/bin/env python3
"""Original 2.5D 16-bit pixel art generator for 宏图远征.

Run from the repository root:
  <bundled python> tools/hongtu-art/generate_hongtu_art.py

The output is original programmatic art built from the prompt palette:
teal-green / chartreuse ground, magenta-pink rims, dark teal outlines,
three-tone highlights, left-top 45-degree light and dithered cast shadows.
No external image is read or copied. The 五阵营兵种表 names only choose which
faction palette and stack tier gets drawn.
"""
from __future__ import annotations

import math
import random
from pathlib import Path

from PIL import Image, ImageColor, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "game" / "public" / "assets" / "hongtu"

OUTLINE = "#06181a"
SHADOW = "#091d20"
NEON_TEAL = "#79e4d3"
NEON_LIME = "#c8ec6f"
NEON_PINK = "#ff6fba"


def col(c):
    if isinstance(c, (tuple, list)):
        return tuple(c[:3])
    return ImageColor.getrgb(c)


def mix(a, b, t):
    ra, ga, ba = col(a)
    rb, gb, bb = col(b)
    return (round(ra + (rb - ra) * t), round(ga + (gb - ga) * t), round(ba + (bb - ba) * t))


def save_sprite(img, rel, scale=2):
    path = OUT / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    if scale != 1:
        img = img.resize((img.width * scale, img.height * scale), Image.Resampling.NEAREST)
    img.save(path, optimize=True)
    return path


def mask_from_polygon(size, points):
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).polygon(points, fill=255)
    return m


def dither_apply(img, mask, colour, predicate, alpha=255):
    """Replace selected pixels inside mask with a hard dithered colour (no AA)."""
    rgb = col(colour)
    px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            if mask.getpixel((x, y)) and predicate(x, y):
                px[x, y] = (*rgb, alpha)


def outline_dither_shadow(img, mask):
    """Give the floating tile a dark teal, right/down offset shadow under its rim."""
    px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            if mask.getpixel((x, y)) and ((x + y) % 2 == 0):
                # Only darken where the opaque tile already exists; keeps crisp silhouette.
                if px[x, y][3]:
                    px[x, y] = (*col(SHADOW), min(px[x, y][3], 185))


TILE_PAL = {
    "plain": dict(base="#1d5d53", side="#0c3836", hi="#69bf84", shade="#15463f", detail="#d1ef77"),
    "forest": dict(base="#164b3d", side="#0b2d2d", hi="#62a25c", shade="#10372f", detail="#c4e962"),
    "hill": dict(base="#3a5d51", side="#172f31", hi="#8cba82", shade="#2c4940", detail="#d2ea8a"),
    "sand": dict(base="#8a8050", side="#413b2a", hi="#d5c682", shade="#675f3c", detail="#f3d48a"),
    "water": dict(base="#114f60", side="#0a2e3f", hi="#41c7c2", shade="#0c3e4e", detail="#acf4e1"),
    "rail": dict(base="#2c4749", side="#0c2026", hi="#81b5a8", shade="#21393c", detail="#d8e891"),
    "rift": dict(base="#3f3462", side="#19152f", hi="#9b8de0", shade="#2d264d", detail="#ff86cf"),
}


def draw_tile(kind):
    """43×48 (scaled 2× to 86×96) pointy-top hex with a raised top face and side wall."""
    rng = random.Random("tile:" + kind)
    w, h = 43, 48
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    pt = TILE_PAL[kind]
    outer = [(21.5, 0.5), (42, 12), (42, 36), (21.5, 47.5), (1, 36), (1, 12)]
    side = [(21.5, 1.5), (41, 12.5), (41, 36), (21.5, 46.5), (2, 36), (2, 12.5)]
    top = [(21.5, 2), (40.5, 12.5), (40.5, 30), (21.5, 38.5), (2.5, 30), (2.5, 12.5)]
    d.polygon(outer, fill=OUTLINE)
    d.polygon(side, fill=pt["side"])
    d.polygon(top, fill=pt["base"])
    top_mask = mask_from_polygon((w, h), top)
    # Dithered shading: only hard pixels, concentrated in the lower-right half.
    dither_apply(img, top_mask, pt["shade"], lambda x, y: y > 26 and (x + y) % 2 == 0)
    dither_apply(img, top_mask, mix(pt["base"], pt["hi"], .46), lambda x, y: y < 20 and x < 20 and (x + y) % 4 == 0)
    # Top-left bright rim, darker rim on the right; the side keeps its own highlight.
    d.line([top[5], top[0], top[1]], fill=pt["hi"], width=1)
    d.line([top[4], top[3]], fill=OUTLINE, width=1)
    d.line([(3, 39), (21, 45)], fill=pt["hi"], width=1)
    # little glints in the side wall (chunky pixels)
    for gx, gy in [(8, 36), (28, 43), (34, 35)]:
        if rng.random() > .35:
            d.point((gx, gy), fill=NEON_TEAL)

    if kind == "plain":
        for i in range(9):
            x = rng.randint(8, 34); y = rng.randint(17, 33)
            d.line([(x, y), (x - 1, y - 2)], fill=pt["detail"])
            d.point((x + 1, y), fill=pt["hi"])
        for _ in range(3):
            d.point((rng.randint(8, 34), rng.randint(18, 31)), fill=NEON_PINK)
    elif kind == "forest":
        for cx, cy, s in [(13, 25, 11), (28, 19, 13), (27, 29, 9), (17, 32, 7)]:
            d.polygon([(cx, cy - s), (cx - 5, cy), (cx + 5, cy)], fill=OUTLINE)
            d.polygon([(cx, cy - s + 2), (cx - 4, cy - 1), (cx + 4, cy - 1)], fill=pt["hi"])
            d.polygon([(cx, cy - s + 4), (cx - 5, cy + 1), (cx + 1, cy + 1)], fill=pt["base"])
            d.line([(cx, cy - s + 2), (cx - 4, cy - 2)], fill=pt["detail"])
            d.line([(cx, cy + 1), (cx, cy + 4)], fill=pt["side"])
    elif kind == "hill":
        for pts, hi in [([(7, 32), (14, 23), (20, 26), (27, 31), (16, 35)], True),
                        ([(24, 32), (30, 24), (36, 29), (35, 33)], False)]:
            d.polygon(pts, fill=pt["side"], outline=OUTLINE)
            d.polygon([(pts[1][0], pts[1][1] + 1), (pts[0][0] + 3, pts[0][1] - 2), (pts[2][0] - 1, pts[2][1] + 1)], fill=pt["shade"])
            if hi:
                d.line([(14, 24), (18, 26)], fill=pt["detail"])
                d.line([(19, 30), (22, 28)], fill=pt["hi"])
    elif kind == "sand":
        for i in range(5):
            x = rng.randint(7, 28); y = rng.randint(22, 34)
            d.line([(x, y), (x + 4, y - 1), (x + 8, y)], fill=pt["detail"])
            d.point((x + 3, y + 2), fill=pt["shade"])
        d.line([(27, 19), (30, 17)], fill=NEON_PINK)
        d.line([(29, 20), (31, 20)], fill=NEON_PINK)
    elif kind == "water":
        for y in [19, 24, 29, 34]:
            for x in [8, 17, 27]:
                d.line([(x, y + (x // 9) % 2), (x + 3, y - 1 + (x // 9) % 2), (x + 6, y + (x // 9) % 2)], fill=pt["detail"])
        d.point((12, 31), fill=NEON_PINK); d.point((30, 22), fill=NEON_PINK)
        d.line([(8, 27), (10, 25)], fill=pt["hi"])
    elif kind == "rail":
        # two slanted steel rails and timber sleepers, lit from the top-left
        for off in (0, 4):
            d.line([(6 + off, 35), (33 + off, 15)], fill="#b4d9bd", width=1)
            d.line([(6 + off, 36), (33 + off, 16)], fill="#173235", width=1)
        for t in range(1, 12):
            sx = 7 + t * 2.15; sy = 34 - t * 1.74
            d.line([(sx - 1, sy - 2), (sx + 3, sy + 2)], fill="#b08b5c")
            d.point((round(sx), round(sy)), fill=NEON_PINK if t in (4, 9) else pt["detail"])
        d.rectangle([6, 30, 8, 33], fill=pt["side"])
    elif kind == "rift":
        # floating broken slabs and a clock-like ring
        d.ellipse([9, 17, 33, 35], outline="#231d45")
        d.arc([10, 18, 32, 34], 190, 315, fill=NEON_TEAL)
        d.arc([10, 18, 32, 34], 20, 120, fill=NEON_PINK)
        for cx, cy, r in [(21, 23, 5), (11, 32, 3), (33, 29, 3), (31, 14, 2), (8, 17, 2)]:
            d.polygon([(cx, cy - r), (cx + r, cy), (cx, cy + r), (cx - r, cy)], fill="#221b3e", outline=NEON_TEAL)
            d.line([(cx, cy - r + 1), (cx + r - 1, cy)], fill=NEON_LIME)
        d.point((17, 14), fill=NEON_PINK); d.point((36, 21), fill=NEON_PINK)
        for i in range(4):
            d.point((rng.randint(8, 34), rng.randint(24, 36)), fill=NEON_TEAL)
    return img


def draw_board_bg():
    """A dithered teal-green campaign board under the hex sprites (426×230 → 852×460)."""
    w, h = 426, 230
    img = Image.new("RGB", (w, h), "#07191b")
    px = img.load()
    for y in range(h):
        for x in range(w):
            n = (math.sin(x * .031) + math.cos(y * .043) + 2) / 4
            c = mix("#061517", "#143a34", .14 + .5 * n)
            if (x + y) % 10 == 0 and y > 90:
                c = mix(c, "#285c44", .35)
            px[x, y] = c
    d = ImageDraw.Draw(img, "RGBA")
    # Broad painted terrain zones, then hard dither so it reads as an overworld board.
    d.polygon([(0, 148), (170, 116), (285, 180), (220, 230), (0, 230)], fill=(123, 94, 52, 125))
    d.polygon([(0, 20), (122, 0), (158, 54), (88, 113), (0, 104)], fill=(22, 85, 58, 110))
    d.polygon([(230, 0), (426, 0), (426, 136), (322, 110), (282, 48)], fill=(12, 64, 79, 135))
    d.polygon([(196, 230), (225, 138), (257, 136), (247, 230)], fill=(57, 60, 52, 145))
    d.polygon([(313, 0), (426, 0), (426, 50), (357, 34)], fill=(58, 42, 96, 95))
    m = Image.new("L", (w, h), 0)
    ImageDraw.Draw(m).polygon([(0, 0), (w, 0), (w, h), (0, h)], fill=255)
    dither_apply(img, m, "#0b2222", lambda x, y: (x + y) % 2 == 0 and ((y > 170 and x < 260) or (x > 320 and y < 70)), 95)
    dither_apply(img, m, NEON_PINK, lambda x, y: ((x * 17 + y * 31) % 97 == 0) and (x < 100 or x > 330), 150)
    dither_apply(img, m, NEON_TEAL, lambda x, y: ((x * 11 + y * 17) % 89 == 0) and y < 110, 120)
    # thin rivulets of teal light, not text or watermarks
    for i in range(5):
        x = 240 + i * 24; y = 78 + i * 14
        d.line([(x, y), (x + 9, y - 7), (x + 21, y - 9)], fill=(79, 199, 186, 80))
    # far-off dither stars
    for _ in range(95):
        x = random.randrange(w); y = random.randrange(h)
        if (x % 3 + y % 3) == 0:
            px[x, y] = mix("#2c6b5d", NEON_TEAL, .55)
    return img


# ---------------------------------------------------------------- site sprites
FAC_PAL = {
    "eg": dict(mid="#b08ae3", dark="#4e3478", hi="#eedcff", accent="#e5ba6c", neon="#ff77be"),
    "cn": dict(mid="#d2b06f", dark="#4c3025", hi="#ffe6aa", accent="#56c9b0", neon="#ff6b9f"),
    "ind": dict(mid="#ce8e56", dark="#4c2d22", hi="#ffd3a1", accent="#8fb0a7", neon="#ff74b2"),
    "tide": dict(mid="#49a7aa", dark="#12404a", hi="#c5fbf0", accent="#e090b3", neon="#ff73bf"),
    "chrono": dict(mid="#8f80ce", dark="#33284e", hi="#e1d5ff", accent="#6ad5cd", neon="#ff7ec8"),
}


def site_shadow(d, x0=2, y0=13, x1=14, y1=15):
    for yy in range(y0, y1):
        for xx in range(x0, x1):
            if (xx + yy) % 2 == 0:
                d.point((xx, yy), fill=SHADOW)


def draw_site(kind, variant=""):
    """16×16 low-res icons, displayed at 32 px. No text is drawn into any icon."""
    w = h = 16
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img, "RGBA")
    pal = FAC_PAL.get(variant, FAC_PAL["cn"])
    site_shadow(d)
    line = OUTLINE
    if kind == "town":
        base = mix(pal["mid"], pal["dark"], .55); lite = mix(pal["mid"], pal["hi"], .4); dark = pal["dark"]
        d.rectangle([2, 7, 13, 14], fill=base, outline=line)
        for x in (2, 6, 10):
            d.rectangle([x, 6, x + 2, 7], fill=lite)
        d.rectangle([1, 4, 4, 14], fill=dark, outline=line)
        d.rectangle([11, 3, 14, 14], fill=dark, outline=line)
        d.polygon([(0, 5), (2.5, 1), (5, 5)], fill=pal["accent"], outline=line)
        d.polygon([(10, 4), (12.5, 0), (15, 4)], fill=pal["accent"], outline=line)
        d.rectangle([7, 10, 8, 14], fill="#08191c")
        d.line([(4, 1), (4, 5)], fill=NEON_TEAL)
        d.polygon([(4, 1), (8, 2), (4, 3)], fill=pal["neon"])
        d.point((3, 8), fill=pal["hi"]); d.point((13, 8), fill=pal["hi"]); d.point((12, 4), fill=pal["hi"])
    elif kind == "mine":
        res = variant
        if res == "gold":
            for bx, by, r in [(8, 10, 3), (4, 12, 2), (12, 12, 2), (10, 6, 2)]:
                d.ellipse([bx - r, by - r, bx + r, by + r], fill="#d0a23e", outline=line)
                d.point((bx - 1, by - 1), fill="#fff1a8")
            d.line([(11, 6), (12, 4)], fill=NEON_LIME)
        elif res == "wood":
            for yy in (8, 11):
                d.rectangle([2, yy, 13, yy + 2], fill="#825d39", outline=line)
                d.ellipse([10, yy, 13, yy + 2], fill="#d6b16e", outline=line)
                d.line([(4, yy), (10, yy)], fill="#bf9b62")
            d.line([(5, 5), (7, 9)], fill=NEON_LIME); d.line([(8, 4), (10, 8)], fill="#7ebc6d")
        elif res == "stone":
            for pts in [[(2, 13), (4, 8), (8, 7), (9, 13)], [(8, 13), (10, 6), (14, 8), (13, 13)]]:
                d.polygon(pts, fill="#7b9a8d", outline=line)
                d.line([(4, 9), (6, 9)], fill="#c8e2a4"); d.line([(11, 8), (12, 8)], fill="#aed6bc")
        elif res == "gem":
            d.polygon([(8, 2), (13, 8), (8, 14), (3, 8)], fill="#c75091", outline=line)
            d.polygon([(8, 3), (11, 8), (8, 8)], fill="#ffb7e1")
            d.line([(8, 8), (8, 13)], fill="#6ee5db")
            d.point((5, 10), fill=NEON_TEAL); d.point((12, 7), fill=NEON_LIME)
        else:
            d.ellipse([3, 8, 12, 14], fill="#2d5960", outline=line)
            d.rectangle([6, 4, 9, 8], fill="#65a393", outline=line)
            d.point((8, 10), fill=NEON_PINK); d.point((8, 11), fill=NEON_TEAL)
            d.line([(2, 7), (4, 6)], fill=NEON_LIME)
    elif kind == "shrine":
        d.polygon([(8, 2), (11, 13), (5, 13)], fill="#1e4a4c", outline=line)
        d.line([(8, 3), (10, 12)], fill=NEON_TEAL)
        d.point((8, 5), fill=NEON_PINK); d.point((8, 8), fill=NEON_LIME); d.line([(4, 14), (12, 14)], fill="#c9a569")
    elif kind == "treasure":
        d.rectangle([3, 7, 12, 13], fill="#7a4b2c", outline=line)
        d.rectangle([4, 5, 11, 8], fill="#c8954a", outline=line)
        d.rectangle([7, 8, 8, 11], fill=NEON_LIME); d.point((8, 9), fill=NEON_PINK)
        d.point((2, 14), fill="#a8d86c"); d.point((13, 12), fill="#7ce3d6")
    elif kind == "enemy":
        # tattered magenta war banner over crossed dark blades
        d.line([(4, 13), (12, 4)], fill="#b0d9c0"); d.line([(12, 13), (4, 4)], fill="#b0d9c0")
        d.polygon([(8, 1), (14, 2), (12, 6), (8, 5)], fill="#c3447e", outline=line)
        d.point((9, 3), fill="#ffd1e9")
    elif kind == "artifact":
        cols = ["#f3cc78", "#8ff0dd", "#f7b3f0"]
        c = cols[int(variant) if str(variant).isdigit() else 0]
        d.polygon([(8, 1), (14, 8), (8, 15), (2, 8)], fill="#262347", outline=c)
        d.line([(8, 3), (12, 8), (8, 12)], fill=c)
        d.line([(8, 3), (4, 8), (8, 12)], fill=NEON_TEAL)
        d.point((8, 8), fill=NEON_PINK); d.point((7, 8), fill=NEON_LIME)
    elif kind == "boss":
        c = ["#ff7cbd", "#a797ff", "#83f0e1"][int(variant) if str(variant).isdigit() else 0]
        d.polygon([(2, 14), (2, 6), (5, 8), (5, 3), (8, 7), (11, 3), (11, 8), (14, 6), (14, 14)], fill="#412b5a", outline=c)
        d.rectangle([7, 10, 9, 14], fill="#131224")
        d.point((5, 9), fill=NEON_PINK); d.point((11, 9), fill=NEON_PINK); d.point((8, 5), fill=NEON_TEAL)
        d.line([(4, 15), (12, 15)], fill=NEON_TEAL)
    elif kind == "slot_empty":
        # A dim empty hex socket, as if a troop slot is waiting on the board.
        d.polygon([(8, 1), (14, 4.5), (14, 11.5), (8, 15), (2, 11.5), (2, 4.5)], fill="#102b2c", outline="#2d6960")
        d.line([(8, 4), (11, 6), (11, 10), (8, 12), (5, 10), (5, 6), (8, 4)], fill="#3b8b7a")
        d.point((8, 8), fill=NEON_TEAL)
    return img


# ---------------------------------------------------------------- unit stack sprites
def draw_stack(faction, index, hero=False):
    """32×32 → 64×64 hero + rank-and-file unit stack with 3-tone shading and cast shadow."""
    p = FAC_PAL[faction]
    rng = random.Random(f"stack:{faction}:{index}:{hero}")
    w = h = 32
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img, "RGBA")
    # dithered soft cast shadow, offset slightly down-right from the top-left 45° light
    shm = Image.new("L", (w, h), 0)
    ImageDraw.Draw(shm).ellipse((4, 25, 29, 31), fill=255)
    for yy in range(25, 32):
        for xx in range(4, 30):
            if shm.getpixel((xx, yy)) and ((xx + yy) % 2 == 0):
                img.putpixel((xx, yy), (*col(SHADOW), 230))
    # rear rank-and-file soldiers (smaller, partly obscured by hero)
    for n, sx in enumerate((18, 25)):
        top_y = 15 - (1 if index >= 4 else 0) + (n & 1)
        d.polygon([(sx - 3, top_y + 4), (sx + 3, top_y + 4), (sx + 4, 29), (sx - 4, 29)], fill=p["dark"], outline=OUTLINE)
        d.rectangle([sx - 2, top_y - 2, sx + 2, top_y + 4], fill=OUTLINE)
        d.rectangle([sx - 1, top_y - 1, sx + 1, top_y + 3], fill=p["hi"])
        d.line([(sx - 1, top_y + 5), (sx - 1, 27)], fill=p["mid"])
        d.point((sx - 1, top_y), fill=p["accent"])
        # spear or bow depending on rank
        if index in (1, 2, 3, 4):
            d.line([(sx + 4, 6), (sx + 4, 27)], fill=p["accent"])
            d.point((sx + 4, 5), fill=NEON_LIME)
        if index == 2:
            d.line([(sx + 6, 12), (sx + 4, 17), (sx + 6, 22)], fill=p["hi"])
    # the hero / leader stands in front at left, larger and brighter
    if index >= 6:
        d.polygon([(2, 14), (7, 12), (15, 14), (18, 30), (2, 30)], fill=p["dark"], outline=OUTLINE)
        d.rectangle([4, 15, 15, 20], fill=p["accent"])
        crown_y = 2
    else:
        d.polygon([(3, 16), (7, 14), (14, 15), (16, 30), (4, 30)], fill=p["dark"], outline=OUTLINE)
        crown_y = 5
    d.polygon([(5, 16), (13, 16), (14, 27), (5, 28)], fill=p["mid"], outline=OUTLINE)
    d.line([(6, 17), (6, 24)], fill=p["hi"])
    d.line([(11, 17), (12, 23)], fill=p["hi"])
    # head + helmet, top-left highlighted
    d.rectangle([8, 8, 13, 16], fill=OUTLINE)
    d.rectangle([9, 8, 13, 15], fill=p["hi"])
    d.line([(9, 9), (10, 9)], fill="#ffffff")
    d.line([(9, 13), (12, 13)], fill=p["dark"])
    d.rectangle([8, 7, 13, 9], fill=p["accent"])
    if hero or index >= 5:
        # a small crown / horned crest identifies the leader stack
        d.polygon([(8, 7), (9, 4), (10, 6), (11, 3), (12, 6), (13, 4), (14, 7)], fill=p["neon"], outline=OUTLINE)
    # shield or weapon on the left
    if index in (1, 4, 5, 6):
        d.ellipse([1, 17, 7, 25], fill=p["mid"], outline=p["accent"])
        d.ellipse([2, 18, 6, 24], fill=p["dark"])
        d.point((3, 19), fill=NEON_LIME)
    else:
        d.line([(14, 15), (21, 6)], fill="#b9e3d4")
        d.point((21, 5), fill=NEON_LIME)
        d.line([(13, 17), (17, 15)], fill=p["accent"])
    # a magenta-pink banner pole (magenta accents in limited doses)
    d.line([(27, 6), (27, 29)], fill=p["accent"])
    d.polygon([(27, 6), (31, 8), (27, 12)], fill=p["neon"], outline=OUTLINE)
    d.point((28, 8), fill="#ffe7fb")
    if index >= 5:
        d.ellipse([17, 15, 23, 22], outline=p["accent"])
        d.point((20, 18), fill=NEON_TEAL)
    if index == 3:
        # twin pennants mark the fast cavalry rank
        d.polygon([(2, 8), (5, 4), (7, 8)], fill=p["neon"])
        d.polygon([(15, 8), (18, 4), (20, 8)], fill=p["neon"])
    if index == 6:
        # floating crown halo
        d.arc([8, 1, 24, 11], 180, 350, fill=NEON_PINK)
        d.point((16, 2), fill=NEON_TEAL)
    # a single dithered neon rim on the brightest top-left pixels
    if rng.random() < .7:
        d.point((6, 16), fill=NEON_LIME)
    return img


def contact_sheet(path, items, cell=(96, 112), cols=7, label=""):
    rows = math.ceil(len(items) / cols)
    sheet = Image.new("RGB", (cols * cell[0], rows * (cell[1] + 16)), "#0a1b1c")
    dr = ImageDraw.Draw(sheet)
    for i, (name, img) in enumerate(items):
        x = (i % cols) * cell[0]; y = (i // cols) * (cell[1] + 16)
        scaled = img.resize((img.width * 2, img.height * 2), Image.Resampling.NEAREST)
        sheet.paste(scaled, (x + (cell[0] - scaled.width) // 2, y + 4), scaled)
        dr.text((x + 3, y + cell[1]), name, fill="#c7e1a6")
    sheet.save(path)


def main():
    for d in (OUT / "tiles", OUT / "sites", OUT / "stacks", ROOT / "docs" / "art"):
        d.mkdir(parents=True, exist_ok=True)
    tiles = []
    for kind in TILE_PAL:
        img = draw_tile(kind)
        save_sprite(img, f"tiles/{kind}.png", 2)
        tiles.append((kind, img))
    bg = draw_board_bg()
    bg.resize((852, 460), Image.Resampling.NEAREST).save(OUT / "board_bg.png", optimize=True)
    sites = []
    for fac in FAC_PAL:
        im = draw_site("town", fac); save_sprite(im, f"sites/town_{fac}.png", 2); sites.append(("town_" + fac, im))
    for res in ("gold", "wood", "stone", "gem", "alch"):
        im = draw_site("mine", res); save_sprite(im, f"sites/mine_{res}.png", 2); sites.append(("mine_" + res, im))
    for kind in ("shrine", "treasure", "enemy", "slot_empty"):
        im = draw_site(kind); save_sprite(im, f"sites/{kind}.png", 2); sites.append((kind, im))
    for i in range(3):
        im = draw_site("artifact", str(i)); save_sprite(im, f"sites/artifact_{i}.png", 2); sites.append((f"artifact_{i}", im))
        im = draw_site("boss", str(i)); save_sprite(im, f"sites/boss_{i}.png", 2); sites.append((f"boss_{i}", im))
    for fac in FAC_PAL:
        for i in range(7):
            img = draw_stack(fac, i); save_sprite(img, f"stacks/{fac}_{i}.png", 2)
        save_sprite(draw_stack(fac, 0, hero=True), f"stacks/hero_{fac}.png", 2)
    contact_sheet(ROOT / "docs" / "art" / "hongtu-tiles-preview.png", tiles, cell=(96, 112), cols=7)
    contact_sheet(ROOT / "docs" / "art" / "hongtu-sites-preview.png", sites, cell=(64, 76), cols=7)
    sheet = Image.new("RGB", (7 * 96, 5 * 112), "#0a1b1c")
    d = ImageDraw.Draw(sheet)
    for r, fac in enumerate(FAC_PAL):
        for i in range(7):
            img = Image.open(OUT / "stacks" / f"{fac}_{i}.png").convert("RGBA")
            sheet.paste(img, (i * 96 + 16, r * 112), img)
            d.text((i * 96 + 2, r * 112 + 95), f"{fac}_{i}", fill="#c7e1a6")
    sheet.save(ROOT / "docs" / "art" / "hongtu-stacks-preview.png")
    print("generated", len(tiles), "tiles,", len(sites), "site icons, 35 unit stacks + 5 hero stacks + board_bg")


if __name__ == "__main__":
    main()
