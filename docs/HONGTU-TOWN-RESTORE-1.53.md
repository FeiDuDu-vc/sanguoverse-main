# 1.53.0 · 修复：大世界主城恢复旧版营造 / 升级 / 征募

## 原因

1.52.0 的大世界重写接管了宏图远征的全部视图和点击分发，但只把「城池」简化成一次性占点奖励；旧版的城市场景 `htTownView`、建筑定义 `TOWN_BUILDINGS`、以及 `htBuildTown` / `htRecruit` 没有接回来。不是这些旧函数坏了，是新大世界入口没有它们。

## 修复

- 世界页左侧新增金色按钮 **「🏯 主城 · 营造 / 征募」**，从大世界任意位置可打开；走到 `city` 格点「进入城池」也直接打开主城界面（不再只弹占点提示）。
- 直接复用旧版主城界面与全部规则：`htTownView` + `TOWN_BUILDINGS` + `htBuildTown` + `htRecruit`。没有重写，也没有简化。
- 六种建筑照旧：主殿（初始Lv.1，最高3，日金收入+400×级）、兵营（Lv.1开放征募、最高2）、市场（日金+150×级）、军械所（攻击+1/级）、城墙（防御+1/级）、时砂塔（行动上限+1/级）。
- 每日免费营造 1 次，再建提示「每日只能营造一座建筑；结束本日后可再次营造」。资源不足提示照旧。
- 兵营 Lv.1 建成前七阶Ⅰ级兵全部锁定；Lv.1 建成后开放可负担的兵种。资源/兵种数量/英雄攻击与行动上限/兵营等级立即生效；每日限制沿用 `town.builtDay`。
- 主城标题使用当前世界的城池名（例如「金穗王城」）；顶栏资源/军团仍来自同一个大世界 project。
- 退出主城回大世界；从主城点退出仍先弹确认框；主城界面可正常滚动，大世界页面仍无滚轮切页、全屏固定。
- 项目存档新增 `p.town = {levels,builtDay}`；关闭主城、刷新、重开项目后建筑等级和征募结果都还在。

## 实测（headless Edge · 1.53.0）

- 新世界 Gold2000/Wood20/Stone20/Gem2/Alch1，打开主城「金穗王城」标题正确，6个建筑按钮：barracks 可点「建成」，7个征募按钮起初全部禁用（=兵营未建）。
- 点兵营：Lv0→Lv1，资源 2000/20/20→**1700/12/14**；征募按钮 0/7→**6/7 可用**；按钮文案变「今日已营造」，builtDay=1；project 与 st.run 中 levels 同步。
- 点 town-back 回大世界（town 状态清空）；点「结束本日」→第2日→打开主城，兵营按钮变「升级 Lv.2」且可点；点后 barracks **Lv2/2**，资源→1050/0/4。
- 点可用的斥候「征募 +1」：counts[0] 8→**9**，gold1050→905；界面军团数刷新。
- 返回大世界→刷新页面→重新进入：day2、barracks2、counts[0]=9、资源905/0/4全部恢复；重开主城兵营仍为Lv.2、有5个可征募单位。
- `node game/test/world.test.js` 16/16通过；`node game/test/engine.test.js` 79/79通过。接口版本1.53.0。
- 截图：`docs/screenshots/HONGTU-TOWN-1.53.png`（兵营Lv2、招募后界面）。

## 相关文件

- `game/public/js/hongtu-world.js` — townOpen/townSync/townClose 桥接，w-town 与 city 入口、主城 action 转发。
- `game/public/js/hongtu.js` — 原主城界面自身只加 `_townName` 标题支持；HT_DEBUG 暴露 townInit/townBuildings（不改变规则）。
- `game/public/css/hongtu-world.css` — 主城按钮占据一行。
- `game/public/index.html` + 版本资源 =1.53.0。
