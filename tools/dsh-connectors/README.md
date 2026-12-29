# DSH game-dev MCP connectors

These are local DeepSeek Harness bundle sources installed through `plugin_manager`'s `install_bundle`.
They do not change the web game in `game/`.

## Installed and verified

### Godot editor MCP — connected

- Bundle source: `godot-mcp/` (`@local/dsh-godot-mcp`)
- Upstream: https://github.com/Coding-Solo/godot-mcp, npm `@coding-solo/godot-mcp@0.1.1`, MIT
- Server package installed at `C:\Users\33881\.dsh\mcp-servers\godot-mcp\node_modules\@coding-solo\godot-mcp\build\index.js`
- Existing editor: `D:\Godot_v4.7.2-stable_mono_win64\Godot_v4.7.2-stable_mono_win64_console.exe`
- DSH entry: `@deepseek-ai/dsh-mcp-manager/server`, serverName `godot`, tools on demand.
- Verified in the live DSH tool registry: loaded `mcp__godot__get_godot_version`, `mcp__godot__list_projects`, `mcp__godot__get_project_info`; they returned 4.7.2 stable mono, the `SaltFire` project, and its scene/script/asset counts.
- 14 upstream tools are catalogued; only the three read-only probes above were called. Editor/game launch tools were not invoked.

## Added, waiting for account action

### GamRef hosted MCP — installed, waiting for OAuth / GamRef Pro

- Bundle source: `gamref-mcp/` (`@local/dsh-gamref-mcp`)
- Endpoint: `https://gamref.com/api/mcp` (official hosted MCP, Streamable HTTP)
- OAuth: dynamic client registration + PKCE, scopes `mcp`, credential key `mcp-client/gamref`.
- DSH entry: managed server row `gamref` with on-demand tools; helper row `gamref-oauth-helper` starts and watches DSH's explicit authorization.
- The OAuth discovery documents were confirmed live; DSH created a client and reached `waiting-browser` with an authorization URL. DSH reports the server as disconnected until the account owner approves the browser OAuth.
- GamRef's own MCP page states remote MCP is a **Pro** feature and OAuth is completed in a browser. Without that plan and approval, the server stays in `waiting-authorization` and no GamRef tools are available.
- Current status and authorization URL (no access tokens): `C:\Users\33881\.dsh\mcp-servers\gamref-auth-state.json`.

### Talos Engine / argus-hub — launcher installed, engine login not completed

- Official source: https://talosengine.ai/start/ and https://docs.talosengine.ai/latest/
- Installed the official Windows launcher MSI from `downloads.talosengine.ai/launcher/ArgusLauncherSetup-1.0.17.msi`; download SHA-256 and size matched `latest.json`.
- Launcher path: `C:\Users\33881\AppData\Local\Argus\launcher\argus-hub.exe`
- Device login was started with `--login`, but the invite-gated sign-in was not completed by user choice (no invite). The code expired; nothing was approved.
- Therefore the Talos engine itself is not installed, no Talos project exists and its `argus-agent` MCP server is not connected to DSH. An invited account must sign in first; after that the official flow is `argus-hub --install --json`, `--install-sample`, then `--connect-ai <project> --for other` (or wire the `--mcp-agent <project>` stdio command into DSH).
- The 6.4 MB MSI remains in `C:\Users\33881\Downloads\ArgusLauncherSetup-1.0.17.msi`.

### Krita canvas MCP (KritaPilot) — connected

- Bundle source: `kritapilot-mcp/` (`@local/dsh-kritapilot-mcp`).
- Upstream: https://github.com/jowinjohnchemban/kritapilot (MIT), PyPI `kritapilot==1.0.20`.
- App: Krita 5.3.5 `C:\Program Files\Krita (x64)\bin\krita.exe` (winget KDE.Krita 5.3.5.0).
- Runtime: isolated venv `C:\Users\33881\.dsh\mcp-servers\kritapilot\.venv`, server command `kritapilot.exe --transport stdio`.
- Plugin: 1.0.20 installed into `C:\Users\33881\AppData\Roaming\krita\pykrita\kritapilot_plugin` and enabled in Krita's config.
- DSH entry: `@deepseek-ai/dsh-mcp-manager/server`, serverName `krita`, on-demand tools.
- Verified live: `mcp__krita__krita_status` → Krita 5.3.5 (git 1706bc8), bridge 1.0.20 build 20261121-8a72d0b, workspace `C:\Users\33881\KritaMCP`.
  Created a 128×72 doc, drew 3 shapes, exported `dsh_krita_connection_check.png` (555 bytes), closed the doc. 7 tools loaded; the server advertises 100+ canvas tools.

### Audacity audio MCP — connected

- Bundle source: `audacity-mcp/` (`@local/dsh-audacity-mcp`).
- Upstream: https://github.com/xDarkzx/Audacity-MCP (Apache-2.0), PyPI `audacity-mcp-server==0.1.23`.
- App: Audacity **3.7.9** (64-bit) at `C:\Program Files\Audacity\Audacity.exe`; Audacity 4.x is not supported by upstream AudacityMCP.
- Runtime: isolated venv `C:\Users\33881\.dsh\mcp-servers\audacity-mcp\.venv`, server command `audacity-mcp.exe` stdio.
- `mod-script-pipe=1` under `[Module]` in `C:\Users\33881\AppData\Roaming\audacity\audacity.cfg`.
- DSH entry: `@deepseek-ai/dsh-mcp-manager/server`, serverName `audacity`, on-demand tools.
- Verified live through named pipe: `mcp__audacity__project_get_info` (Tracks) returned `success:true` / `[  ]`; `get_default_export_folder` returned `C:\Users\33881\Music`. Audacity is open with no audio loaded.

### Pixel Atelier (jinxingtaire/pixel-atelier) — DSH panel installed, workbench running

- Source snapshot: https://github.com/jinxingtaire/pixel-atelier commit `15d199f68e6657af0873b3c950525c4bf28eed6f` (MIT), downloaded zip SHA-256 `A96024D137B4F390BF4F24B05B6D4FAB717FB4419E2AE80F0B8A8C2BC7E5FCA9`, extracted at `tools/pixel-atelier/pixel-atelier-main`.
- Bundle `tools/dsh-connectors/pixel-atelier` wraps the repo's official DSH client plugin (`index.js` + `client.js` unchanged) in a bundle manifest; package name `dsh-pixel-atelier`.
- DSH registration verified via live slots: main key `pixel-atelier` occupant active; `sidebar.panellist` entry `pixel-atelier` order450 active (label 像素角色工作台).
- Server: official `bridge/server.py --port 8898` running on loopback via dedicated venv with Pillow 11.3.0; `/health` → `{service:'pixel-codex-bridge',ready:true,generation_verified:false}`; authenticated `/projects` returned 0 projects.
- Official panel opens its iframe at `http://<host>:8898/`. Generation of new sprites still needs logged-in Codex CLI per upstream; sample/edit/import/export are local. `generation_verified:false` only means no generated task has completed in this fresh work folder.
- Server log: `tools/pixel-atelier/pixel-atelier-main/work/workbench-server.out.log`; the workbench process is intentionally loopback-only.

## Unchanged game verification

The web game is now version 1.51.0; the original playable 1.32.0 flow is still intact.
Its live validation and 78 engine tests are re-run after adding these connectors; see the final task report.
