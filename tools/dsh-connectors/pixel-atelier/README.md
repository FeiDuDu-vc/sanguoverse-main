# Pixel Atelier DSH panel bundle

Wraps the official DSH client plugin from https://github.com/jinxingtaire/pixel-atelier (commit 15d199f68e6657af0873b3c950525c4bf28eed6f, MIT)
as a locally installable DSH bundle.

- Upstream snapshot: `D:\跨时空三国杀\tools\pixel-atelier\pixel-atelier-main\` (zip SHA-256 A96024D137B4F390BF4F24B05B6D4FAB717FB4419E2AE80F0B8A8C2BC7E5FCA9).
- Local workbench server (run separately): `python bridge/server.py --port 8898` from that snapshot. It uses only Pillow>=10,<12.
- Official client files `index.js` and `client.js` are preserved from upstream; client registers `main` and `sidebar.panellist` slots at key `pixel-atelier`.
- Bundle adds `dsh.bundle.patch` + this metadata so plugin_manager can install it in the current desktop profile.

The sidebar item「像素角色工作台」opens the workbench in a main iframe. The server must be running on
127.0.0.1:8898 (loopback only; the workbench uses an HttpOnly SameSite token cookie).

Working data lives under `tools/pixel-atelier/pixel-atelier-main/work/` (projects, references, exports).
Generation requires a logged-in Codex CLI per upstream; editing, importing, playback and export work locally.
