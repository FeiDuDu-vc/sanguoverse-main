# 1.51.0 · 创意工具接入：Krita MCP、Audacity MCP、Pixel Atelier DSH 面板

这一轮不动网页卡牌逻辑，接入三个本地创作环境；默认只监听回环地址、应用和 DSH 运行于同一 Windows 用户。
工作区下的 bundle 在 `tools/dsh-connectors/`，用 `plugin_manager install_bundle` 安装到 `desktop` profile。

## 1. Krita 5.3.5 + KritaPilot 1.0.20 — MCP connected

- 应用：winget `KDE.Krita 5.3.5.0` → `C:\Program Files\Krita (x64)\bin\krita.exe`（文件版本 5.3.5 git 1706bc8）。
- 上游：https://github.com/jowinjohnchemban/kritapilot · MIT · PyPI `kritapilot==1.0.20`。
- 独立 venv：`C:\Users\33881\.dsh\mcp-servers\kritapilot\.venv`（bundled Python 3.12，Tsinghua mirror 完成下载；PyPI 大包被网络反复截断，改用镜像）。
- `kritapilot install`：把 `kritapilot_plugin` 和 `.desktop` 安装到 `C:\Users\33881\AppData\Roaming\krita\pykrita\`，写入 Krita 启用设置。
  首次启动 Krita 生成资源目录，关闭后再安装插件，然后再启动 Krita。Krita 启动后生成 `C:\Users\33881\.kritapilot\token`。
- DSH bundle：`tools/dsh-connectors/kritapilot-mcp` (`@local/dsh-kritapilot-mcp`)；
  row `mcp-server-krita` → `@deepseek-ai/dsh-mcp-manager/server`，serverName **krita**，transport stdio，
  command `...\kritapilot.exe --transport stdio`，toolLoading on-demand，timeout 300s。
- plugin_manager 结果 `application: applied`, enabled true, warnings []。
- 实测：动态加载 `mcp__krita__krita_status` 返回
  `krita_version:"5.3.5 (git 1706bc8)"`, `bridge_version:"1.0.20"`, `bridge_build:"20261121-8a72d0b"`,
  workspace `C:\Users\33881\KritaMCP`, documents[]。随后 `document_new` 128×72、`draw_shapes` 画3个矩形、
  `export_image` 成功写 `C:\Users\33881\KritaMCP\dsh_krita_connection_check.png`（555字节）、`document_close` 关闭（不保存）。
  这说明读状态和真实画布写路径都已通过 MCP 打通。按需可加载 100+ KritaPilot 工具（图层/画笔/选区/滤镜/动画/导出等）。
- 当前 Krita 进程保留运行，以便下一会话直接调 MCP。若重启电脑：先启动 Krita，MCP server 由 DSH 按需自动启动。

## 2. Audacity 3.7.9 + AudacityMCP 0.1.23 — MCP connected

- 上游：https://github.com/xDarkzx/Audacity-MCP · Apache-2.0 · PyPI `audacity-mcp-server==0.1.23`。
  上游明确只支持 Audacity **3.x**，4.x 不支持；因此没有装 winget 的 4.0.2，而是装 3.7.9。
- winget 的 3.7.9 下载在 GitHub 大文件 CDN 上停滞（临时文件0字节），改为官方 release asset 的 SHA-256：
  `e3096847ac4270d304e9b112d153642a72b66b42e13f83a32f06eecfb4ce7e48`（19,943,880字节），
  用 39 个 HTTP Range 分片并行/重试下载后用 Python sha256 核对通过，再 `/VERYSILENT /NORESTART` 安装。
  安装器留在 `tools/audacity-3.7.9-setup.exe`（已核对）。
- 应用：`C:\Program Files\Audacity\Audacity.exe`，DisplayVersion **3.7.9**。
- 第一次启动生成 `C:\Users\33881\AppData\Roaming\audacity\audacity.cfg`。关闭后把 `[Module] mod-script-pipe=4` 改成 `1`，重启；
  这是 Audacity 的本地命名管道脚本接口（loopback/本机用户 only）。
- 独立 venv：`C:\Users\33881\.dsh\mcp-servers\audacity-mcp\.venv`，PyPI via Tsinghua mirror，含 mcp 1.30、faster-whisper 等。
- DSH bundle：`tools/dsh-connectors/audacity-mcp` (`@local/dsh-audacity-mcp`)；
  row `mcp-server-audacity` → mcp-manager/server，serverName **audacity**，stdio command `...\audacity-mcp.exe`，on-demand tools。
  plugin_manager 结果 applied/enabled true/warnings[]。
- 实测动态加载并调用 `mcp__audacity__project_get_info(info_type="Tracks")` 返回 `success:true, raw:"[  ]"`；
  `mcp__audacity__get_default_export_folder` 返回 `C:\Users\33881\Music`。证明 DSH → MCP → mod-script-pipe → Audacity 已通。
  144 个音频工具按需加载；当前没有装载用户音频，未做破坏性编辑。
- 当前 Audacity 进程保留运行。重启电脑后重新打开 Audacity，确认 Preferences→Modules 的 mod-script-pipe Enabled（cfg已设）。
- 注意：AudacityMCP 的 whisper 转录是可选模型下载；本轮没有触发模型下载。

## 3. jinxingtaire/pixel-atelier — official DSH panel installed + local workbench running

- 源：https://github.com/jinxingtaire/pixel-atelier，commit **15d199f68e6657af0873b3c950525c4bf28eed6f**（初始发布，MIT）。
  下载 main zip（666,556字节）SHA-256 = A96024D137B4F390BF4F24B05B6D4FAB717FB4419E2AE80F0B8A8C2BC7E5FCA9；
  解压于 `tools/pixel-atelier/pixel-atelier-main/`。
- 专用 venv：`tools/pixel-atelier/pixel-atelier-main/.venv`，Pillow **11.3.0**（requirements: >=10,<12；系统 Python 的12.3不满足，所以不用）。
- 本地工作台：`python bridge/server.py --port 8898`，PID 13924，日志在源目录 `work/workbench-server.out.log`。
  `GET http://127.0.0.1:8898/health` → `{service:"pixel-codex-bridge", transport:"native-app-server", ready:true, generation_verified:false}`。
  打开 `/` 会设置 HttpOnly SameSite=Strict 的随机 token cookie；用该 cookie 请求 `/projects` 返回 `[]`（新 work 目录）。
  服务仅绑定 127.0.0.1。
- DSH UI 面板：取官方 `bridge/dsh-plugin` 的 `index.js` 与 `client.js` 原样，放入 `tools/dsh-connectors/pixel-atelier`，
  仅加 bundle package 元数据、`cordis.patch.yml`、locale 与文档。package 名 `dsh-pixel-atelier`，row id `pixel-atelier`。
  plugin_manager 首次因 PowerShell Set-Content 写的 BOM 解析失败，去掉 BOM 后 `application: applied`, enabled true, warnings[]。
- 实测客户端注册：cordis_inspect client `Slots.listSubTree(root="main")` 的 occupants 中有
  `{registrant:"Nv",key:"pixel-atelier",active:true}`；`root="sidebar.panellist"` 的 occupants 中有
  `{registrant:"Nv",id:"pixel-atelier",order:450,active:true}`。因此左侧栏会出现 **像素角色工作台**，点击在主面板加载 8898 iframe。
  如果界面上没立刻出现，刷新 DSH 页面即可（已 applied）。
- 上游官方界面包含八步像素角色动画、逐帧编辑、参考图/GIF 导入、GIF/图集/时序 JSON/ZIP 导出；文件在源目录 work 下。
- 限制：本轮环境没有 `codex` CLI，所以上游“生成新八段动作”的 Codex 生成流程不可用，`generation_verified:false`；
  本地示例（女骑士样板）、导入、手动微调和导出仍可用。上游 generation 需要登录支持生图的 Codex CLI。没有伪造生成结果。

## Files and state

- DSH bundles / docs: `tools/dsh-connectors/kritapilot-mcp/`, `audacity-mcp/`, `pixel-atelier/`。
- Connector status README: `tools/dsh-connectors/README.md`。
- Krita: `C:\Program Files\Krita (x64)`, plugin `%APPDATA%\krita\pykrita\kritapilot_plugin`, token `%USERPROFILE%\.kritapilot\token`, workspace `C:\Users\33881\KritaMCP`.
- Audacity: `C:\Program Files\Audacity`, cfg `%APPDATA%\audacity\audacity.cfg` (mod-script-pipe=1), venv `C:\Users\33881\.dsh\mcp-servers\audacity-mcp\.venv`.
- Pixel Atelier: `tools/pixel-atelier/pixel-atelier-main`, workbench 127.0.0.1:8898, venv Pillow11.3, DSH panel.
- Overall reported version bumped 1.50.0→1.51.0 in catalog/index/style query; web game logic untouched. 79 engine tests re-run.
