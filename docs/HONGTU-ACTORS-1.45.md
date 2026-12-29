# 宏图远征 1.45.0 · 角色待机 / 攻击动画

This phase implements the first priority from the supplied castle/animation brief:
**idle and attack animation for the six supplied characters**. The castle-interior modules,
building prerequisites and barracks recruitment gating are deliberately **not** implemented yet.

## Source sheets (unchanged originals)

Originals remain at [`角色/角色前后图/动画定格图/`](../角色/角色前后图/动画定格图). They are 1536×1024
RGBA sheets with transparent backgrounds and uneven AI-generated column spacing (some swords,
smoke and cloth touch or overlap adjacent columns). No original file was modified or overwritten.

| Actor id | Display name | Source sheet | Idle frames | Attack frames |
| --- | --- | --- | ---: | ---: |
| `anubis` | 阿努比斯神灵 | 阿努比斯神灵战斗动画图集.png | 1 + breath bob | 6 |
| `ancient_general` | 古代战将 | 古代战将剑术动画精灵表-2.png | 3 | 12 |
| `ancient_swordsman` | 古代战士 | 古代战士剑术动作精灵图-1.png | 3 | 21 |
| `armored_spearman` | 古风铠甲战士 | 古风铠甲战士武器动画图集.png | 3 | 12 |
| `strategist` | 古风谋士 | 古风谋士羽扇动画精灵图表.png | 3 | 12 |
| `lantern_guard` | 维多利亚灯笼守卫 | 维多利亚灯笼守卫动作图集.png | 3 | 11 |

Total **90 frames = 16 idle + 74 attack** in `game/public/assets/hongtu/actors/<id>/idle_XX.png` and
`attack_XX.png`, plus `animations.json`.

## How the frames were cut — not a fixed grid

[`tools/hongtu-art/build_actor_animations.py`](../tools/hongtu-art/build_actor_animations.py) uses
alpha run-length **4-connected components** (Pillow + NumPy; no external model):
1. Find row bands from alpha occupancy.
2. Find connected character components inside each band (a component may be larger than the
   nominal evenly spaced column because of a sword/smoke plume).
3. Choose the clean idle-sequence components from the top row and the clean action/recovery
   sequences from the lower rows. For the strategist/spearman generated rows where the final two
   poses fuse into one connected blob, the fused blob is skipped; the five clean lead frames and
   the full clean recovery row are used.
4. Take the isolated component's pixels only, align on the median X of the lowest ~11px (feet
   anchor), and paste on a per-actor transparent canvas (420px high; widths 363–593px), so the
   feet stay planted as the sword/spear/fan extends.
5. Keep the finished frame at source resolution (no upscale), with alpha untouched.

Review sheets (static contact sheets from the generated frames) are in
[`docs/art/actor-*-qa.png`](art/actor-anubis-qa.png). They are QA only; the app uses the per-frame
PNGs.

## Runtime player — HTActorAnim

[`game/public/js/hongtu-actors.js`](../game/public/js/hongtu-actors.js) adds `window.HTActorAnim`:

- `scan(document)` fetches `animations.json`, mounts every `canvas[data-ht-actor]`, and binds the
  attack buttons in the gallery.
- Time-based `requestAnimationFrame` drawing to `<canvas>` (not CSS animation durations, which can
  collapse to 0.001s in reduced-motion/headless desktops).
- **Idle** loops at each actor's fps. The Anubis front sheet is a turnaround, not a breathing loop;
  it uses one front frame plus an optional ±2.5px sine bob — never a 180° spin as "idle".
- **Attack** is a one-shot clip: all frames play, then it automatically returns to idle.
  `HTActorAnim.play(id)` restarts one actor; `playAll()` starts all six.
- The canvas is transparent; CSS supplies the stage, soft floor glow and drop shadow. No text
  or watermark exists in the animation PNGs.

## Where to see it

Open **宏图远征 → 择将页 →「角色动作 · 待机 / 攻击」**. The gallery (new `actors` screen) has six
cards showing a live idle loop and a gold **「⚔ 攻击」** button per card, plus **「全员攻击试演」**.
Every entry is handled by the existing HT state/event system (`HT_ACTION` branches `actor-gallery`,
`actor-back`, `actor-attack-all`).

From a battle page use the new **「主将动作 · 试演」** button in the action row. Back returns to the
exact battle (`screen=actors` → `actor-back` → `battle` with the live battle state intact).
The actor canvas is a web-phase feature; the Unity bridge data/map was not changed in 1.45.0.

## Verification (1.45.0)

- Fresh headless Edge guest: select page has one gallery button; opens `screen=actors`, 6 cards,
  6 configured canvases. Read-back from each 2D canvas has >21,000 non-transparent pixels.
- Manifest loads `actors:6`, `frames:90`, `error:null`. Idle frame index changed 1→0 within 0.5s.
- Clicking `ancient_swordsman` attack: `clipName=attack`, card gets `is-attacking`; after duration
  clip returns to `idle`. Idle saw mid-attack screenshot in `docs/art/hongtu-actors-attack-preview.png`.
- 「全员攻击试演」: all six clip names become `attack`, then all return to `idle`.
- From battle: `.ht-battle-actions [data-ht="actor-gallery"]` exists; open actors, press back
  returns to `screen=battle` with `.ht-battle-screen` and battle state still present.
- 1280 desktop: 3-column gallery docW=1280/docH=1230; 390 mobile: 1-column 374px grid,
  docW=390/docH=3073, all canvases have frames, 0 broken.
- No JS exception or console error. JS `node --check` passes for `hongtu.js` and `hongtu-actors.js`.

Screenshots: [`hongtu-actors-gallery.png`](art/hongtu-actors-gallery.png) and
[`hongtu-actors-gallery-mobile.png`](art/hongtu-actors-gallery-mobile.png).

## Regenerate

```powershell
& 'C:\Users\33881\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe' `
  'D:\跨时空三国杀\tools\hongtu-art\build_actor_animations.py'
```

The generator rewrites only `game/public/assets/hongtu/actors/**` and the `docs/art/actor-*-qa.png`
contact sheets. Source PNGs are read-only inputs.

## Not done yet (next phase)

- Castle interior screen/modules from the brief: keep, barracks tiers, resource buildings,
  market, armory, altar, walls, garrison, stationed hero, info panel.
- Hard gate: tier-I / tier-II barracks must be unlocked and built before corresponding recruits
  are available; locked recruit buttons disabled and cannot spend gold. Wild nests only yield tier-I.
- Those rule changes were not started in this pass, so the current web town still follows the
  previous 1.44 recruit rules.
