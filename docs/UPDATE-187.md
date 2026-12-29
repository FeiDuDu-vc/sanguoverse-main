# 1.87.0 · 通关档转星数、徽章侧置放大与详细通关信息；太极步文案 / 满痕排除自己

![通关后：徽章放大并移到随从右侧，不重叠（我的展柜）](update-187-badge.png)

![收藏中：徽章在随从右侧，不覆盖立绘](update-187-collection-badge.png)

## 1. 过关后：存档自动删除，转为「时隙尖塔」旁的星数
- 根因：旧版通关只 `historyRecorded=true`，仍把 `finished:true` 的整局快照写回 `存档/当前旅程`，再次返回尖塔开始页时就会看到顶部「遗物18」长条、当前旅程卡片（第7层/血/能量）和可载入的已通关档。
- 修复：
  - `rlFinishReward` 七层 BOSS 结算时设 `run.cleared = true`。`rlSave` 将 `dead || cleared` 都视为已结束：写入 `run=null / battle=null / reward=null / event=null / shop=null / forge=null / rest=null / screen:'select' / atMenu:true / loadOpen:false / log:[]`，并 `rlDeleteArchiveRun(run.id)`；`rlArchiveActive` 也不再把已通关局写回档案。
  - `rlNormalizeRunMeta` 兼容旧版通关闭环：`historyRecorded && !dead` 的旧档识别为 `cleared`；`rlReadArchive` 过滤 `finished`、`historyRecorded/dead/cleared` 的旧通关快照并清理本地档；`rlOpen` 发现内存遗留的已通关/死亡 run 时，清空当前 run、遗物、布局信息与 `spireResult` 并删除其存档，再进入准备页。
  - 结果：点「返回登塔准备」或退出后重进/刷新，都是干净的登塔准备/载入页：**没有遗物条、没有当前旅程卡片、没有顶部 runbar**，只保留历史统计与星数。通关当次的胜利页仍可看完，不会提前踢走。
- **星数**：`S.user.spireClears`（已有服务端累计通关次数，随 `/api/spire/result` 更新并持久化）在**首页时隙尖塔按钮标题旁**和**登塔准备页大标题「时隙尖塔」旁**显示为 `★ N`；不再以“当前已通关存档”形式保留。悬停/aria 有“时隙尖塔通关星数 N · 点击查看详细通关信息”。
- 浏览器实测（headless Edge，游客）：胜利结算响应后 localStorage 的存档 `run=null, screen=select, atMenu=true`、`readArchive().length=0`；点返回后 `.rl-relic-shelf/.rl-start-current/.rl-runbar` 全部不存在；标题旁星数 `★ 1`；整页刷新后仍 `★ 1`、无遗物条/无当前旅程，进尖塔为干净准备页。

## 2. 通关徽章：放大、跟随从并排，不重叠；加详细通关信息
- 布局由“绝对定位盖在随从右上角”改为 **flex 并排**：
  - `.showcase-follower-slot.has-spire-badge` 宽度自适应 `width:auto; min-width:150px; gap:8px; justify-content:flex-start; align-items:center; padding`；随从仍原尺寸（134×150），徽章是其后独立 flex 子项；compact-profile / compact-setup 也有单独 `width:auto` 覆盖，不会缩回 128/96 后盖住。
  - 收藏：`.collect-follower .cf-art.has-spire-badge{display:flex;gap:4px;...}`，随从 `flex:1 1 90px`，徽章独立在右。
  - 徽章尺寸放大：圆章 `.spire-clear-medal` 25→**34px**、✦ 字号14→19px、计数8→10px、次数10→13px；padding 2/4/3→4/6/5；收藏的 compact 版略小以适应多列卡片。
- 徽章现为可点击 `<button data-act="open-spire-clears">`（自有展柜、收藏中的已拥有随从；`spireInteractive:true`）。公共资料页的其他玩家展柜仍显示通关次数但不误弹自己的详情。
- **详细通关信息**：
  - 服务端 `spire-progress` 新增通关 `detail` 字段（英雄id/名、旅程名、用时ms、回合、战斗、击杀、出牌）并保存；`spireWinRecords(user, limit=20)` 返回最近20条通关摘要（新→旧），通过 `publicUser.spireWins`、`publicProfile.spireWins` 下发。旧记录没有明细时仍保留时间并优雅提示“旧版本只留时间记录”。
  - 客户端 `rlSubmitSpireResult` 通关上报附带 `body.detail`（`heroId,heroName,runName,durationMs,turns,battles,kills,cardsPlayed`）；结算成功后任何视图都 `render()`，首页/准备页星数立即刷新。
  - 点星数或徽章打开 `modalSpireClearsHtml()`：显示通关次数、通关星数（★ N）、最近通关时间、最快用时、最近记录内累计击杀/出牌；列出最近12次通关：英雄名、旅程名、用时、击败数、出牌数、回合数、日期。更多提示“最近12次；服务器最多保留20次摘要”。
- 浏览器实测：profile `.showcase-follower-slot.has-spire-badge` 宽227.5；fig x805..939，badge x947..1019.5，**无矩形交集**、可点开详情弹窗；收藏 `owned` 随从徽章同样在随从右侧无交集。详情弹窗含“朱棣 · 「登顶测试」 / 用时 2分5秒 · 击败 12 · 出牌 88 · 20 回合 / 2026/12/25 10:17”，摘要含通关次数1、★1、最快2分5秒。`console errors=[]`。

## 3. 图二【太极步】文案前半段
- `lib/catalog.js` 的 `taijibu.desc`：**「抵消 1 点伤害；若你本回合未造成伤害，摸 1 张。」→「抵挡一次伤害；若你本回合未造成伤害，摸 1 张。」**
- 同步战斗日志文案“抵挡了 X 点伤害”；重新用真实卡框生成 `public/assets/cards/taijibu.png`（900×1260，新版卡面文字在框内，原图备份 `ops/backups/before-1.87-text/taijibu.png`）。按用户“文本”要求只改文案，不另行改动数值/结算规则。

## 4. 图三【刻痕 · 满痕】自动排除自己
- `lib/engine.js` `triggerChronoMarkDamage`：`const targets = this.alivePlayers().filter(t => t.id !== owner.id);`
- 多人时弹窗选项不再含自己；只剩一名其他角色时自动选定（无需多选），仅让该角色额外受1点伤害；只有自己存活时无合法目标返回0，不伤自己。
- 实测（Game 引擎）：3人场弹出2个选项且无 owner，选第2人只扣其1血；1v1 不弹窗自动命中对手1点，owner HP 不变。

## 验证与版本
- 新增 `game/test/update-187.test.js`：太极步新文案/完整卡图变更、满痕排除自己（3人选项/只伤他人/1v1自动/仅自己无目标）、通关 cleared 与存档/归档/旧档清理断言、星数首页+标题、徽章新布局 CSS、可点详情、服务端 detail/spireWins 与模块行为。
- 更新 `update-180.test.js` 的旧死亡删档字符串断言为新的 `dead || cleared` 完成态；`update-186.test.js` 适配交互徽章/新服务端导出。**全量34个测试文件通过**；`/api/catalog`=1.87.0，成就16项。
- 截图：`docs/update-187-badge.png`（我的展柜旁置放大徽章）、`docs/update-187-collection-badge.png`（收藏旁置徽章）。旧版 `update-186-spire-badge.png` 保留为1.86历史。
