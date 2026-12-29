# 1.47.0 · 新手引导、战报与身份提示、卡牌详情、阵亡选择、刻痕新规

## 1. 首次进入后，只亮「新手教程」

- 新游客首次停在首页、点击 **开始** 进入「五族征途」时，`S.user.tutorialDone === false`：
  `viewHome()` 给 `.hv-home` 加 `.is-first-guide`，并在地图上方渲染 `.hv-guide-callout` 和发光箭头 `↗`。
- 这一状态下，左侧菜单按钮、账号按钮、五个玩法按钮、卷轴规则、收起卷轴、返回五族轮盘全部
  `opacity:.24`、灰度、`pointer-events:none`；只有右上角「✦ 新手教程」保持原亮度，加金色边框、
  呼吸光晕和箭头发光/跳动动画。该光晕使用 `#app ... !important` 压过全站像素按钮的高优先级
  阶梯高光规则。`@media (prefers-reduced-motion:reduce)` 环境可以保留静态高亮。
- 点击教程完成 `tutorialDone` 后下一次渲染自动撤掉引导、恢复所有按钮；不是写死在 localStorage 的一次性遮挡，
  所以老玩家和新游客的行为由服务端的教程完成状态决定。
- 截图：`docs/art/battle-147-first-guide.png`。实测引导时 .hv-left .hv-tab 为 6/6 个 pointer-events:none、opacity .24，
  5 个模式按钮均 none/.24，教程按钮 pointer-events:auto、animationName=hvTutorialGlow、箭头 hvGuideArrow。

## 2. 「📜」战报 → 隐藏 → 再出现

- 顶栏原 `data-act="side-tab"` 的 📜 改为 `data-act="game-toggle-log"`；`freshGameUI` 新增 `logHidden`。
- `viewGame` 根节点带 `.log-hidden` 后：`.game-board` 变一列，`#game-side` 真正隐藏（桌面和手机都生效）。
  再次点击同一按钮重新展示战报，侧栏本身仍可切评论。打开评论 / 从侧栏点战报会清掉 logHidden。
  按钮 `title` 在「隐藏战报 / 显示战报」间切换，并同步 `aria-expanded`，激活时金框高亮。
- 回归：初始 #game-side display:flex / 两列 grid；点击 → `.game-screen.log-hidden`、display:none、grid单列 1406px；
  再点击 → 两列 1114px+292px，side display:flex。无 JS 异常。

## 3. 身份局信息「❗大感叹号」提示

- 身份局（`isLordGame`）的顶栏行动区（规则速查旁）多了一个 `identity-tip-btn` 按钮，内容就是大 **❗**。
  点击 `identity-help` 打开「身份信息 · 胜利条件」modal，列出 主公/忠臣/反贼/内奸 胜利条件，以及
  身份暗牌不是手牌、不能使用、阵亡或结束才揭示的提醒。
- 非身份局不出现该按钮。截图：`docs/art/battle-147-identity-help.png`
  （截图开头为执行期内临时把 view 的 mode 设为 lord 的真页检查；身份 modal 与 ❗ 按钮均实际渲染。

## 4. 出牌 / 弃牌详情

- 弃牌堆弹窗里的每张牌原本带 `data-act="open-card"`；本次复核走通：打出一张【破阵槊】→弃牌堆1张→
  点卡牌→进入 type=card 的牌面详情 modal。弹窗说明「点击任意卡牌可查看大图」。
- **战报也补上了「点牌看详情」**：`logItemHtml` 对有 cardId 的日志把文字改成 `.li-card-link`
  (`role=button data-act=open-card data-card=...`)。点「游客使用了【破阵槊】 → …」或伤害日志即可打开同一张牌详情。
  实测 `.li-card-link` 2 条，title=查看【破阵槊】详情，点击后 `S.modal.type='card'`、`S.modal.cardId='pozhensuo'`。
- 新增 `.li-card-link` 虚线提示样式。详情仍由原 `open-card` modal 渲染，不复制规则文本。

## 5. 主角只要人物，不要身后背景

- 战局左下主角面板：为有透明动作立绘的 5 位英雄（anubis→anubis、wolong→strategist、zhudi→ancient_general、
  machao→armored_spearman、stephenson→lantern_guard）换成 `canvas.sh-actor-canvas[data-ht-actor]`
  第1人物 idle 帧循环；`.sh-art.has-cutout` 是透明、无背景的独立列（宽128px/高94px），
  `HTActorAnim.scan(document)` 每次 viewGame 渲染后启动。教程默认马超实际用 armored_spearman，
  实测 actor frames=3、img=false、canvas=true，边界 x 37–165 与信息栏 x174 起不重叠（旧版会挡名字）。
- 其他 10 位英雄没有透明动作素材，仍保留各自原 RL 立绘头像；没有伪装成去背图。
- 截图：`docs/art/battle-147-hero-and-stopwatch.png`（马超主角已无方形背景，人物立在状态栏左侧）。

## 6. 阵亡后：退出对局 / 留下继续观看

- `viewGame` 发现 viewer `me.alive === false && !game.ended` 时：
  未选择前显示 `.dead-choice-modal`（“你已出局”，身份已揭示则给出身份）：
  **「留下继续观看」** (`data-act="dead-stay"`) / **「退出对局」** (`data-act="game-exit"`)。
  选择留下后 `S.gameUI.deadDismissed=true`，改显示顶部固定 `.dead-spectator-bar`「你已出局 · 正在观战 / 退出对局」，可随时再退出。
  死亡遮罩期间 renderModals() 不再让旧响应/弃牌 prompt 压在上面。
- 退出复用既有 game-exit：单人调用 `/api/solo/leave`；房间调用 `/api/rooms/leave`。
  服务端让 `room.status==='playing'` 但对应 game player `alive===false` 的玩家允许离开（另设 `connected=false`），
  活人仍不能中途离开；`handleRoomGameEnd` 改为 seats 与 game.players 的 userId 并集结算，已提前离场的阵亡者仍拿本局结果。
- 浏览器实测：本地将已开局玩家 alive 置 false 来渲染死局分支 → modal=true/prompt=false，title=你已出局，
  两按钮存在；点留下 → bar显示、modal消失；点退出 → S.game清空，回 home。单机服务端真实离场成功。
  联机房间早退的两人真人端到端未跑，属于代码路径改动；单人/UI分支已跑通。
- 截图：`docs/art/battle-147-dead-choice.png`、`docs/art/battle-147-dead-watch.png`。

## 7. 巡刻者刻痕：所有角色所有牌统一上限 3，满痕打出额外 1 伤害

引擎 `game/lib/engine.js`：
- `cardMarkCap()` 对所有牌返回 **3**（不再 chrono=4 / 其他=3）；
- `cardValueBonus()` 返回 0：取消旧的「满3层伤害/恢复/摸牌等数值+1」；
- `triggerChronoMarkDamage()` 改名保留（少改调用点）但不再限定 chrono：**任意角色任意牌**打出且刻痕>=3 时，先结算原卡面，然后指定一名存活角色（多目标时 askChoice）受到 **1 点额外伤害**；每张牌本次只触发一次（不再是每满2层、4层两次）。
  伤害日志写「【牌名】满刻痕触发…1 点额外伤害」，sourceType=mark。
- 取消旧的卡面刻痕特例：时刺当时取消旧刻痕增伤（1.50.0起恢复为最高 +1：1+min(1,marks)）；时愈在3层不再多回1；时滞不再按 marks/2 摸牌。时刺/时滞/时愈仍按各自描述每打出一次 +1 层（上限3）。保留深镌、刻锥、时祭徽、定刻等加痕/翻倍/转层技能，但都受3层上限。
- `catalog.js` 的巡刻者机制段落、时刺/时滞/时愈描述、规则指南以及 app.js 的「规则速查」全部同步新文案；
  旧「4层/每满2层」检索为0。
- 测试更新并仍 78项全通过：时刺首用 hp20→19，二用满3层 hp19→17（1基础+1额外）；第三用仍3层、hp17→15；
  非巡刻者【神农丹】满3层也回2血并对指定对手额外1伤害，p1 hp15→14；时愈只回1血；时滞旧摸牌取消；破隙翻倍clamp到3。

## 8. 结束按钮与玩家出牌秒表

- `.play-btns [data-act="game-end-play"]` 加高：min-height **52px**（实测 rect.height=52）、min-width118px、padding 11px20px、字号17px（旧约一行小按钮）。
- 顶栏加入 `.turn-watch`：viewGame 每次按 `game.id:round:turnPlayerId` 判断新一轮，记录 `S.gameUI.turnClockStart`；
  `updateDeadlines()`（既有 500ms 定时器）同时更新 `[data-turn-clock]`：
  出牌阶段显示 `⏱ 本回合 MM:SS`；点`game-end-play`时记 `lastTurnSeconds`，停表，随后显示 **`⏱ 出牌用时 MM:SS`**。
  该停表值在弃牌阶段/AI/等待期间保留，到自己的下一次回合计时开始自然清空。`freshGameUI` 初始化新字段。
- 实测：开始出牌 — `⏱ 本回合 00:01` → 1.1s后 00:02；点结束出牌→ last=1、live=0、显示`⏱ 出牌用时 00:01`（即使 pending=discard 提示也保持停表值）。
- 截图：`docs/art/battle-147-hero-and-stopwatch.png` 顶部已展示计时 `⏱ 本回合 00:20`；加高后的「结束出牌」在右下。

## 9. 重新生成地图 / 能玩回归

- 再次运行 `tools/hongtu-art/generate_hongtu_overworld_maps.py`，写出 map_0..2.png 并复制到 Unity Resources；
  `hongtu-chapters.json` owVersion=4 不变（18×12，含 1.46 的绿洲）。
- 浏览器从首页进入宏图远征 → 选将选章 → 开局：ground.naturalWidth=1152、.ht-ow-tile=216、
  主角 actor canvas=true、.ht-main-city-btn=true、broken images=0、无异常。1.46 的连续地面/山/绿洲/悬停仍未受影响。

## 文件

- `game/public/js/app.js` — 引导状态、📜 toggle、❗ modal、日志详情链接、主角 actor、阵亡双选/观战条、秒表；
- `game/public/css/style.css` — 以上 UI，带 `#app` 覆盖高优先级像素按钮规则；
- `game/lib/engine.js` — 刻痕统一规则；`game/lib/catalog.js` — 文案；`game/test/engine.test.js` — 78项；
- `game/server.js` — 阵亡后房间离开与结算并集；
- `docs/art/battle-147-*.png` — 截图证据；
- 版本号：`game/lib/catalog.js` 1.47.0；`game/public/index.html` 与 `style.css` query `?v=1.47.0`；connector README 查询字符串同步。
