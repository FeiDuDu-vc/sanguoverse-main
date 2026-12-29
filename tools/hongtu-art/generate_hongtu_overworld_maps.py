#!/usr/bin/env python3
"""Composite the 1.44 18×12 adventure map into one continuous ground image per chapter.

The old 1.44 view repeated 64×64 tile squares; CSS sub-pixel scaling + per-tile
gradients produced dark grid seams.  1.46 keeps the same tile data for gameplay but
renders one continuous 1152×768 ground layer per chapter: terrain and roads touch
with zero tile gutters, and contiguous H / X regions get real overlapping mountain
stamps cut from the user-supplied 复古像素风山岩地形瓦片集.png.

Outputs: game/public/assets/hongtu/overworld/map_<chapter>.png and
         game/public/assets/hongtu/overworld/mountains/*.png
"""
from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageEnhance

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from build_actor_animations import components  # noqa: E402

ROOT = HERE.parents[1]
ASSETS = ROOT / "game" / "public" / "assets" / "hongtu"
OW = ASSETS / "overworld"
SRC_MOUNTAIN = ROOT / "角色" / "角色前后图" / "地形图集" / "复古像素风山岩地形瓦片集.png"
CHAP = ASSETS / "hongtu-chapters.json"
TILE = 64
W, H = 18 * TILE, 12 * TILE
BASE = {"G": "grass", "S": "sand", "F": "forest", "W": "water",
        "H": "grass", "R": "grass", "X": "grass"}


def load_mountains():
    """Cut bright UI-background-free mountain components from the supplied sheet."""
    src = Image.open(SRC_MOUNTAIN).convert("RGB")
    rgb = np.asarray(src).astype(np.int16)
    mask = rgb.max(axis=2) > 20
    root_img, comps = components(mask)
    big = sorted([c for c in comps if c["area"] > 1500], key=lambda c: (c["bbox"][1], c["bbox"][0]))
    outdir = OW / "mountains"
    outdir.mkdir(exist_ok=True)
    pieces = []
    for i, c in enumerate(big):
        x0, y0, x1, y1 = c["bbox"]
        sub = (root_img[y0:y1 + 1, x0:x1 + 1] == c["root"])
        rgba = np.zeros((y1 - y0 + 1, x1 - x0 + 1, 4), dtype=np.uint8)
        rgba[sub, :3] = rgb[y0:y1 + 1, x0:x1 + 1][sub].astype(np.uint8)
        rgba[sub, 3] = 255
        im = Image.fromarray(rgba, "RGBA")
        im.save(outdir / f"mountain_{i:02d}.png", optimize=True)
        pieces.append({"index": i, "file": f"mountain_{i:02d}.png", "w": x1 - x0 + 1, "h": y1 - y0 + 1,
                       "src_box": [x0, y0, x1 + 1, y1 + 1], "area": c["area"]})
    (outdir / "index.json").write_text(json.dumps(pieces, indent=1), encoding="utf-8")
    return big, root_img, rgb, src.size


def mountain_variants(big, root_img, rgb):
    """Return the first six single peaks from the top row of the supplied mountain sheet."""
    top = [c for c in sorted([c for c in big if c["area"] > 3000], key=lambda c: c["bbox"][0]) if c["bbox"][1] < 250]
    tiles = []
    for c in top[:6]:
        x0, y0, x1, y1 = c["bbox"]
        sub = (root_img[y0:y1 + 1, x0:x1 + 1] == c["root"])
        rgba = np.zeros((y1 - y0 + 1, x1 - x0 + 1, 4), dtype=np.uint8)
        rgba[sub, :3] = rgb[y0:y1 + 1, x0:x1 + 1][sub].astype(np.uint8)
        rgba[sub, 3] = 255
        tiles.append(Image.fromarray(rgba, "RGBA"))
    return tiles


def road_mask(terrain, c, r):
    if terrain[r][c] != "R":
        return 0
    m = 0
    for dc, dr, bit in ((1, 0, 1), (0, 1, 2), (-1, 0, 4), (0, -1, 8)):
        nc, nr = c + dc, r + dr
        if 0 <= nr < 12 and 0 <= nc < 18 and terrain[nr][nc] == "R":
            m |= bit
    return m


def build_ground(chapter_idx, chapter, peaks):
    terrain = chapter["terrain"]
    canvas = Image.new("RGBA", (W, H), (11, 25, 20, 255))
    cache = {}

    def tile(name):
        if name not in cache:
            cache[name] = Image.open(OW / f"{name}.png").convert("RGBA")
        return cache[name]

    # 1) base terrain: continuous large image, never individual CSS tile backgrounds.
    # Hills get grass beneath their overlapping mountain stamps; road is over grass.
    for r in range(12):
        for c in range(18):
            code = terrain[r][c]
            base = BASE[code]
            canvas.paste(tile(base), (c * TILE, r * TILE))
            if code == "R":
                road = Image.open(OW / f"road_{road_mask(terrain, c, r)}.png").convert("RGBA")
                canvas.alpha_composite(road, (c * TILE, r * TILE))

    # 2) contiguous hills: overlapping larger single-peak mountain assets from the
    # user-supplied sheet, drawn back-to-front. Adjacent H tiles overlap by ~20px so a
    # hill region reads as one connected ridge instead of isolated tile triangles.
    for code in ("H", "X"):
        for r in range(12):
            for c in range(18):
                if terrain[r][c] != code:
                    continue
                idx = (c * 5 + r * 3 + chapter_idx * 2) % len(peaks)
                p = peaks[idx].copy()
                # Keep original chunky pixels, resize the whole silhouette with nearest.
                s = (0.57 + ((c * 7 + r * 11 + chapter_idx) % 3) * 0.025) if code == "H" else 0.44
                nw, nh = max(1, round(p.width * s)), max(1, round(p.height * s))
                p = p.resize((nw, nh), Image.Resampling.NEAREST)
                if code == "X":
                    p = ImageEnhance.Color(p).enhance(0.35)
                    p = ImageEnhance.Brightness(p).enhance(0.70)
                # feet slightly below the tile centre so rows interlock/overlap.
                x = c * TILE + TILE // 2 - nw // 2
                y = r * TILE + TILE - 2 - nh + 7
                # clip to world bounds; alpha_composite handles negative dest via crop.
                clipx0, clipy0 = max(0, x), max(0, y)
                clipx1, clipy1 = min(W, x + nw), min(H, y + nh)
                if clipx1 > clipx0 and clipy1 > clipy0:
                    crop = p.crop((clipx0 - x, clipy0 - y, clipx1 - x, clipy1 - y))
                    canvas.alpha_composite(crop, (clipx0, clipy0))

    # 3) draw a few highlight bones / tufts across boundaries so even repeated tiles
    # do not read as a grid. These are decorative only and use the same green palette.
    rng = np.random.RandomState(1100 + chapter_idx)
    px = canvas.load()
    for _ in range(220):
        x = int(rng.randint(3, W - 3)); y = int(rng.randint(3, H - 3))
        # only add small highlights to grass/forest pixels (not roads/water visuals by code)
        rr, cc = y // TILE, x // TILE
        if terrain[rr][cc] not in ("G", "F"):
            continue
        v = px[x, y]
        hi = (min(255, v[0] + 12), min(255, v[1] + 20), min(255, v[2] + 8), 255)
        px[x, y] = hi
        if _ % 4 == 0:
            px[min(W - 1, x + 1), y] = hi

    return canvas.convert("RGB")


def main():
    chapters = json.loads(CHAP.read_text(encoding="utf-8"))["chapters"]
    big, root_img, rgb, src_size = load_mountains()
    peaks = mountain_variants(big, root_img, rgb)
    print("mountain components:", len(big), "peak variants:", len(peaks), "source:", src_size)
    for i, ch in enumerate(chapters):
        ground = build_ground(i, ch, peaks)
        dest = OW / f"map_{i}.png"
        ground.save(dest, optimize=True)
        print("wrote", dest, dest.stat().st_size, "bytes")
        if i == 0:
            DOCS = ROOT / "docs" / "art"
            DOCS.mkdir(exist_ok=True)
            ground.resize((W // 2, H // 2), Image.Resampling.NEAREST).save(
                DOCS / "hongtu-overworld-connected-preview.png", optimize=True)
    print("done")


if __name__ == "__main__":
    main()
