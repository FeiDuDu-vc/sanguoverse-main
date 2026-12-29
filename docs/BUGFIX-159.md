# 1.59.0 · 体验与规则批量修订

本版按用户逐条反馈处理，未改动 1.55–1.58 的大世界、潮汐策略、城镇和 2v2 AI 补位主流程，只修补具体规则和界面。

## 发牌与卡牌战
- **起始手牌构成**：非教学对局所有玩家摸完起手后调用 `_shapeOpeningHands()`。每手尽量至少含 1 张 `defense` 或 `heal`；起始手牌不允许同时有「机关连弩 + 至少2张攻击牌」。随机重抽 48 次仍不满足时用确定性的抽牌堆换牌兜底；联机平衡发牌的伤害预算循环同时检查这两个形态条件，保留 3 点预算。
- **工业固定蒸汽**：工业角色自己的 `playTurn` 一开始固定 `gainResource(p,1,'工业锅炉')`（原有工业额外摸牌保留）；上限仍为 3，瓦特 4。
- **渊涡（截图第一张牌）**：从「每名角色自选弃至多2张」改为 **每名角色随机弃置 1 张手牌**，不再逐个弹出选择框；技能「回响」仍按原有弃牌触发。catalog 描述同步。
- **沧岩（界面旧名“苍岩”）体力 3 → 4**，catalog hero.hp 同步；Game 创建时读取 maxHp=4。
- **工业机械 0 血必爆**：`damageSummon` 对 ballista/ironcart/spinner 归零记录 `summonExplode` death 事件；`triggerBallistaSummons` 的过热把蒸汽弩炮扣到 0 时也立即从召唤列表移除并记录爆裂（此前会留下 0 血 inert 机械）。战报 FX 收到 death+summonExplode 显示「💥 机械爆裂」，并增加 `.fx-float.explode` 样式。

## 2v2 补位 AI：开智但留手
- 1.58 的专家决策保留：公开信息威胁评估、优先集火高价值/残血目标、无随机空过。
- 仅 `startRoomGame` 的补位 AI 标 `filledAI:true`（`_createPlayer` 复制此标记）。`dealDamage` 在护盾/护甲结算后、扣血前处理：每个补位 AI 本局对真人实际 HP 伤害预算总额 2；若本次会致命则最多留真人 1 HP；预算用完后不再扣真人血，继续写 mercy 战报。对 AI 目标、单人专家 AI 不限制。UI 将补位标为「陪练 AI」，提示会思考但最多2点且不致命。

## 图鉴 / 战报 / 互动
- **卡牌详情仅悬停**：主图鉴与战斗内图鉴的卡牌外层去掉 `data-act=open-card / battle-gallery-card` 点击；保留 `.tcard-wrap` 的桌面悬停（/触屏长按）放大详解。图鉴文案改为悬停查看。
- **返回图鉴**：`closeModal()` 若当前详情带 `fromBattleGallery`，关闭后恢复 `{type:'battleGallery'}`，不再关闭整个模态直接回主界面。普通主图鉴本来就是独立 view，关闭仍留在图鉴。
- **战报实时滚动**：`#log-list` 是 `.side-body` 内的 flex 子元素，之前对 log-list 自己设置 scrollTop 无效；改由 `scrollGameLogToBottom()` 同时滚 `.side-body`。`onServerState` 处理新日志后也用 rAF 追底，`updateChatOnlyInGame` 同样修正。
- **番茄/鸡蛋独立**：`sendInteraction` 不再因为 `S.busy` 而返回（只用自己的 interactionBusy，不发游戏 action、不消耗 S.busy）；点丢物不从 onClick 清掉正在选的多技能 `skillMenu`。浏览器实测：选好攻击牌后丢番茄，`selectedActionIndex` 仍为0，随后能正常选目标打出去，S.busy 复位。

## 城镇 / 大世界
- **每城每日只营造一次**：TideCourtsCore 每城存 `lastBuildDay`；`buildFailureReason` 与 `upgradeFailureReason` 共享检查，build/upgrade 成功后写入 day。`getBuildingState` 的 canBuild/canUpgrade、reason 同步反映 daily-build-used（今日已建造或升级过一座建筑，请等到下一天）。
- **右侧建筑名录**：`overviewHtml` 不再列全部建筑，按 TYPE_LABEL 分组，只列 `bs.canBuild || bs.canUpgrade`；行内显示可建造/可升级到 Lv.x + 消耗，`title` 悬停给建筑功能、行动、消耗、前置条件。没有可营造项目显示空状态。新增 `.tc-bldgroup / .tc-bldgroup-head / .tc-bldgroup-list / .tc-empty` CSS。
- **点击不抽搐**：选中建筑与返回名录只调 `renderSideOnly` 更新 `.tc-side-inner` 与场景选中态，不重插整个场景，CSS 动画不会每次点击重启。浏览器验证 `.tc-scene-frame` 和 `.tc-side` DOM 引用点击前后保持同一节点。
- **城镇巡游筛选**：巡游条只显示当前城、已占领/归属、有已建建筑的城，或存在 `bs.canUpgrade` 的城镇；不会把仅可建造的陌生城都露出来。空时至少显示当前城。
- **世界双击不强制跨日**：moveTo 计算 `routeCost = res.path.length - 1`；`routeCost > p.mp` 时直接提示「不能强制跨日行军，请先结束本日」并 return false，删除循环内 `if(p.mp<1) advanceWorldDay` 的自动露宿。路线提示改「行动不足，至少还需N日」「双击不会强行跨日；请先点结束本日」；帮助条同步。

## 验证
- 新增 `game/test/bugfix-159.test.js` 8组：起手形态、工业蒸汽、补位AI2点/不致命、零血机械爆裂、弩炮过热爆裂、渊涡随机弃1、沧岩HP4、世界双击不跨日。
- `tide-courts.test.js` 更新：同城同日建造+升级改跨日；新增 daily-build-used、状态 canBuild=false 断言；15组全过。
- 全量通过：engine 79、world 16、tide-battle 20、tide-courts 15组、tide-inventory 17、tide-integration 4、ai-expert 2、bugfix-159 8组。API/catalog version = 1.59.0。
- Headless Edge：主图鉴108张卡 clickable=0，mouseover 1.25s 后 #card-hover-preview 出现，click 不弹 modal；模拟 `fromBattleGallery`卡详情点X后仍为 battleGallery 模态。城镇初始阵容：6个类型分组11个可营造条目、全部 canBuild||canUpgrade、title含条件；点击首行场景/side节点引用均未变化；建造后 lastBuildDay=1；收紧后巡游条只显示当前归属城。互动实测选好攻击牌丢番茄后选择保持并成功继续出牌。
