# 宏图远征 1.46.0 · continuous terrain, hero token, main-city building, hover labels

## 1. Continuous connected overworld (no dark grid)

1.45 still placed a 64×64 `<img>` (or CSS background) inside every tile. A global pixel-button rule in
`style.css` was adding `border:2px` and a dark `box-shadow` to every `<button>`, so the "black lines" were
**not** the map PNG: computed tile style was `border:2px solid rgb(0,0,0)`.
1.46 fixes both levels:

- `style.css`: every global pixel-button selector now excludes `.ht-ow-tile`
  (`button:not(.ht-ow-tile):not(.profile-link)…`). Computed tile border is now `0px`, shadow `none`,
  background transparent.
- New `tools/hongtu-art/generate_hongtu_overworld_maps.py` composes each chapter as **one 1152×768 ground
  PNG** (`game/public/assets/hongtu/overworld/map_0.png`, `map_1.png`, `map_2.png`): base tiles → roads →
  connected mountains. `htMapView` places this single `<img class="ht-ow-ground">` under invisible tile
  hit areas. `htOwTileHtml` no longer emits per-tile `.ht-ow-art` / road images; there are zero 64px
  terrain image boxes, so no gutters or dark seams. Reachable tiles use a soft transparent radial tint
  plus a small lime dot instead of a 2px box outline.
- Mountains: cut from the supplied `复古像素风山岩地形瓦片集.png` by alpha-like brightness mask + connected
  components (29 components; six single-peak variants used). 29 assets in `overworld/mountains/`.
  For contiguous `H` / `X` tiles the peaks are resampled nearest-neighbour and overlaid with about 20 px
  overlap, drawn top-to-bottom so neighbouring hills interlock into one range. `X` variants are darkened
  and desaturated. Roads come from all 16 connection masks; road and terrain no longer repeat a square
  tile around each cell.
- Source sheets saved at `角色/角色前后图/地形图集/`: supplied mountain sheet, two grass reference chips
  and five-terrain reference. Only the mountain sheet is consumed directly as a stamp source; the others
  are kept as art-direction reference. Preview: `docs/art/hongtu-overworld-connected-preview.png`.

## 2. Hero movement uses the hero's own appearance

- `HT_HERO_ACTOR` maps look-matching supplied actors:
  `anubis → anubis`, `wolong → strategist`, `zhudi → ancient_general`, `machao → armored_spearman`,
  `stephenson → lantern_guard`.
  These heroes render a live `canvas.ht-ow-hero-canvas[data-ht-actor]` at the current tile
  (height 96px, idle loop via the existing `HTActorAnim`), so the selected main hero is visible while
  moving. Verified for 朱棣: actor `ancient_general`, 3 idle frames, frame index changes 0→1.
- Other heroes have no supplied actor look and use their own `RL_PIXELCORE.heroArt[hero.artId]` portrait
  as a framed moving token (`ht-ow-hero-face`), never a faction-generic stack. If the renderer has not
  baked hero art yet, the existing faction stack is the last fallback.
- Screenshot: `docs/art/hongtu-overworld-146-hero.png` (hero at central 初潮营地).

## 3. Main-city button + daily construction + barracks gate

- Map right panel now **always** has `♜ 主城 · 营造 / 征募` (`data-ht="town"`). The old guard
  “only when standing on a town tile” was removed from `HTAction` and `htTownView` no longer reads
  the current tile for the town name. Verified: moved hero to (8,7), pressed main city, screen=`town`.
- `run.town = { levels: {...}, builtDay }`, lazily initialized for old saves (`htTownInit`).
  New run starts `主殿 Lv.1`, all others `Lv.0`; inside any day one build **or** upgrade can be made
  (`builtDay !== run.day`), with resource costs paid once. At day+1 the token is 1/1 again.
- Six buildings in `TOWN_BUILDINGS`, levels/costs/effects:

  | key | name | max | immediate effect |
  | --- | --- | ---: | --- |
  | `keep` | 主殿 | 3 | daily gold +400 × level (Lv1 included in 1.46; direct upgrade without entering town tile) |
  | `barracks` | 兵营 | 2 | Lv1 = **hard gate for all Ⅰ-level recruitment**; Lv2 is reserved prerequisite for Ⅱ-level military (see below) |
  | `market` | 市场 | 3 | daily gold +150 × level |
  | `forge` | 军械所 | 2 | hero atk +1 per level (immediate) |
  | `watch` | 城墙 | 2 | hero def +1 per level (immediate) |
  | `tower` | 时砂塔 | 2 | max movement +1 per level (immediate) |

- `htBuildTown(st,key)` handles `data-ht="build"`; `htRefreshToday` adds keep/market income;
  `htBuildTown` mutates `run.heroBonus.atk/def/mp` for forge/watch/tower. Every successfully built
  upgrade is logged to 行军记录 and saved to localStorage.
- **Gating**: before a 兵营 is built, every recruit button is disabled with label `需Ⅰ级兵营`,
  a banner explains the lock, and `htRecruit` also rejects attempts programmatically. After building
  barracks (day1: −300 gold, −8 wood, −6 stone), affordable recruit buttons become `征募 +1`.
  Screenshot: `hongtu-town-146-buildings.png` (locked), `hongtu-town-146-barracks-built.png`.
- UI has six build cards with level pips, cost, effect, daily build token and disabled states.
  On 390px view it is a single column; desktop 3 columns.
- Still not implemented: actual Ⅱ-level units / their upgrade-to-Ⅱ recruitment flow and painted
  isometric castle-interior scene. `兵营 Lv.2` is present only as a prerequisite / max-level stub.
  The current town is the construction + recruit screen, not the full painted HoMM courtyard.

## 4. Special-terrain hover annotation (0.7 s)

- `htOwTileHtml` marks seen site tiles with `data-tip-title` / `data-tip-kind`; their native `title` is
  removed. `htMapView` schedules `htBindMapHover` after render.
- `mouseover` on a seen `.ht-ow-tile.has-site` starts a **700ms** timer. `htSiteHoverHtml` reuses the
  site's function description (mine income, shrine effect, treasure reward, guard army, boss goal,
  town/main-city functions, oasis effect). At 700ms the `.ht-site-tip` is placed above/below and shown;
  moving away hides and cancels it. Hidden fog tiles don't show info. Other terrain tiles keep normal
  native titles.
- Verified in headless: visible=false at 350ms after hover, visible=true at ~850ms, text:
  “时砂绿洲 · 特殊地形 … 首次踏入立即恢复3点行动力；每局一次”; `mouseleave` hides it.
  Screenshot: `docs/art/hongtu-overworld-146-tooltip.png`.
- The earlier 1.46 tests (tooltip for 古道侦察队) showed the guard's army from `htEnemyArmy`; the site
  info comes from the same single `htTileInfoHtml` data path as the right-side panel.

## 5. ComfyUI connection and generated special terrain

See [`docs/COMFYUI-PIXEL-ART.md`](COMFYUI-PIXEL-ART.md). Live summary:
- Local ComfyUI 0.49.0 verified at 127.0.0.1:8188; added `terrain-jobs.json` → `run_comfy.py` uses the API
  `/prompt` → `/history` → output download; both API and UI workflows recorded.
- `terrain-meadow-comfy` (206.7s) produced a pixel-art meadow **island**. Its checkerboard was removed
  (border flood fill + neutral-colour cleanup, keep largest connected component) and it is the live
  `sites/oasis.png` → chapter site `时砂绿洲` at `(9,8)` (added to each CHAPTERS after the 1.45
  scaling; old owVersion=3 maps are migrated in place, owVersion=4). First visit regenerates **+3 mp**
  once per run, via `htVisitSite`. Verified: click from (8,8) → hero (9,8), mp 5→7, site.done=true.
- `terrain-grass-seamless` (401.8s) returned a house/garden rather than a tileable ground. It is kept
  only as a calibration sample. **No non-seamless AI image was claimed as the ground tile.** The
  seamless ground is the deterministic composite in §1. `docs/art/hongtu-comfy-meadow-island.png`
  is the actual ComfyUI-derived oasis asset preview.

## Verification (1.46.0 fresh guest, headless Edge 1280×1000 and 390×844)

- Version 1.46.0; catalog + all `?v=1.46.0`; one continuous `map_0.png` loaded, naturalWidth 1152,
  216 tile hit areas, old `.ht-ow-art` count 0, 0 broken images, docW=1280.
- Computed tile border `0px none`, shadow `none`, background transparent; hero token
  `canvas.ht-ow-hero-canvas`, data-ht-actor=`ancient_general`, 3 idle frames loaded, index 0→1 after
  500ms; fallback portrait class absent.
- Hover: 350ms invisible → 850ms visible (oasis special terrain text), leave→hidden.
- Oasis: click (9,8) → hero (9,8), mp 5→7, done=true, log +3; main-city button on a non-town tile opens
  `screen=town`; 6 building cards; initially 7/7 recruit buttons disabled with `需Ⅰ级兵营`.
- Build barracks: levels.barracks 0→1, builtDay=1, resources gold 2000→1700, wood 20→12, stone 20→14;
  only 1/7 recruit buttons stays disabled (for cost), label `征募 +1`; all six build buttons become
  disabled (daily token spent).
- Recruit 斥候: count 8→9, gold 1700→1555. End day: day1→2, gold 1555→3955
  (2000 base + 400 keep Lv1), builtDay=1, main-city token visible again 1/1.
- 390px: docW=390, map ground 1152, no broken images, docH=1584 on map.
- No JS exception or console error; old 78 engine tests pass separately.
