# 1.52.0 · 宏图远征大世界探索系统

## 入口与整体行为

- 首页 → 开始 → 「宏图远征 · 回合战略」进入新大世界。第一次进入自动创建 **128×128 随机中型世界**；以后进入继续上次的激活项目，不会因刷新重开地图。
- 顶栏：当前世界名称、Seed、尺寸、已保存时间、资源、保存/命名、存档/新世界、退出。
- 退出必须先经过「退出宏图远征？」确认框：取消留在原地；「保存并退出」才回主界面。没有旧版的选将/章节主页面。
- 页面使用全视口固定布局（`position:fixed; inset:0`、html/body overflow hidden、:has 锁定）。滚轮事件在 `S.view==='ht'` 时被 preventDefault，不切换页面；Ctrl+滚轮或 +/- 只调整地图缩放，按钮也可缩放。
- 大地图是 Canvas tilemap（非背景图，也绝不把整图合成为一张 PNG）。视野只画视口相交的 32×32 chunks，通过 `HTWorldCore.getChunk(world,cx,cy)` 取数据；远处数据保留但不画。DPR 调整，`imageSmoothingEnabled=false` + `image-rendering:pixelated`，缩放级别 0.5/1/2/4 保持清晰。

## 数据生成 — hongtu-world-core.js（纯函数、Node 可 require）

- `SIZES=[64,128,256,512]`, `CHUNK=32`, `DEFAULT_SIZE=128`。`generateWorld({seed,size})` 纯数据，不访问 DOM。
- 每格 `tile` 有 `i,c,r,key,terrain,elevation,moisture,temperature,biome,walkable,cost,road,roadClass,bridge,pass,river,lake,decor,forestKind,site,explored,chunk,region`，对象与装饰、区块字段齐全。
- Perlin 噪声（原始实现的 gradient/fade/permutation，seed 决定）+ 5 层 fBm 大陆 + 4/3 层温度湿度细节 + 边缘衰减/高度阈值 → 山/丘/平/水；多数平滑两遍去噪；林密/疏/空地按邻接数；强制校验每个世界 10 种生态均出现：
  **草原 G、森林 F、沙漠 D、丘陵 H、山脉 M、浅水 S、深水 W、沼泽 B、荒地 A、古代遗迹 R**。
- 河流：从高地沿着带噪声的下降地势连续走，直到入水；lake 为低地小片浅水。道路前后有真实的连续河道。
- 地点：`SITE_KINDS` 17 种、4 个等级：宝箱/采集点/野怪营地/小废墟；矿场/村庄/商人/兵营/祭坛；城池/神庙/古代遗迹/大型巢穴；隐藏秘境/远古遗址/传送门/世界首领。每个地点带 `rule`（生成条件）、tier、rank等；`occupied` 防重叠、只落可行走生态、`clearance` 缓存 O(1) 判断间距；重要建筑 `blocked` 的格子 `walkable=false`，UI 寻路只允许作为终点进入，不能横穿。
- Roads：基于 JSON 的 A*，权重避开山/深水（仍可桥/山口），把出生点→城池作主路，并按 村庄→矿场→重要遗迹→神庙→世界首领等优先级连路。128/256 有较完整路网，道路/桥/山间隘口使成本为1。森林林间小路/次级路/主干路通过 `roadClass` 分类。
- 探索位图用 base64 压缩 `exploredBits` 保存；`revealFor` 按地形视野加成（丘陵+2、森林/沼泽-1、遗迹+1，基础6）; 视野内为 visible，离开后仍 explored，不会重新变成未探索。
- `aStar(world,start,goal,{allow,cost,...})`、`reachable`、`tracePath` 用于移动和道路。道路A*有确定性 `maxPops` 上限以保持交互：128 10000,256 6000；超大地图只保留出生点→城池主路动脉。

## UI / 交互 — hongtu-world.js + hongtu-world.css

- `window.HTWorldApp.view()` 接管 ht 视图（app.js dispatch）。外层仍是原来的点击事件系统；菜单、战斗仍可由原 `HTAction` 处理。
- 左侧：英雄、**行动条（基础7格，`7 + heroBonus.mp`）**、日期/资源/已探索/已占领/战斗统计、探索/矿场/世界首领任务、背包、结束本日。
- 中央：Canvas 地图、角色光标、当前坐标、地形名、hover 详情、小地图（已探索像素）、探索百分比、缩放/居中、可见地点浮标（点击图标自动寻路/接近后进入）。
- 右侧：地点情报（等级、生成条件、奖励、祭坛效果）和最近日志；无装备栏。底部是操作提示。
- 移动：WASD/方向键单步；点击已探索地面按 A* 路径移动；每步扣该格 cost，道路/桥/山口 cost1；行动不够会提示并让玩家结束本日。键盘 E 或按钮交互；每步渲染有短暂延时；跨日回满行动条并按已占矿场发日收入。
- 遮挡规则：不可通行（山/深水/建筑）不能被普通寻路通过；点击阻挡建筑只可以作为终点进入它的互动。 
- UI：默认128世界初始生成约47个地点、10生态。
- 地点交互（状态并存 `p.siteState`）：宝箱/采集/小废墟一次性发奖并done；矿场占领之后每日产出；村庄每日休整回满行动条；城池占领设复活点+奖励/可回满；商人每日一次金币换资源；兵营每日一次征募；祭坛永久攻击/防御/行动上限；神庙/古代遗迹/远古遗址/隐藏秘境发奖并添加物品；传送门跳到配对门。所有访问、完成、拥有状态按 site.id 保存，重载保留。
- 项目：`st.world.projects` 列表；创建新世界可填名字、随机/指定Seed、选64/128/256/512、选15英雄之一；每张地图独立 project，切换 `activeId`，删除用 confirm。地图生成数据不整图入 localStorage，只存 Seed/size/player/exploredBits/siteState/资源/日志等状态；载入时按 seed 重新生成同一世界并套用状态。自动保存每次移动/交互/结束日/战果；保存按钮可给当前地图改名。

## 原战斗系统接入

- 现有 hongtu 六角军团战斗未重写。`startBattle` 把当前 project 包装成旧战斗所需的临时 `st.run`（heroId/faction/counts/res/heroBonus/stats/map 等），只放当前遭遇 tile 的 `map.tiles` 为一个元素的数组以便旧 claim 找到 `tile.site`；设 `st.world.battle`，调用原 `HT_DEBUG.startBattle` → 原 `htBattleView` 战斗画面（target/buff/round/auto/retreat 按钮原样可用）。
- 处理 `battle-auto`/`battle-round` 等交还原 HTAction；在 claim 时：胜利走原 `htClaimBattle` 发战利品，拷贝 counts/resources/artifacts/stats/log 回 project 并把 site.done 标记为 true（世界首领不会清空 project）；失败在手写 `afterLoss` 里明确处理（损三成兵、少量金币、回出生营地、日+1、行动满）；撤退还原战斗前状态。战斗结束回到原世界、原坐标，地图、仓库和其他地点状态不动。
- E2E：走到「腐木巢穴」→ 原六角战斗页出现（3类敌人存活）→ battle-auto 到第3回合 won → 领取战利品 → 回到世界，`counts:[4,3,1,..], gold:2225, gem:3`, site done，坐标66,67；随后结束本日恢复行动条7/7。

## 实测记录（2026-12-22，headless Edge，1440×1000）

- 核心 Node 测试 `game/test/world.test.js`：**16/16** 通过，覆盖 seed复现、全生态、全地点种类、Chunk、地点可达、A*、路桥、迷雾 bits、成本等。
- 原 `engine.test.js`: **79/79** 通过（`game/package.json` 的 test 现在串联 engine + world）。
- UI 无头Edge：进入模式自动生成128地图（47 sites, 10 biomes）、7个行动pips、canvas 854×744。movement: player (61,65)→(62,65), mp 7→6, explored197→214。保存命名「我的第一张地图」-> localStorage; reload -> name/seed/size/player/mp/explored exactly restored（无重新生成）。exit: modal cancel stays; confirm → home（body overflow恢复）。wheel cancelable defaultPrevented true; page scrollY 0。new 64×64 seed demo-v152-64 → projects=2, terrain10 biomes, 30sites；切回旧项目正常。
- 64: ~0.2–0.5s,128:~0.3–0.6s,256:~3.2s,512:~34s（最终最高档 seed perf-final-512；175 sites, 10 biomes）。512 很大，生成主线程仍可能等待数十秒；需要更高档的完整路网可后续放 worker/分块 on-demand。
- 512 为保生成可行，只铺出生点→城池主路（2 road tiles）；它仍有完整地形、175地点和 A* 可达路径，但其他地点没有专属道路；256 路网较稀疏（村庄/矿场/城池），128 最完整。没有航海/特殊技能改通行，浅水/深水默认只靠道路桥（后续可扩展船/技能）。

## Files

- `game/public/js/hongtu-world-core.js` — pure generator & algorithms.
- `game/public/js/hongtu-world.js` — UI, canvas renderer, interaction, save/project, battle bridge.
- `game/public/css/hongtu-world.css` — fixed viewport styling / responsive.
- `game/public/js/app.js` — dispatch now prefers `HTWorldApp` for ht view/action.
- `game/public/js/hongtu.js` — untouched combat/rules except `htMaxMp` base changed to7 and HT_DEBUG exposes save/maxMp helper.
- `game/public/index.html`, `game/lib/catalog.js`, `game/public/css/style.css` — loads modules, query version 1.52.0.
- `game/test/world.test.js` — 16 core tests; `game/package.json` test includes it.
- Verification screenshot: `docs/screenshots/HONGTU-WORLD-1.52.png`.
