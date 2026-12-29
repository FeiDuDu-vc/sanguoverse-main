# Audacity audio MCP · AudacityMCP

This bundle connects local Audacity 3.x to DeepSeek Harness through the open-source
[AudacityMCP](https://github.com/xDarkzx/Audacity-MCP) MCP server (`audacity-mcp-server==0.1.23`).

## Runtime

- Audacity 3.7.9 installed separately from the official Audacity GitHub release (64-bit installer).
- Isolated venv: `C:\Users\33881\.dsh\mcp-servers\audacity-mcp\.venv`
- Server command: `...\.venv\Scripts\audacity-mcp.exe` (stdio)
- Transport to app: Audacity `mod-script-pipe` named pipes. Audacity must be running and
  Preferences → Modules → mod-script-pipe enabled.
- MCP entry: `serverName: audacity`, on-demand tools. After opening Audacity and loading audio,
  call `mcp__audacity__load_tools`.

The server exposes audio editing, effects, track, selection/transport, project import/export and
cleanup/mastering pipeline tools. Operations affect the open Audacity project; export files before
destructive edits when needed. Transcription dependencies are installed but optional model weights
may download on first use.

Audacity 4.x is explicitly unsupported by upstream AudacityMCP 0.1.23; this integration pins 3.7.9.
Audacity's scripting module is a local named-pipe interface, so the app and DSH should run as the same
Windows user.

## Verified

The server starts in its isolated venv and tools are registered through the DSH MCP manager after
install; an actual Audacity pipe round-trip is recorded in the project integration report.
