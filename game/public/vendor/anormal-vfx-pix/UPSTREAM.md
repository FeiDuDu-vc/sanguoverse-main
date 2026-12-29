# Anormal VFX Pix — vendored pixel VFX SDK

- Upstream: <https://github.com/AlanUncommon/anormal-vfx-pix>
- Author / copyright: `anormalmath` / AlanUncommon and contributors
- License: MIT — see [LICENSE](LICENSE). Third-party references and notices are kept in [NOTICE.md](NOTICE.md).
- Acquisition: GitHub `main` branch ZIP via codeload, downloaded 2026-12-22.
- Archive SHA-256: `5543757439BEA20FB76F4CF30D9C8B6A792F21993B1AF99DFF408D0A6DC1F798`.
- Vendored subtree: upstream `vfx-studio/sdk/**` (313 files, byte-identical to the archive).
  It contains the zero-runtime-dependency four-layer pixel VFX engine, built-in
  assets, reference cards, templates, procedural audio and the official CLI.
- Also kept here: original `LICENSE`, `NOTICE.md`, and README as `README.upstream.md`.
- Not copied here: the VFX Studio Electron/React UI, its build dependencies and
  the AI generation host. The game only uses the SDK and its rendered output.

## Runtime use in 时隙尖塔

`game/public/js/rl-anormal-vfx.js` is a small canvas-2D player for this SDK's
official template output. It loads `game/public/assets/vfx/anormal/manifest.json`
and horizontal PNG strips (`<effect>/front.png`, `<effect>/back.png`).

Those strips were generated offline from the vendored templates with the
repository's own zero-dependency CLI:

```text
node vfx-studio/sdk/cli/vfx.mjs render vfx-studio/sdk/templates/<template>.vfx.json <outDir>
```

All 15 2D templates are baked (15 front/back pairs + metadata, 128×128 per
frame, 20–41 frames, 24 fps). The original `.vfx.json` templates stay under
`sdk/templates/` for future re-baking or use by the studio.

## Combat mapping (1.37.0)

- attack cards: 月牙挥砍 (light) / 烈焰斩 (cost ≥ 2), then 受击爆点
- special attacks: 智识弹 → 奥术追踪弹; 冥风 → 重力坍缩;
  王权打击 / 静墟一击 → 圣光裁决激光; 铆钉炮击 → 雷击火花
- defend cards: 圣光护盾 on the hero
- skill / resource cards: 虚空聚能 on the hero
- enemy hit on hero: 受击爆点; heavy hits → 雷击火花; boss → 重力坍缩;
  non-damage enemy actions → 虚空聚能

The canvas overlays use `pointer-events:none`, stay below targeting / tooltip
layers, and respect `prefers-reduced-motion` with a short static peak frame.
