# PixelCore upstream

This folder vendors the official **xikhar/pixelcore** WebGL2 engine, downloaded directly from GitHub on 2026-12-22.

- Repository: https://github.com/xikhar/pixelcore
- Default branch: `main`
- Tree SHA pinned for this copy: `8c77ab403d5a7bcc9e23e34b65d0e24f82d043ac`
- Fetched paths: `skills/pixelcore/assets/engine/**` → `engine/**`
- Files: 146; every file's byte length was checked against the GitHub tree.
- Upstream package metadata: Skill version 0.3.0 (per its SKILL.md).
- License: MIT. The upstream `LICENSE` is copied next to this note.
- Entry: `engine/pixelcore.js` (zero-dependency ES modules; WebGL2 + Web Audio).

The vendored engine files are unmodified. The 时隙尖塔 integration lives in
`game/public/js/rl-pixelcore.js`, with UI slots and styles in `roguelike.js` / `roguelike.css`.
