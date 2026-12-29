"""Render the curated ComfyUI runs as a labelled dark arcade-style contact sheet."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parents[1]
PIXEL_FONT = REPO / "game" / "public" / "assets" / "fonts" / "LanaPixel.ttf"
sys.stdout.reconfigure(encoding="utf-8")

BG = "#0c1120"
PANEL = "#141c2e"
PANEL_ALT = "#18243b"
BORDER = "#2a3a55"
CREAM = "#f8f0db"
CYAN = "#62ddd5"
GOLD = "#ffc15a"
MUTED = "#91a5c4"


def font(size: int, pixel: bool = True, bold: bool = False) -> ImageFont.FreeTypeFont:
    # LanaPixel lacks a few rare glyphs used in the display titles (阙/霓); use
    # Microsoft YaHei Bold for those titles so every caption remains legible.
    fallback = Path(r"C:\Windows\Fonts\msyhbd.ttc") if bold else Path(r"C:\Windows\Fonts\msyh.ttc")
    path = PIXEL_FONT if pixel else fallback
    return ImageFont.truetype(str(path), size=size)


def fitted(image: Image.Image, box_w: int, box_h: int) -> Image.Image:
    ratio = min(box_w / image.width, box_h / image.height)
    target = (round(image.width * ratio), round(image.height * ratio))
    if target == image.size:
        return image.copy()
    return image.resize(target, Image.Resampling.NEAREST)


def draw_corner_marks(draw: ImageDraw.ImageDraw, x: int, y: int, w: int, h: int) -> None:
    color = CYAN
    for dx, dy, sx, sy in [
        (0, 0, 1, 1),
        (w - 1, 0, -1, 1),
        (0, h - 1, 1, -1),
        (w - 1, h - 1, -1, -1),
    ]:
        px, py = x + dx, y + dy
        x0, x1 = sorted((px, px + sx * 13))
        y0, y1 = sorted((py, py + sy * 3))
        draw.rectangle([x0, y0, x1, y1], fill=color)
        x0, x1 = sorted((px, px + sx * 3))
        y0, y1 = sorted((py, py + sy * 13))
        draw.rectangle([x0, y0, x1, y1], fill=color)


def main() -> int:
    manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
    items: list[dict[str, Any]] = manifest["final_images"]
    width = 1840
    margin = 68
    columns = 3
    gap = 28
    cell_w = (width - 2 * margin - gap * (columns - 1)) // columns
    art_h = 612
    caption_h = 90
    cell_h = art_h + caption_h
    header_h = 192
    rows = (len(items) + columns - 1) // columns
    footer_h = 86
    height = header_h + rows * cell_h + (rows - 1) * gap + footer_h + 40
    canvas = Image.new("RGB", (width, height), BG)
    draw = ImageDraw.Draw(canvas)

    # Subtle pixel star field and horizontal scan-line bands.
    for y in range(0, height, 6):
        draw.line([(0, y), (width, y)], fill="#10182a", width=1)
    for x, y, c in [
        (42, 52, CYAN), (142, 38, GOLD), (1760, 84, CYAN), (1632, 32, GOLD),
        (996, 46, "#384b70"), (38, 808, "#384b70"), (1802, 990, GOLD),
        (54, 1230, CYAN), (1792, 1400, "#384b70"), (86, 1610, GOLD),
    ]:
        if y < height:
            draw.rectangle([x, y, x + 5, y + 5], fill=c)

    draw.text((margin, 48), "PIXEL ART LAB  //  COMFYUI FIELD TEST 01", font=font(28), fill=CYAN)
    draw.text((margin - 2, 86), "跨时空 · 像素试片", font=font(62), fill=CREAM)
    draw.text(
        (margin, 165),
        "SD 1.5  /  LOCAL CPU RUN  /  SIX CANDIDATES  /  RAW + CRISP PIXEL PASS",
        font=font(21),
        fill=MUTED,
    )
    stat = f"{len(items):02d} IMAGES"
    sf = font(30)
    sb = draw.textbbox((0, 0), stat, font=sf)
    draw.text((width - margin - (sb[2] - sb[0]), 108), stat, font=sf, fill=GOLD)
    draw.line([(margin, 194), (width - margin, 194)], fill=BORDER, width=2)
    draw.line([(margin, 202), (margin + 130, 202)], fill=CYAN, width=3)

    for index, item in enumerate(items):
        row, col = divmod(index, columns)
        x = margin + col * (cell_w + gap)
        y = header_h + 28 + row * (cell_h + gap)
        draw.rectangle([x, y, x + cell_w - 1, y + cell_h - 1], fill=PANEL, outline=BORDER, width=2)
        draw.rectangle([x + 2, y + 2, x + cell_w - 3, y + 25], fill=PANEL_ALT)
        # Little window dots, drawing attention to the fact that these are real renders.
        for j, color in enumerate((GOLD, CYAN, "#566d91")):
            cx = x + 16 + j * 18
            draw.rectangle([cx, y + 10, cx + 6, y + 16], fill=color)
        draw.text((x + 88, y + 4), f"RENDER_{index + 1:02d}  //  {item['run_id'].upper()}", font=font(18), fill=MUTED)
        art_y = y + 32
        draw.rectangle([x + 2, art_y, x + cell_w - 3, art_y + art_h - 1], fill="#0a101b")

        image_path = ROOT / item["file"]
        with Image.open(image_path) as source:
            art = fitted(source.convert("RGB"), cell_w - 32, art_h - 26)
        ax = x + (cell_w - art.width) // 2
        ay = art_y + (art_h - art.height) // 2
        canvas.paste(art, (ax, ay))
        draw.rectangle([ax - 1, ay - 1, ax + art.width, ay + art.height], outline="#fff4d0", width=1)
        draw_corner_marks(draw, x + 7, art_y + 7, cell_w - 14, art_h - 14)

        cap_y = y + art_h + 34
        draw.text((x + 20, cap_y), f"{index + 1:02d}", font=font(28), fill=GOLD)
        draw.text((x + 76, cap_y - 7), item["title_zh"], font=font(32, pixel=False, bold=True), fill=CREAM)
        badge = item["badge"]
        bf = font(20)
        bb = draw.textbbox((0, 0), badge, font=bf)
        draw.rectangle(
            [x + cell_w - 22 - (bb[2] - bb[0]) - 20, cap_y + 2, x + cell_w - 22, cap_y + 34],
            outline="#3d6b7a",
            width=1,
            fill="#122d39",
        )
        draw.text((x + cell_w - 22 - (bb[2] - bb[0]) - 10, cap_y + 6), badge, font=bf, fill=CYAN)
        sub = f"{item['width']}×{item['height']}  ·  {item['logical_pixels'][0]}×{item['logical_pixels'][1]} GRID  ·  SEED {item['seed']}"
        draw.text((x + 78, cap_y + 43), sub, font=font(18), fill=MUTED)

    foot_y = header_h + 28 + rows * cell_h + (rows - 1) * gap + 22
    draw.line([(margin, foot_y), (width - margin, foot_y)], fill=BORDER, width=2)
    draw.text((margin, foot_y + 16), "COMFYUI 0.49.0  ·  TORCH 2.16.0+CPU  ·  ALL IMAGES GENERATED LOCALLY", font=font(20), fill=MUTED)
    right = "SOURCE + WEIGHTS + RECIPES IN MANIFEST"
    rb = draw.textbbox((0, 0), right, font=font(20))
    draw.text((width - margin - (rb[2] - rb[0]), foot_y + 16), right, font=font(20), fill=GOLD)
    out = ROOT / "final" / "contact-sheet.png"
    canvas.save(out, optimize=True)
    print(f"{out} ({canvas.width}x{canvas.height}, {out.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
