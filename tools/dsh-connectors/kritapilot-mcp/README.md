# Krita canvas MCP bundle (KritaPilot)

A configuration-only DSH bundle adding an on-demand MCP server named `krita`.

- Upstream: https://github.com/jowinjohnchemban/kritapilot (MIT), PyPI `kritapilot==1.0.20`.
- Local runtime: `C:\Users\33881\.dsh\mcp-servers\kritapilot\.venv`
- App: Krita 5.3.5 (winget `KDE.Krita`), installed under `C:\Program Files\Krita (x64)`.
- Plugin: KritaPilot 1.0.20 installed into `C:\Users\33881\AppData\Roaming\krita\pykrita\kritapilot_plugin` and enabled in Krita.
- DSH row: `@deepseek-ai/dsh-mcp-manager/server`, `serverName: krita`, `toolLoading: on-demand`.
- Launch Krita first; the plugin creates `C:\Users\33881\.kritapilot\token` and the loopback bridge.
  Then load `mcp__krita__load_tools` and use `mcp__krita__*` tools.

Install/update with `plugin_manager` `action: install_bundle`, target = this absolute directory.
