# 1.76.0 · 古埃及最后 3 张：来世献祭 / 月神谕示 / 木乃伊（透明抠图）

用户上传 3 张：前两张是常规横向场景图，依次替换 **来世献祭**（用户原话“来日献祭”，按现有标准卡名）、**月神谕示**；第三张要求“木乃伊把图像单独扣除，背景不要”，做成透明立绘/卡框插画。

| 顺序 | 卡牌 / ID | 新图内容 | 处理 |
|---|---|---|---|
| 1 | 来世献祭 `laishixianji`（古埃及·资源） | 露台祭案前，法老/祭司割手滴血，香炉升起两枚绿光 | cover满幅720×550 + 900×1260完整卡图 |
| 2 | 月神谕示 `yueshenyushi`（古埃及·资源） | 夜色月下，祭台圆镜映出满月女神，镜面射出月光 | cover满幅720×550 + 900×1260完整卡图 |
| 3 | 木乃伊 `mummy`（古埃及·随从） | 缠满黄绿绷带、系蓝金腰带的木乃伊立绘 | **透明抠图**：去掉灰色背景，无矩形底 |

![古埃及最后3张新插画](screenshots/eg-art-1.76.jpg)

## 木乃伊抠图细节
- 源图336×548原本无alpha（全不透明，满底为浅灰230）。用颜色键+泛洪识别外部浅灰背景，并把**双腿/手臂之间被包围的封闭背景空隙**也一并扣除（避免透明底上露出灰色白洞）。
- 对背景边界做 color-to-alpha 去灰边（保留主体边缘的半透明过渡与贴身绿色辉光），去掉脱离主体的杂散光点，只保留主体主连通区域；裁到**251×511 RGBA**得到 `game/public/assets/cards/mummy.png`。
- `game/public/assets/card-face/mummy.png`：同一透明立绘居中放在 **720×550 全透明画布**上，卡框背景直接透出，不带浅灰矩形。另保留 `card-face/mummy.jpg` 为新构图+深色渐变的无旧图兼容版（真实UI使用png）。
- `app.js` 的 `tcardFaceInnerHtml` 现在支持 `c.faceExt || 'jpg'`；`catalog.js` 木乃伊设 `faceExt:'png'`。木乃伊槽的 `.mummy-slot img` 改为 `object-fit:contain` 完整显示立绘；`cards/mummy.png` 同时作为 `CARD_BY_ID.mummy.img`、木乃伊槽和 `summonDef` fallback 的来源，都使用透明新图。

![古埃及最后3张完整卡图](screenshots/eg-cards-1.76.jpg)

## 其它
- 前两张资源卡与其它古埃及卡一样 cover满幅，不拉伸；两张完整卡图重制为900×1260，牌名/类型/当前描述正确；常规字图位置在卡框内。
- 旧资产备份 `ops/backups/before-1.76-art/card-face/`、`.../cards/` 与 mapping.json。
- 未改任何卡牌规则、数值、名称、描述。加上1.75的20张，古埃及 **23张**插画全部更新完毕。
- version **1.76.0**；index/style query 同步；package.test 追加 update-176。

## 验证
- `game/test/update-176.test.js`：mapping顺序=来世献祭/月神谕示/木乃伊；前两张JPEG720×550+PNG900×1260且SHA不同于旧图；自写RGBA PNG解码断言木乃伊`cards/mummy.png` 251×511、四角与腿间封闭空隙alpha=0、主体中心alpha>200、边缘半透明；`card-face/mummy.png` 720×550且透明背景；`faceExt==='png'`、app支持扩展名、木乃伊槽 object-fit:contain。
- Headless Edge渲染3张完整卡图目视：`docs/screenshots/eg-cards-1.76.jpg`，透明木乃伊卡框内背景直接透出，没有灰白矩形/白洞。
- 全量测试通过，catalog API=1.76.0。
