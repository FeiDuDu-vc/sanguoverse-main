# 1.84.0 · 管理员后台：隐藏 AI 测试账号、修改金币、删除账号、清理测试号

![管理员玩家信息：修改金币与删除账号](update-184-admin.png)

## 1. 玩家信息不再显示 AI 测试账号
- 新增 `game/lib/admin-users.js`：`isHiddenAdminTestAccount(user)` 自动识别 AI/自动化测试账号。
  - 管理员账号永不隐藏；命中示例：`AIMock862391`、`AI162815409`、`AI161125818`、`AI160522272`、`AI159B396190`、`AI159305955`、`AITUI84799305`、`AIT84773223`、小写 `aitestmxzdpey9`（共 9 个现有账号）。
  - 规则：用户名以 AI 开头并带数字，或 `AIMock / AItest / AITUI` 前缀；普通玩家名（如 `VC`、`老大ID`、`tttttt`、`Aimer`、`AIven`）不会误隐藏。
- `GET /api/admin/overview` 的 `users` 只返回非隐藏账号，并新增 `hiddenTestCount`。按当前实时数据：原来 22 → 列表只返回 **13** 个可见账号，`hiddenTestCount: 9`。
- 这些账号仍然保留在数据文件里，只是不出现在管理员玩家信息列表（没有直接修改/删除现有账号）。管理员可以点列表上方提示的 **“清理 AI 测试号”** 一次性删除当前全部隐藏测试号。
- 玩家信息 tab 显示提示：“已自动隐藏 N 个 AI 测试账号（不显示在玩家信息列表）” + 清理按钮。

## 2. 管理员可修改玩家金币
- `POST /api/admin/users/coins`，管理员 token；body `{ userId, coins }`。
  - 只允许 0–999999999 的整数（input 数字字符串也可）；支持设为 0；空值/负数/小数/NaN/超上限返回 400。
  - 不接受管理员账号（返回 400）；目标不存在 404。
  - 写入 `target.coins`，`persistUsers()` 落盘，并 `pushUser(target.id)` 实时刷新该玩家的金币显示。
  - 成功响应 `{ok:true,userId,username,coins}`。
- 玩家卡片展开后的“修改金币数”输入框 + “保存金币”按钮（`data-admin-coin-input` / `data-act="admin-save-coins"`）；前端先校验，保存后刷新管理员概览并提示成功。非法输入 toast：“金币必须是 0 到 999999999 之间的整数”。

## 3. 管理员可删除账号
- `POST /api/admin/users/delete`，管理员 token；body `{ userId }`。
  - 不能删除管理员账号（400），也不能删当前登录管理员自己（400）；普通玩家/游客会话可删。
  - 若目标正在 `room.status === 'playing'` 的联机对局中，返回 409“该玩家正在进行联机对局，暂时不能删除账号”，避免把其他玩家留在死局。
  - `removeUserAccount()` 清理：等待/选将房间通过 `leaveRoomInternal` 退出并转交房主；取消其单人对局 `clearSolo(target,true)`；删除该用户全部 `sessions` token；关闭 SSE 连接 `connsByUser`；从所有用户的 `friends`/`friendRequests` 移除；删除相关 `friendChats` 对局聊天；从 `usersById/usersByName/usersByLowerName` 移除；`persistUsers()`（和 `persistFriendChats`）。
  - 返回 `{ok:true,deletedId,username}`。删除不可恢复。
- UI：每个非管理员玩家卡片展开后有红色“删除账号”按钮 → 确认弹窗（显示用户名、“不可恢复，会同时解除好友关系并让其退出登录”）→ `modal-confirm` 执行；成功后刷新管理员数据并 toast。
- 管理员卡片不显示修改/删除控件，并显示“管理员账号受保护”。

## 4. 清理 AI 测试号（批量）
- `POST /api/admin/cleanup-test-accounts`，仅管理员。
  - 遍历 `usersById` 中 `isHiddenAdminTestAccount` 的账号，逐个调用 `removeUserAccount`。
  - 正在联机对局的返回在 `skipped` 中跳过；返回 `{ok:true,deleted,skipped}`。
- UI “清理 AI 测试号”确认后调用；toast 显示清理数量，有跳过时提示原因。清理后 `hiddenTestCount` 归 0、提示/按钮消失。

## 测试与验证
- `game/test/update-184.test.js`：隐藏规则命中 9 个截图账号且不误伤普通/管理员；金币校验（0/字符串数字通过；空串/空白/负/小数/非数/null/boolean/超上限/Infinity 拒绝）；服务端路由/清理逻辑字段/客户端控件和事件接线/样式静态断言。
- **隔离临时服务器 API 实测**（复制 lib/server/data 与临时修改 admin 密码，port 3101；未动线上 3000/data）：
  - admin login 200；overview 200 → users 13 / hiddenTestCount 9，无 AI 名称；guest token 访问 overview 403；非法金币 -5 → 400；设为 123456 → 200 并 overview 回读 123456；删除管理员的请求 → 400；删除测试玩家“老大的ID” → 200 且列表消失；bulk cleanup → deleted 9 skipped0；之后 overview hidden0/users 无 AI，磁盘 users.json 无 AI 测试账号/被删玩家。
- **headless Edge 实测**（上述隔离服务器；1440×1000）：
  - 管理员登录 → 玩家信息 hidden 9、users 13、列表无 AI 名称、隐藏提示存在；
  - 把金币输入设为 -1 点击保存 → toast 拒绝、旧金币10不变；输入 76543 → 保存成功、刷新后金币为76543；
  - 点“删除账号”→ 确认弹窗文案含“不可恢复/解除好友/退出登录”→ 确认后目标消失（users 13→12，hidden仍9）；
  - 点“清理 AI 测试号”→ 确认 → hidden归0、提示消失、账号列表剩余12；磁盘无 AI账号；页面 console errs=[]。
  - 截图已保存 [update-184-admin.png](update-184-admin.png)（可见展开的玩家卡片“修改金币数”输入框/保存金币/删除账号）。
- 全量 **31** 个测试文件通过；`/api/catalog` = 1.84.0。
