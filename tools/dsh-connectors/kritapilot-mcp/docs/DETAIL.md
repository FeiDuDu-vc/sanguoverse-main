# Krita canvas MCP · KritaPilot

This bundle connects a live Krita 5.3.5 canvas to DeepSeek Harness via the open-source
[KritaPilot](https://github.com/jowinjohnchemban/kritapilot) MCP server and in-Krita plugin.

## Runtime

- Krita 5.3.5 `C:\Program Files\Krita (x64)\bin\krita.exe`
- Isolated venv: `C:\Users\33881\.dsh\mcp-servers\kritapilot\.venv`
- Server command: `...\.venv\Scripts\kritapilot.exe --transport stdio`
- Plugin: 1.0.20 installed with `kritapilot install`, enabled for Krita; it creates the loopback
  token `C:\Users\33881\.kritapilot\token` when Krita starts.
- MCP entry: `serverName: krita`, on-demand tools. Start Krita, then call `mcp__krita__load_tools`.

## Use

The KritaPilot server exposes canvas/document, layer, painting, selection, filter, animation and export
tools, plus `create_artwork` and other higher-level helpers. The bridge is localhost-only with a token;
the file workspace defaults to `C:\Users\33881\KritaMCP`.

The separate KritaPilot in-app AI Chat is not required for the MCP connection. No cloud provider needs
to be configured to use local painting tools. Start simple: `krita_status`, then create/open a document
and use `canvas_snapshot` to inspect the result before complex edits.

## Verified

- `kritapilot --version` → 1.0.20 (build 20261121-8a72d0b).
- Plugin installed + enabled; after Krita startup, `kritapilot status` reported Krita 5.3.5 and token present.
- MCP tool registry verification is recorded in the project integration report.
