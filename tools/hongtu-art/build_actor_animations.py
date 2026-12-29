#!/usr/bin/env python3
"""Slice the six supplied character animation sheets into normalised idle/attack frames.

Source art lives in 角色/角色前后图/动画定格图/ and is never modified. Each source sheet is
an AI-generated layout with uneven column widths, so this script uses real alpha connected
components (not a fixed grid), isolates each character component, aligns every frame on its
feet anchor, and packs selected frames into uniform 480x420 RGBA canvases.

Output: game/public/assets/hongtu/actors/<actor>/<clip>_<n>.png + animations.json.
Also writes QA contact sheets to docs/art/actor-<id>-qa.png.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "角色" / "角色前后图" / "动画定格图"
OUT = ROOT / "game" / "public" / "assets" / "hongtu" / "actors"
DOCS = ROOT / "docs" / "art"
H, BASELINE = 420, 410
W = 480          # set per actor from its measured safe extents
ANCHOR_X = 240   # feet anchor inside the frame canvas


def components(mask):
    """4-connected components via per-row runs + union-find. Returns (root_image, comps)."""
    h, w = mask.shape
    parent = []
    runs = []
    boxes = []

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    def union(a, b):
        a, b = find(a), find(b)
        if a != b:
            parent[b] = a

    prev = []
    for y in range(h):
        row = mask[y]
        diff = np.diff(np.concatenate(([0], row.view(np.int8), [0])))
        starts = np.where(diff == 1)[0]
        ends = np.where(diff == -1)[0]
        cur = []
        for s, e in zip(starts, ends):
            lab = len(parent)
            parent.append(lab)
            boxes.append([int(s), y, int(e - 1), y])
            runs.append((lab, y, int(s), int(e)))
            cur.append((s, e - 1, lab))
            for ps, pe, pl in prev:
                if ps <= e - 1 and pe >= s:
                    union(lab, pl)
        prev = cur

    root = [find(i) for i in range(len(parent))]
    for i in range(len(boxes)):
        r = root[i]
        if i != r:
            a, b = boxes[r], boxes[i]
            a[0] = min(a[0], b[0]); a[1] = min(a[1], b[1])
            a[2] = max(a[2], b[2]); a[3] = max(a[3], b[3])
    root_img = np.zeros((h, w), dtype=np.int32)
    areas = {}
    for lab, y, s, e in runs:
        r = root[lab]
        root_img[y, s:e] = r
        areas[r] = areas.get(r, 0) + e - s
    comps = [{"root": r, "bbox": boxes[r], "area": areas.get(r, 0)} for r in areas]
    comps.sort(key=lambda c: c["bbox"][0])
    return root_img, comps


def feet_anchor(mask):
    """Median X of the occupied columns in the lowest ~10px: stable feet/root anchor."""
    h = mask.shape[0]
    strip = mask[max(0, h - 11):h]
    xs = np.where(strip)[1]
    return float(np.median(xs)) if len(xs) else mask.shape[1] / 2.0


def extract(root_img, comp, dest):
    x0, y0, x1, y1 = comp["bbox"]
    m = root_img[y0:y1 + 1, x0:x1 + 1] == comp["root"]
    rgba = np.zeros((m.shape[0], m.shape[1], 4), dtype=np.uint8)
    # The source pixels stay untouched, but zero alpha outside this connected character.
    src = SOURCE_RGBA[y0:y1 + 1, x0:x1 + 1]
    rgba[m] = src[m]
    ax = x0 + feet_anchor(m)
    dx = int(round(ANCHOR_X - ax))
    dy = BASELINE - y1 - 1
    assert dx + x0 >= 0 and dx + x1 < W, ("canvas x overflow", comp, dx)
    assert dy + y0 >= 0 and dy + y1 < H, ("canvas y overflow", comp, dy)
    canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    im = Image.fromarray(rgba)
    canvas.paste(im, (dx + x0, dy + y0), im)
    canvas.save(dest, optimize=True)


# actor id, source filename, display name, clip spec
# Clip spec: (band index, [frame indexes from left-to-right major alpha components]).
ACTORS = [
    {
        "id": "ancient_swordsman", "source": "古代战士剑术动作精灵图-1.png", "name": "古代战士",
        "frameWidth": 371, "anchorX": 215,
        "title": "剑术动作精灵 · 原画", "clips": {
            "idle": [(0, [0, 1, 2])],
            "attack": [(1, list(range(8))), (2, list(range(6))), (3, list(range(7)))],
        },
    },
    {
        "id": "ancient_general", "source": "古代战将剑术动画精灵表-2.png", "name": "古代战将",
        "frameWidth": 429, "anchorX": 110,
        "title": "剑术动画精灵 · 原画", "clips": {
            "idle": [(0, [0, 1, 2])],
            "attack": [(1, list(range(6))), (2, list(range(6)))],
        },
    },
    {
        "id": "strategist", "source": "古风谋士羽扇动画精灵图表.png", "name": "古风谋士",
        "frameWidth": 363, "anchorX": 179,
        "title": "羽扇施法 · 原画", "clips": {
            "idle": [(0, [0, 1, 2])],
            # The generated sheet row has one joined component spanning the final two lunges.
            # Use the five clean leading components + the complete clean recovery row.
            "attack": [(1, [0, 1, 2, 3, 4]), (2, list(range(7)))],
        },
    },
    {
        "id": "armored_spearman", "source": "古风铠甲战士武器动画图集.png", "name": "古风铠甲战士",
        "frameWidth": 593, "anchorX": 417,
        "title": "长兵招式 · 原画", "clips": {
            "idle": [(0, [0, 1, 2])],
            "attack": [(1, [0, 1, 2, 3, 4]), (2, list(range(7)))],
        },
    },
    {
        "id": "lantern_guard", "source": "维多利亚灯笼守卫动作图集.png", "name": "维多利亚灯笼守卫",
        "frameWidth": 479, "anchorX": 261,
        "title": "灯笼战技 · 原画", "clips": {
            "idle": [(0, [0, 1, 2])],
            "attack": [(1, list(range(5))), (2, list(range(6)))],
        },
    },
    {
        "id": "anubis", "source": "阿努比斯神灵战斗动画图集.png", "name": "阿努比斯神灵",
        "frameWidth": 432, "anchorX": 157,
        "title": "冥河神灵 · 原画", "clips": {
            # This sheet's top row is a turnaround (front/three-quarter/side/back), not a
            # breathing loop. Use the front frame and a subtle procedural breathing bob.
            "idle": [(0, [0])],
            "attack": [(1, list(range(6)))],
        },
    },
]

SOURCE_RGBA = None


def main():
    global SOURCE_RGBA
    OUT.mkdir(parents=True, exist_ok=True)
    DOCS.mkdir(parents=True, exist_ok=True)
    global W, ANCHOR_X
    manifest = {"version": "1.45.0", "frameHeight": H, "actors": []}

    for spec in ACTORS:
        W, ANCHOR_X = spec["frameWidth"], spec["anchorX"]
        SOURCE_RGBA = np.asarray(Image.open(SRC / spec["source"]).convert("RGBA"))
        alpha = SOURCE_RGBA[:, :, 3] > 40
        band_rows = alpha.sum(axis=1) > 3
        bands = []
        on = False
        for i, v in enumerate(band_rows):
            if v and not on:
                s = i; on = True
            if not v and on:
                bands.append((s, i)); on = False
        if on:
            bands.append((s, len(band_rows)))
        print(spec["id"], "row bands", bands, flush=True)

        actor = {"id": spec["id"], "name": spec["name"], "title": spec["title"], "source": spec["source"],
                 "frameWidth": W, "frameHeight": H, "anchorX": ANCHOR_X, "clips": {}}
        adir = OUT / spec["id"]
        adir.mkdir(parents=True, exist_ok=True)
        qa_frames = []

        for clip, regions in spec["clips"].items():
            frames = []
            for band, indices in regions:
                y0, y1 = bands[band]
                root_img, comps = components(alpha[y0:y1])
                big = [c for c in comps if c["area"] > 2500]
                big.sort(key=lambda c: c["bbox"][0])
                page_root = np.zeros(alpha.shape, dtype=np.int32)
                page_root[y0:y1] = root_img
                for idx in indices:
                    if idx >= len(big):
                        raise RuntimeError(f"{spec['id']} {clip}: band {band} has {len(big)} components, need index {idx}")
                    c = big[idx]
                    x0, y0c, x1, y1c = c["bbox"]
                    c_page = {"root": c["root"], "bbox": [x0, y0c + y0, x1, y1c + y0]}
                    dest = adir / f"{clip}_{len(frames):02d}.png"
                    extract(page_root, c_page, dest)
                    frames.append({"src": f"/assets/hongtu/actors/{spec['id']}/{dest.name}", "file": dest.name})
                    if len(qa_frames) < 12:
                        qa_frames.append(dest)
            actor["clips"][clip] = {
                "frames": frames,
                "fps": 2.6 if clip == "idle" else 13,
                "loop": clip == "idle",
            }
            if clip == "idle" and spec["id"] == "anubis":
                actor["clips"][clip]["bobPx"] = 2.5
                actor["clips"][clip]["loop"] = True

        # QA contact sheet for this actor: idle frames then the first/last attack key poses.
        thumbs = []
        for clip in ("idle", "attack"):
            for i in range(len(actor["clips"][clip]["frames"])):
                if clip == "attack" and i not in (0, 2, 5, 8, 11):
                    continue
                thumbs.append(Image.open(adir / f"{clip}_{i:02d}.png").resize((180, 158), Image.Resampling.LANCZOS).convert("RGBA"))
        qa = Image.new("RGBA", (len(thumbs) * 184 + 8, 204), (10, 25, 22, 255))
        d = ImageDraw.Draw(qa)
        for i, im in enumerate(thumbs):
            qa.alpha_composite(im, (8 + i * 184, 28))
            d.text((8 + i * 184, 3), f"idle/attack sample {i}", fill=(220, 226, 159, 255))
        qa.convert("RGB").save(DOCS / f"actor-{spec['id']}-qa.png")
        manifest["actors"].append(actor)
        print(" ->", spec["id"], {k: len(v["frames"]) for k, v in actor["clips"].items()}, flush=True)

    (OUT / "animations.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
    print("wrote", OUT / "animations.json")
if __name__ == "__main__":
    main()
