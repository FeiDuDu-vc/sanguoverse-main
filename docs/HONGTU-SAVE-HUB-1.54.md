# 1.54.0 · 宏图入口：加载存档 / 创建新地图 + 每图世界观打字序章

## 新入口流程

1. 首页 → 开始 → 宏图远征后，先进入 **世界档案（hub）**，不会直接覆盖你上次的地图。
2. 左边的「加载存档」列出每张独立世界项目：地图名、主将、尺寸、天数、Seed、探索率、更新时间、加载按钮。
   - 没有存档时显示「还没有世界存档」。
3. 右边「创建新地图」直接可见：64/128/256/512 尺寸按钮、世界名称、Seed、主将选择、创建按钮。
4. 点任意「加载存档」或「创建新地图」后进入 **世界序章**（`st.world.page='intro'`），不再直接跳进地图。
5. 序章结束后自动切换到该世界的大世界界面（`page='world'`）。也可「跳过序章」立即进入。
6. 在世界内「退出」仍先确认；离开后再次点宏图远征会先回到 hub，可重新加载任一存档或新建。

## 世界观介绍 + 打字机

- 每张地图创建/首次加载时生成并保存 `p.lore`：`kicker`（例如「序章 · 微光潮声」）、`paragraphs` 三段叙事、`closing`「战斗的号角已经响起。」。
- 介绍结合本世界的数据：当前城池名、主将/阵营、主要生态（按数量取前3）、村庄、矿场、古代遗迹、祭坛、世界首领等，以及种子派生的纪元意象（潮生纪/灰烬纪/残星纪…）。同 Seed 同尺寸重进得到同一篇文字。
- 文字以 32ms/字逐字出现在 `#htw-intro-type`（`white-space:pre-wrap`，有闪烁光标）；界面标题/主将/Seed/尺寸在序章页顶部。全文打完后状态改为「序章已毕 · 停顿片刻 · 即将开始战斗」，暂停 **1500ms** 后自动开始（进入大世界，行动条7）。
- 有「跳过序章」按钮；不回应时也会自动继续，不需要点击。
- 测试中 64地图的序章 225 字：450ms 时已显示13字，1250ms时38字，全文后停顿并自动进入 world；从点创建到世界出现共约9s（含0.5s地图生成）。

## 实测（headless Edge，2026-12-22）

- 新 profile 首次进入：`page:'hub'`，projects=0，显示「加载存档」「创建新地图」，没有 canvas，没有偷偷自动建图。
- 填「序章测试世界」/Seed `lore-test-54`/点64×64：尺寸按钮 active、输入名/Seed在点击后仍保留。
- 创建：`page:'intro'`，title「序章测试世界」，kicker「序章 · 微光潮声」，3段世界观+ closing，总225字，定时器已启动。打字中无 canvas，看到文字持续增长。
- 自动结束：`page:'world'`，world UI出现，canvas出现，mp7/day1；三段 lorem 含金穗王城、朱棣、森林/荒地/丘陵、蘑菇溪村、灰岩采石场、断柱回廊、终息龙座、群星祭坛等本图实际对象。
- 退出→再进：page hub，1个存档行显示「序章测试世界 朱棣 · 64×64 小型世界 · 第1日 SEED ... · 探索4.6% · 加载存档」。点加载：再次 intro，文字从开头重播；点跳过序章→world。
- CSS 修复：天空叠层不再压暗顶栏。
- `node game/test/world.test.js` 16/16通过；`node game/test/engine.test.js` 79/79通过。API version 1.54.0。

## 截图

- `docs/screenshots/HONGTU-SAVE-HUB-1.54.png` — 加载存档 + 创建新地图 hub。
- `docs/screenshots/HONGTU-INTRO-1.54.png` — 逐字打出的世界序章（中途）。

## 涉及文件

- `game/public/js/hongtu-world.js` — hubView、worldLore、introView、introStart、finishIntro、enterIntro；`enter`不再自动新建而是 page hub；读取/新建进入 intro；支持 w-skip-intro。
- `game/public/css/hongtu-world.css` — hub、序章、光标闪烁、响应式；hub/序章滚动允许，但世界画面仍禁止滚轮切页。
- `game/public/index.html` 等 query 1.54.0。
