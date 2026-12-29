# 1.85.0 · 【玄枢阵盘】加入古华夏卡牌 + 四张新插画

![玄枢阵盘完整卡图](update-185-xuanzu-card.png)

![图鉴中的玄枢阵盘](update-185-gallery.png)

## 1. 玄枢阵盘成为华夏单位卡牌
- `game/lib/catalog.js` 的 `CARDS` 新增：
  - `id:'xuanzu'`，名称 **玄枢阵盘**，`civ:'cn'`，`kind:'unit'`，`typeLabel:'机关 · 阵盘'`，`count:0`，`hp:2`；**图鉴/详情可看，不进入默认牌组或奖励池**（不是 deckable，实际布设仍走古华夏 2 机括的 `xuanzu` 技能）。
  - 现有召唤物 `SUMMONS.xuanzu` 的 `cardId` 改为 `'xuanzu'`，`img` 指向 `/assets/cards/xuanzu.png`（`tokenImg` 仍使用专属玄枢图标 `/assets/cn/xuanzu.svg`）。
- 主卡牌总数 **114 → 115**（非单位108不变、单位6→7）。`CARDS` 的排序仍按既有规则把华夏单位卡排在同文明末尾；1.73的19张古华夏常规牌顺序测试加上 `kind !== 'unit'` 过滤后保持通过。

### 卡面简写、详情页完整
- `xuanzu` 卡对象新增 `shortDesc`：
  - **`2机括布设·2耐久。首次护甲/计谋各+1纹（上限3）→1机括+1纹开阵：锋矢/玄甲/奇门`**（44字）。
  - `tcardFaceInnerHtml` 从 `esc(c.desc)` 改为 `esc(c.shortDesc || c.desc)`：只有提供 `shortDesc` 的牌在卡面显示简写，其余卡牌行为不变。
  - 详情弹窗（`openModal({type:'card', cardId:'xuanzu'})`，显示 `.card-desc`）以及悬浮完整说明/出牌揭示仍使用完整 `desc`，明确写出：
    - 消耗2机括布设在出牌阶段，占1召唤位、最多1座、2耐久、不主动攻击、无嘲讽；
    - 每回合首次获得护甲、首次使用计谋牌各+1阵纹（上限3）；
    - 出牌阶段可再花1机括+1阵纹开阵（每回合限一次），三选一——锋矢阵（下一张攻击牌伤害+1/攻击距离+1）、玄甲阵（+1护甲；本回合护甲抵消伤害时反震来源1）、奇门阵（下一张计谋牌使用时返还1机括）。
- 浏览器1440×1000、古华夏图鉴筛选下实测：`.gallery-card` 中玄枢阵盘实际为196×274；`.pc-desc-text` `clientHeight=scrollHeight=45`，**未截断未溢出**；卡图 naturalWidth=720/complete；卡牌标签为 `卡牌（115）`。打开详情弹窗，h2=玄枢阵盘，`.card-desc` 是完整说明并含“锋矢阵/玄甲阵/奇门阵”。

## 2. 用户四张新图：识别、裁切、更新
| 用户图 | 识别 | 卡牌 | 处理 |
|---|---|---|---|
| 1 | 青铜机关圆阵盘、绿光轴心、工匠 | **玄枢阵盘** `xuanzu`（新增） | 新卡图 |
| 2 | 冒蒸汽的齿轮弩炮 | **蒸汽弩炮** `ballista` | 替换旧图 |
| 3 | 带装甲板与轮子的矿车 | **铁甲推车** `ironcart` | 替换旧图 |
| 4 | 蒸汽纺纱机械/线轴与锅炉 | **自动纺纱机** `spinner` | 替换旧图 |

- 用户原图留存：`ops/art-inputs/1.85/{xuanzu,ballista,ironcart,spinner}.png`。
- 旧资产备份：`ops/backups/before-1.85-art/card-face/`、`.../cards/`（3张工业单位旧图）；`mapping.json` 记录四张图的顺序与卡id。
- `card-face/<id>.jpg`：使用 Pillow `ImageOps.fit` 等比例缩放后居中裁切至 **720×550**（不拉伸）。玄枢阵盘原图偏宽，取 `centering=(0.62,0.5)` 使圆盘+右侧工匠/光线更完整；其余三张居中 cover。
- `cards/<id>.png`：用游戏真实卡牌 DOM `tcardFaceInnerHtml`（300×420 CSS，3x 截屏）重制为 **900×1260** 完整卡图：四个文件均换新，牌名/类型/新短说明均来自当前 catalog。蒸汽弩炮/铁甲推车/自动纺纱机的旧插画与旧完整卡图 SHA 均与备份不同。

## 验证
- 新增 `game/test/update-185.test.js`：115总卡/7单位/108常规；xuanzu 字段、`shortDesc`与完整`desc`分离且详情包含三阵/反震/返还机括；`SUMMONS.xuanzu.cardId/img` 绑定；`tcardFaceInnerHtml` 优先 shortDesc 且详情还渲染完整 desc；mapping 顺序/名称；4张 card-face JPEG 720×550、4张 cards PNG 900×1260，3张工业旧图 SHA 已变、原图存在。
- **全量32个测试文件通过**；headless Edge 加载 `/api/catalog`(1.85.0) 的115张卡，渲染华夏图鉴196×274卡面并实测短文本无截断，打开玄枢阵盘详情显示完整说明；`console errs=[]`。
- 截图：`docs/update-185-xuanzu-card.png`（900×1260新卡面）与 `docs/update-185-gallery.png`（图鉴实拍）。
