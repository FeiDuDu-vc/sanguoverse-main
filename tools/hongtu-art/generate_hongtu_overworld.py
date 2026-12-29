#!/usr/bin/env python3
"""Original 2.5D HoMM-style overworld tile generator for 宏图远征.

Outputs 64×64 square adventure-map tiles (grass / sand / forest / hill / shallow
water / rock obstacle) and 16 transparent road overlays. This is deliberately
NOT the hex combat board: the six-sided art stays in the battle stack sockets.

A natural green-brown palette with faction-colour accents; top-left highlight,
dark teal-gray dithered shadow, no text, no external/copied image.
"""
from __future__ import annotations

import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageColor

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "game" / "public" / "assets" / "hongtu" / "overworld"
OUT.mkdir(parents=True, exist_ok=True)
OUTLINE = "#10201d"
SHADOW = "#102523"
NEON_PINK = "#df69a4"
LIGHT = "#d8e77b"


def rgb(c):
    if isinstance(c, (tuple, list)):
        return tuple(c[:3])
    return ImageColor.getrgb(c)


def mix(a, b, t):
    ra, ga, ba = rgb(a); rb, gb, bb = rgb(b)
    return (round(ra + (rb - ra) * t), round(ga + (gb - ga) * t), round(ba + (bb - ba) * t))


def save(img, name, scale=2):
    if scale != 1:
        img = img.resize((img.width * scale, img.height * scale), Image.Resampling.NEAREST)
    img.save(OUT / name, optimize=True)


def hash01(x, y, seed):
    v = math.sin(x * 12.9898 + y * 78.233 + seed * 37.719) * 43758.5453
    return v - math.floor(v)


def tile_base(kind):
    """32×32 logical square tile -> 64×64 nearest-neighbour for chunky pixels."""
    w = h = 32
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    rng = random.Random("overworld:" + kind)
    if kind == "grass":
        base, hi, dark = "#3e6945", "#87aa5f", "#254c35"
    elif kind == "sand":
        base, hi, dark = "#aa9462", "#d9c184", "#79623f"
    elif kind == "forest":
        base, hi, dark = "#2c553e", "#7c9c59", "#193a2e"
    elif kind == "hill":
        base, hi, dark = "#466347", "#95a86e", "#293f37"
    elif kind == "water":
        base, hi, dark = "#1d5265", "#6ac3bf", "#0f3448"
    elif kind == "rock":
        base, hi, dark = "#3a5146", "#8ea790", "#1c302d"
    else:
        base, hi, dark = "#3e6945", "#87aa5f", "#254c35"
    for y in range(h):
        for x in range(w):
            # left-top 45° light makes the upper-left side warmer before details.
            lit = max(0.0, 1.0 - (x * .55 + y * .85) / 42.0)
            n = hash01(x, y, 5 if kind == "grass" else 13) * .5 + hash01(x // 2, y // 2, 21) * .5
            c = mix(dark, base, .25 + n * .55)
            if (x + y) % 7 == 0 and y < 18:
                c = mix(c, hi, .22)
            if kind == "water":
                c = mix(dark, base, .4 + .45 * hash01(x // 3, y // 3, 4))
            elif kind in ("forest", "hill", "rock"):
                c = mix(c, dark, .20 if y > 14 else 0)
            px[x, y] = (*c, 255)

    d = ImageDraw.Draw(img, "RGBA")
    if kind == "grass":
        for i in range(15):
            x = rng.randint(2, 29); y = rng.randint(4, 29)
            d.line([(x, y), (x - 1, y - 2)], fill=hi)
            if i % 4 == 0:
                d.point((x + 2, y), fill=LIGHT)
        for _ in range(4):
            d.point((rng.randint(4, 28), rng.randint(5, 26)), fill=NEON_PINK)
    elif kind == "sand":
        for i in range(6):
            x = rng.randint(1, 22); y = rng.randint(7, 28)
            d.line([(x, y), (x + 3, y - 1), (x + 6, y)], fill="#d8bf83")
            d.point((x + 3, y + 2), fill="#92784e")
        d.point((25, 7), fill=NEON_PINK); d.point((26, 7), fill=NEON_PINK)
    elif kind == "forest":
        for cx, cy, s in [(10, 18, 9), (21, 13, 11), (23, 24, 8), (8, 27, 6)]:
            d.polygon([(cx, cy + s * .6), (cx - 5, cy + s * .2), (cx + 5, cy + s * .3)], fill=SHADOW)
            d.polygon([(cx, cy - s), (cx - 5, cy), (cx + 5, cy)], fill=OUTLINE)
            d.polygon([(cx, cy - s + 2), (cx - 4, cy - 1), (cx + 4, cy - 1)], fill="#4d7d4e")
            d.polygon([(cx + 1, cy - s + 5), (cx - 2, cy + 1), (cx + 5, cy + 1)], fill="#315a40")
            d.line([(cx, cy - s + 2), (cx - 3, cy - 2)], fill="#a7c866")
            d.line([(cx, cy), (cx, cy + 5)], fill="#463a25")
    elif kind == "hill":
        d.polygon([(4, 26), (12, 14), (18, 16), (23, 20), (29, 27), (17, 29)], fill="#263b31", outline=OUTLINE)
        d.polygon([(12, 15), (16, 17), (20, 24), (13, 24), (9, 25)], fill="#6d8260")
        d.line([(12, 15), (16, 17), (18, 20)], fill="#b2c882")
        d.line([(18, 26), (27, 27)], fill="#1d322d")
    elif kind == "water":
        for y in (8, 14, 20, 26):
            for x in (3, 13, 22):
                d.line([(x, y), (x + 3, y - 1), (x + 6, y)], fill="#72c6c0")
                d.point((x + 2, y + 1), fill="#2a7b88")
        d.point((20, 18), fill=NEON_PINK); d.point((21, 19), fill="#bfe7c4")
        d.point((8, 25), fill=LIGHT)
    elif kind == "rock":
        # clearly impassable: dark boulder crag with lit top-left faces
        d.polygon([(4, 29), (9, 12), (17, 8), (24, 14), (29, 27), (24, 30), (9, 30)], fill=OUTLINE)
        d.polygon([(8, 28), (11, 15), (17, 11), (18, 21), (14, 27)], fill="#4d6256")
        d.polygon([(17, 11), (24, 16), (27, 27), (19, 29), (18, 21)], fill="#2f463d")
        d.line([(11, 15), (17, 11)], fill="#a7bca1"); d.line([(8, 28), (12, 15)], fill="#7f9b89")
        d.line([(17, 24), (24, 27)], fill="#21352f"); d.line([(5, 29), (29, 30)], fill=SHADOW)
    # subtle checker dither shadow on lower-right of every land tile
    if kind in ("grass", "sand", "forest", "hill"):
        for y in range(h):
            for x in range(w):
                if x + y > 48 and (x + y) % 2 == 0 and kind != "water":
                    r, g, b, a = px[x, y]
                    px[x, y] = (int(r * .88), int(g * .9), int(b * .9), a)
    return img


def road_overlay(mask):
    """Transparent 32×32 stone road mask: bit1=E,2=S,4=W,8=N (same order as JS)."""
    w = h = 32
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img, "RGBA")
    segs = []
    if mask & 1: segs.append([(15, 16), (31, 16)])
    if mask & 2: segs.append([(16, 15), (16, 31)])
    if mask & 4: segs.append([(0, 16), (17, 16)])
    if mask & 8: segs.append([(16, 0), (16, 17)])
    if not segs:
        d.ellipse([9, 9, 23, 23], fill="#7a6747", outline=OUTLINE)
        d.ellipse([12, 11, 21, 21], fill="#c1a775")
    else:
        for a, b in segs:
            d.line([a, b], fill=OUTLINE, width=13)
        for a, b in segs:
            d.line([a, b], fill="#8c7653", width=10)
        for a, b in segs:
            d.line([a, b], fill="#c4a975", width=6)
        # sunlit left/top edge of the stones
        if mask & 8: d.line([(14, 0), (14, 17)], fill="#e2ca8c", width=1)
        if mask & 4: d.line([(0, 14), (16, 14)], fill="#e2ca8c", width=1)
    # little flagstones / cracks along the roadway
    rng = random.Random(mask + 90)
    for _ in range(6):
        if mask & 1: x, y = rng.randint(19, 29), rng.randint(12, 20)
        elif mask & 2: x, y = rng.randint(12, 20), rng.randint(19, 29)
        elif mask == 0: x, y = rng.randint(11, 19), rng.randint(11, 19)
        else: x, y = rng.randint(9, 21), rng.randint(9, 21)
        d.point((x, y), fill="#7b6849")
        if _ % 3 == 0: d.point((x + 1, y), fill="#ead28f")
    return img


def main():
    tiles = {}
    for kind in ("grass", "sand", "forest", "hill", "water", "rock"):
        img = tile_base(kind); tiles[kind] = img; save(img, kind + ".png")
    for m in range(16):
        save(road_overlay(m), f"road_{m}.png")
    # review sheet: six terrains + four representative road joins on grass
    cell = 80
    sheet = Image.new("RGB", (cell * 5, cell * 2), "#0a1719")
    for i, kind in enumerate(("grass", "sand", "forest", "hill", "water")):
        im = tiles[kind].resize((64, 64), Image.Resampling.NEAREST)
        sheet.paste(im, (i * cell + 8, 6))
    rock = tiles["rock"].resize((64, 64), Image.Resampling.NEAREST)
    sheet.paste(rock, (8, 86))
    for j, mask in enumerate((1 | 4, 8 | 2, 8 | 1 | 4, 1 | 2 | 4 | 8)):
        im = tiles["grass"].copy()
        ov = road_overlay(mask)
        im.alpha_composite(ov)
        im = im.resize((64, 64), Image.Resampling.NEAREST)
        sheet.paste(im, ((j + 1) * cell + 8, 86))
    sheet.save(ROOT / "docs" / "art" / "hongtu-overworld-preview.png")
    print("overworld: 6 tiles + 16 road masks; preview docs/art/hongtu-overworld-preview.png")


if __name__ == "__main__":
    main()
