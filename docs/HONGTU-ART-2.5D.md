# 宏图远征 · 2.5D 16-bit pixel-art pass (1.43 foundation)

> **1.44.0 supersedes the map layer described here.** The 1.43 hex top-face assets are kept as the
> battle-era foundation, but the live overworld is now the 18×12 rectangular HoMM-style adventure
> map with fog and a hero-centred following camera. See [the 1.44 overworld notes](HONGTU-OVERWORLD-1.44.md).
> This document remains as the record of the 1.43 site/stack/hero art pass.

This pass updates the 宏图远征 board from flat CSS hex tiles to original 2.5D pixel-art assets.
No reference image from `魔法门/` is copied or embedded; the artwork is drawn by the bundled
generator at [`tools/hongtu-art/generate_hongtu_art.py`](../tools/hongtu-art/generate_hongtu_art.py).

## Prompt-to-art mapping

| Requested idea | What was generated |
| --- | --- |
| oblique 45° three-quarter top-down, raised readable silhouette | pointy hex top face + visible teal side wall + top-left lit edges (43×48 logical pixels, 2× nearest upscale to 86×96) |
| retro chunky pixels / hard dark outline / limited neon palette | hard cyan-teal outlines, teal + chartreuse ramp, magenta-pink only for accents/rims, no anti-aliased edges |
| dithered shadows | deterministic checker dithering on tile lower-right faces and a right-down offset dithered shadow under each unit stack |
| mixed terrain board | seven generated tiles: plain, forest, hill, sand, reef water, **steam rail**, **floating time ruins**; chapter 1 includes all seven |
| faction buildings / flags / resource nodes / obstacles | generated town variants (5 faction banners), gold/wood/stone/gem/alchemy mine icons, shrine, treasure, enemy banner, artifact, boss gate |
| empty troop slots on the grid | `slot_empty.png` hex socket; the battle view now renders seven slots per side with occupied ones as hero+soldier stacks and the rest as dashed empty troops |
| hero and soldiers grouped as one raised stack | 35 tier-specific `stack_<faction>_<tier>.png` plus `hero_<faction>.png`; hero at front-left, rear rank-and-file soldiers, top-left highlight, dark outline |
| top-left 45° consistent light + cast pixel shadow | all highlights live on the upper/left edges, dithered shadow offset down-right in dark teal (not pure black) |
| soft ambient light, teal-green/chartreuse with magenta | board backdrop `board_bg.png`: dark teal-green gradient, chartreuse dithers, magenta coral/flecks, plus the tile sites |
| no text, no watermark | no text is baked into any PNG; all Chinese labels remain HTML overlays (and the Unity bridge uses live OnGUI text, not generated art) |

## Assets

Generated output lives in [`game/public/assets/hongtu/`](../game/public/assets/hongtu):

- `tiles/{plain,forest,hill,sand,water,rail,rift}.png` — 86×96
- `sites/{town_<faction>,mine_<resource>,shrine,treasure,enemy,slot_empty,artifact_<0..2>,boss_<0..2>}.png` — 32×32
- `stacks/{<faction>_<0..6>,hero_<faction>}.png` — 64×64
- `board_bg.png` — 852×460 dithered board backdrop
- `hongtu-data.json`, `hongtu-chapters.json` — data exported for Unity

A quick review sheet is kept at:

- [`docs/art/hongtu-tiles-preview.png`](art/hongtu-tiles-preview.png)
- [`docs/art/hongtu-sites-preview.png`](art/hongtu-sites-preview.png)
- [`docs/art/hongtu-stacks-preview.png`](art/hongtu-stacks-preview.png)

## Web wiring (1.43.0 — historical; 1.44 overworld replaces the map wiring)

- Each tile button gets `--ht-tile-art:url('/assets/hongtu/tiles/<terrain>.png')`; art is clipped by the existing hex shape.
- The old flat site glyph is replaced by generated `.ht-site-art` images.
- The map hero pin uses the generated `hero_<faction>.png` stack.
- Town recruit cards use `stack_<faction>_<tier>.png` in the unit emblem slot.
- Battle stacks use the generated group art; missing stacks render the empty hex `slot_empty.png`.
- The board backdrop is `board_bg.png`; new terrain codes `R` (steam rail) and `V` (floating time ruin) are in all chapter terrain rows; chapter 1 uses all seven terrains.
- `TERRAIN` legend is generated from the data so rail and ruins show beside the old types.

## Regenerate

```powershell
& 'C:\Users\33881\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe' `
  'D:\跨时空三国杀\tools\hongtu-art\generate_hongtu_art.py'
```

Then copy `game/public/assets/hongtu/**` into `unity/HongtuExpedition/Assets/Resources/Hongtu/**`
(the Unity copy is committed in place). The generator uses Pillow only, deterministic seeds for
terrain detail and hard pixel drawing; it does not call an image-generation API.
