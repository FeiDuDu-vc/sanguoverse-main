# Audacity audio MCP bundle

A configuration-only DSH bundle adding an on-demand MCP server named `audacity`.

- Upstream: https://github.com/xDarkzx/Audacity-MCP (Apache-2.0), PyPI `audacity-mcp-server==0.1.23`.
- Local runtime: `C:\Users\33881\.dsh\mcp-servers\audacity-mcp\.venv`
- App: Audacity **3.7.9** (64-bit). AudacityMCP supports Audacity 3.x; 4.x is not supported.
- DSH row: `@deepseek-ai/dsh-mcp-manager/server`, `serverName: audacity`, `toolLoading: on-demand`.
- Open Audacity and load audio before calling edit tools; start via the desktop app (or the installed exe).
  The MCP server talks only through Audacity's local `mod-script-pipe` named pipes.

Install/update with `plugin_manager` `action: install_bundle`, target = this absolute directory.
