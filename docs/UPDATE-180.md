# 1.80.0 · 时隙尖塔死亡删档/新卡，随从大保底，真人对局挂机投票与评论输入保护

## 1. 时隙尖塔：死亡自动删除存档
- 死亡结算 `rlResolveBattleDefeat`：记录爬塔历史后给 `run.dead=true`，`rlDeleteArchiveRun(run.id)` 从命名档案中删除该局。
- `rlSave()` 遇到 `run.dead` 时不再写回可载入的 run：本机 active 存档被清成无 run 的准备页（`atMenu=true`），只保留内存中的 gameover 画面直到玩家重试/返回。
- `rlArchiveActive` 对 dead run 直接 return，防止死亡后被任何后续 `rlSave` 重新加回档案。胜利的通关记录仍保留在档案（只有死亡的档案删除）。
- 浏览器实测：`before=1` → `resolveDefeat` 后 `archive=0`、`history` 有该次 loss、raw localStorage 的 `run:null`；游戏停败在 gameover。
- 注意：被删的是**本局可载入存档**；`时隙尖塔 · 爬塔历史`仍保留失败的条目（两者是不同数据）。

## 2. 时隙尖塔新卡与王权打击
- 新普通攻击 **【普通攻击】**：1费、造成6点伤害，基础·攻击，真实实现 `case 'rl_plain_strike': rlAttack(inst, 3, isFirstAttack);`。加入后卡池 **54张**（攻击23 / 防御6 / 计谋22 / 资源3）。不是初始牌专属，进常规奖励/商店池（id不以 `rl_strike` 开头）。
- **【王权打击】**：仍3费18伤；新增“**50% 概率回复1点能量**”。实现：攻击结算后 `Math.random()<0.5` 调用 `rlGainTempEnergy(1)`（加当前能量并显示临时能量），并在战报写触发/未触发。description 更新。
- 1.79 的15张新卡、战术/引灵/星脉等此前平衡不动。

## 3. 抽随从：3000金币大保底 & 滚轮 +1.5s
- `SHOP_CONFIG.follower` 新增 `pityCost:3000, pityTier:5`（当前最高档传说；没有更高的品质档）。
- 新账号 field `followerPitySpent`（0），`normalizeCollection`补旧账号为0；`makeUser/publicUser/persistUsers`均带此字段，跨抽取/刷新保存。
- `drawItems(user,'follower',count)`：
  - 只把实际支付的随从盲盒费用累计进 `followerPitySpent`（单60/五连270；角色卡抽取不累计；返还/抵扣金币不扣进度，按支付成本计）。
  - 若本次结果里自然出现 tier≥5（传说）：`followerPitySpent=0`（每次出过就清零），不标成保底。
  - 否则若累计 `+cost >= 3000`：强制把其中一个金币返还位（没有则最后一位）替换为 tier5 传说随从，`guaranteed:true,pity:true`，随后清零。
  - 未达门槛且没出传说：更新累计；结果带返回 `followerPitySpent`，draw 响应/SSE 的 user 同步该值。
  - 五连既有的“全落空普通保底”保留；若达到大保底优先替换金币返还位，不挤掉普通保底。
- 商店随从抽卡面板新增 `.gacha-pity` 进度条：“累计已花费 X / 3000 · 再花 N 金币内必出传说及以上，出传说后立即清零”。
- 滚轮：`startCs2Reveal` 的每个轮子原时长（单 5100ms；五连 5500/5800/5300/6000/5600ms）统一 `+1500ms`，其余揭晓/稀有出场不额外改。

## 4. 真人对局：取消 AI 托管，超时未出牌改用玩家投票请出
- 引擎在线 `ask` 仅 `player.isAI` 自动走 AI；不再因 `player.afk` 走AI或设置 `player.afk=true`。超时一律按 `_fallbackDecision`（出牌=endPlay；响应=pass/首个合法保底）自动处理，并广播“不启用 AI 托管”。
- 具体触发（只真人对局 `isOnline && !isAI`）：整回合操作超时（75秒原倒计时，首张牌后不重置）且 **本回合 `cardsUsedThisTurn===0`** 时，自动结束当前操作并 `startAfkVote(target)`。如果本回合已出过牌，仅自动结束，不投票、不AI托管。若没有其他生存真人可投票，则仅自动结束。
- 投票字段（`game.afkVote` 在 `getView` 中公开给前端）：
  - `targetId/targetName`，`openedAt/expiresAt`（默认30秒，`opts.afkVoteWindowMs` 可调），`eligibleIds`（其他存活真人，不含目标/AI），`votes`（赞成/反对），`yesCount/noCount/requiredVotes=Math.floor(eligible.length/2)+1`、`canVote/myVote/viewerIsTarget`。
  - 目标不能投票；只有 eligible 的真人可以投。赞成票达到“严格大于半数”（即 `requiredVotes`）就通过；若剩余未投者不可能让赞成过半则提前失败；到30秒未通过自动关闭，玩家留局。
- 通过：`_finishAfkVote(true)` → 目标标记 votedOut；若目标正在 pending 先清 timer/pending；`eliminatePlayer(target,null,'挂机投票通过')`（只判该玩家出局，不连坐2v2队友），`onAfkVotedOut` 回调在 server room 里调用 `leaveRoomInternal` 移出房间座位、清 roomCode 并推送给被踢者。未通过：仅广播结果，继续对局。战报、版本号随每次投票变化广播。
- 新增 server route `POST /api/game/afk-vote`（仅房局）：`{gameId, approve}` → `game.castAfkVote(auth.user.id, approve)`；`startRoomGame` 传入 `afkVoteWindowMs:30000` 并设置 `game.onAfkVotedOut` 做房间清座。
- 客户端：
  - `afkVotePanelHtml(game)` 在游戏页顶部显示投票条：目标名、当前赞成/需要票数、已投人数、进度条、倒计时；其余且可投的人显示“赞成请出/反对”按钮，被投票人/无资格者显示说明。`data-act="afk-vote"` 接线 → `POST /api/game/afk-vote`。
  - 原有“挂机 · AI接管”、AI接管提示、倒计时提示等全部改为新规则；规则速查同步。
- 实测（更新后的 update-163 + update-180）：4人2v2（3名其他真人）首票赞成后1<2不踢，第二票达到2→目标出局且回调触发；目标自身不能投；投票到期不通过目标留局；倒计时后 afk=false、没有 AI 代打出牌；只有1名真人+AI时超时也不AI。

## 5. 评论输入不被出牌打断
- 原因：SSE 在对手出牌/状态变化时替换整个游戏视图（或侧栏 outerHTML），会中断输入法 composition、吞焦点/草稿。
- 新增 `commentComposing` 记录 `game-chat-input` / `room-chat-input` 的 compositionstart/end；`activeCommentInput()` 检查当前焦点。
- `deferRenderForComment()`：评论输入框聚焦且（正在 composition 或草稿非空）时，`applyState`、`onServerState`（同版本聊天分支与全量分支）、`render()`、`renderApp()` 都不替换 DOM，只标记 `S.pendingChatRender=true`。游戏状态仍在 S.game 中推进（模型可暂领先UI）。
- `compositionend`/`focusout` 后 `setTimeout(flushPendingCommentRender,0)` 补渲染；点击其他位置先让原 click 完成再渲染；发送评论清空值后、未 composition 时可正常渲染新消息。空值仅聚焦时不会阻塞渲染。
- 浏览器实测：聚焦输入“中文草稿”→调用 render 仍为同一 input 节点/value且 pending=true；blur 后 pending=false；compositionstart期间 defer=true，compositionend后 flush 完成。

## 验证
- 全量 **27** 个测试文件通过；新增 `game/test/update-180.test.js`，更新 `update-162/163/177/178/179` 的卡池数量、普通攻击/王权描述及无AI规则。
- 1.80新测试覆盖：54卡/23攻击、普通攻击1费6伤实际case、王权desc和50%分支、死亡删档代码路径、3000保底（2940+60强制传说并清零）、自然传说清零、抽卡不累计、滚轮+1500、四真人投票过半与一票不踢、ban voting、到期留住、无afk设置、评论输入guard源与运行测试。
- 浏览器（headless Edge）：`普通攻击`让38血靶→32（扣6，花1能量）；王权 0.1随机→18伤害后能量1/临时能量1，0.9随机→能量0无回复；pity UI 1234/3000；投票HTML含目标/计票/赞成反对按钮；death save before1→after0、history有loss、raw run=null；评论输入同节点保留和 composition guard全通过。
- `/api/catalog` = 1.80.0。
