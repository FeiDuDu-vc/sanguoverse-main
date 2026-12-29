# Godot editor MCP bundle

A configuration-only DeepSeek Harness bundle that adds one `@deepseek-ai/dsh-mcp-manager/server` row named `godot`.

- Upstream server: https://github.com/Coding-Solo/godot-mcp (MIT, npm `@coding-solo/godot-mcp@0.1.1`)
- Installed server package: `C:\Users\33881\.dsh\mcp-servers\godot-mcp\node_modules\@coding-solo\godot-mcp\build\index.js`
- Local Godot: `D:\Godot_v4.7.2-stable_mono_win64\Godot_v4.7.2-stable_mono_win64_console.exe`
- DSH register: `@deepseek-ai/dsh-mcp-manager/server`, serverName `godot`
- Tool loading: on demand (`mcp__godot__load_tools`)

Install with the DSH `plugin_manager` `install_bundle` action using this directory as the target.
The connector was probed directly over stdio: 14 tools listed, `get_godot_version` returned the installed editor version.
