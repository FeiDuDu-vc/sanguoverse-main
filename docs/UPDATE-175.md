# 1.75.0 · 古埃及卡牌插画更新（20 张，从冥击开始按顺序）

用户上传 20 张古埃及像素画并说“古埃及开始，按顺序替换”。截图顺序 = 古埃及 catalog 前 20 张（第 1 张冥击 → 第 20 张殉葬俑召）；按画面语义逐张核对无误：

| 顺序 | 卡牌 / ID | 新插画内容 |
|---|---|---|
| 1 | 冥击 `mingji` | 胡狼头神阿努比斯挥爪击向持盾者，青绿能量迸射 |
| 2 | 防反 `fangfan` | 蓝金头巾勇士举圆盾挡下紫色能量，身后站着木乃伊 |
| 3 | 永生祷 `yongshengdao` | 蓝金头巾女祭司举起双手，托起绿色永生符光 |
| 4 | 亡祭反噬 `wangji` | 黑影披风者按向流血祭箱，黑绿色诅咒喷涌 |
| 5 | 天平裁决 `tianping` | 阿努比斯像前的心脏与白羽天平，跪地男子被蓝光锁链缠绕 |
| 6 | 沙幕封陵 `shamu` | 白袍女子召唤滚滚沙浪，遮蔽石柱神殿与书吏 |
| 7 | 亡者之秤 `wangzhezhisheng` | 心脏与白羽天平前，木乃伊从地下伸出枯手 |
| 8 | 石棺沉眠 `shiguanchenmian` | 石棺上沉睡法老、青色幽灵与四道封印符绳 |
| 9 | 亡者行军 `wangzhexingjun` | 沙丘中不断爬起的木乃伊，后方持旗亡灵军队列队 |
| 10 | 净罪香 `jingzuixiang` | 石柱神殿内男子在青烟袅袅的香炉旁静坐忏悔 |
| 11 | 冥狼权杖 `minglangquanzhang` | 胡狼形阿努比斯头权杖立于发光法阵前 |
| 12 | 涅布护甲 `niebuhujia` | 华丽蓝金彩珠宽领护甲悬空发光 |
| 13 | 永生圣棺 `yongshengshangguan` | 金色法老人形棺椁悬在神庙台座，幽灵跪拜 |
| 14 | 圣驼坐骑 `shengtuo` | 披蓝金羽翼鞍具的华丽骆驼，背景金字塔与朝阳 |
| 15 | 尼罗河泛滥 `niluohelanfan` | 阳光照耀尼罗河绿洲、金字塔、瀑布与莲花 |
| 16 | 冥界开门 `mingjiekaimen` | 巨大神庙门扉打开，绿光中木乃伊走出 |
| 17 | 诸神沉眠 `zhushenchenmian` | 巨大法老石像俯视沉寂废墟，持矛卫士守卫 |
| 18 | 法老诏令 `falaozhaoling` | 高台上的法老神像举手放射金光，民众跪拜 |
| 19 | 净祀香火 `jingsixianghuo` | 神殿绿金香炉火焰与白烟，旁边供着白花 |
| 20 | 殉葬俑召 `xunzangyongzhao` | 太阳光环下金甲法老神像，两侧阿努比斯像与从者 |

![古埃及新卡框插画](screenshots/eg-art-1.75.jpg)

## 具体改动
- 按用户前轮“图片充满整张图片”的样式，对古埃及20张同样 `ImageOps.fit(...,(720,550),LANCZOS,centering=(0.5,0.5))` 等比例**满幅铺满** card-face 插画槽，不拉伸无留边。
- 用真实 `.tcard.pixcard.eg` 卡框 DOM（`tcardFaceInnerHtml(c)`）在300×420 CSS×3下渲染重制20张完整卡图 `cards/<id>.png` 为900×1260，牌名、类型和当前描述均正确；出牌飞卡也同步。
- 未改古埃及卡牌数值、名称、描述或技能；本轮未涉及的余下3张埃及卡（来世献祭、月神谕示、木乃伊）保持原样。
- 备份：`ops/backups/before-1.75-art/card-face/`、`.../cards/`、`mapping.json`（20套）。
- version 1.75.0；index/style query 同步；package.test 追加 update-175。

## 验证
- `game/test/update-175.test.js`：20个ID严格等于 `CARDS.filter(c=>c.civ==='eg').slice(0,20)`（冥击→殉葬俑召）；逐张验证JPEG SOF 720×550、PNG 900×1260、SHA-256不同于备份旧图。
- Headless Edge 全卡联系表目视：`docs/screenshots/eg-cards-1.75.jpg`，20张标题/类型/描述正确，新插画满幅位于插画位。
- 全量测试通过；catalog API = 1.75.0。
