# Godot editor MCP

Connects the locally installed Godot 4.7.2 editor to DeepSeek Harness using the open-source
[`Coding-Solo/godot-mcp`](https://github.com/Coding-Solo/godot-mcp) server
(`@coding-solo/godot-mcp` 0.1.1, MIT).

## What is installed

- Server: `C:\Users\33881\.dsh\mcp-servers\godot-mcp\node_modules\@coding-solo\godot-mcp\build\index.js`
- Runtime: the DSH bundled Node.js 24.
- Godot: `D:\Godot_v4.7.2-stable_mono_win64\Godot_v4.7.2-stable_mono_win64_console.exe` (4.7.2 stable mono).
- Registered as MCP server `godot` through `@deepseek-ai/dsh-mcp-manager/server`, with `toolLoading: on-demand`.

## Tools

The server advertises 14 tools: `launch_editor`, `run_project`, `get_debug_output`, `stop_project`,
`get_godot_version`, `list_projects`, `get_project_info`, `create_scene`, `add_node`, `load_sprite`,
`export_mesh_library`, `save_scene`, `get_uid`, `update_project_uids`.

Because tools are on demand, call `mcp__godot__load_tools` once, then use the `mcp__godot__*` tools.
`get_godot_version` was verified to return `4.7.2.stable.mono.official.ed1daf0bf`.

## Scope

This connector drives local Godot projects only. It is independent of the web-based「时隙尖塔」game;
none of the web game's files were moved into Godot. Project-specific operations need a project path
containing `project.godot`. Some tools launch editor or game processes and should be used deliberately.
