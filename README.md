# 情欲递进数值引擎 2.0.0

SillyTavern 1.18.0 的第三方浏览器端 UI 扩展。本版在旧版 **确定性数值状态机** 的完整扩展外壳上重做：保留原来的 `manifest.json` 字段、ES 模块入口、生命周期钩子、聊天元数据持久化、全局 `battle_count`、原生 DOM 设置面板和旧测试结构；只替换为新的四态递进规则。

## 安装

通过 SillyTavern「扩展 → 安装扩展」填 Git URL，或手动解压后放进 `public/scripts/extensions/third-party/tw-desire-state-engine`（或用户扩展目录）。扩展清单根目录必须直接有 `manifest.json`、`index.js`、`style.css`、`src/`。刷新并启用后，显示名为 **情欲递进数值引擎**，设置面板在扩展设置区，不在聊天正文中注入样式或消息。

不需要额外客户端、构建步骤、npm 运行依赖、Tavern Helper、MVU 或网络访问。`package.json` 的脚本只供开发测试。

## 输入与持久化

- 只读取助手消息中的 `<数值指令>…</数值指令>`；正文中直接写的标记不解析。没有指令或 `[IDLE]` 不抽随机、不累加。
- 每次 `MESSAGE_RECEIVED` 同步结算，把完整变量写入 `chatMetadata.variables`：状态权威存档为 `tw_dse_state_v1`，设置保存在 `extensionSettings['tw-desire-state-engine']`。
- 同一楼层、swipe、文本哈希、发送时间重复触发时去重；用户消息不结算。
- 停用会逐一移除 APP_READY、MESSAGE_RECEIVED、CHAT_CHANGED 监听并销毁面板。插件不改写消息正文；状态栏由预设读取上一轮已结算的变量。

## 标记

```text
[ROUND: 角色1 | 角色2] 或 [ROUND: ALL]
[ACTION: 角色 | weak|normal|strong]
[BUFF: 角色 | buff1|buff3|buff4|buff5|buff6 | use|end | 1|2|3]
[BUFF5: 角色 | weak|body]
[WEAK_HIT: 角色 | A1|C3|D4|E5|F6]
[SKILL: 角色 | use|end]
[ARTIFACT: 角色 | aphrodisiac|womb_tattoo | use|end]
[GAG: 角色 | on|off]
[BATTLE_END]
[IDLE]
```

内部 ID 稳定，显示名和数值设置可改，不影响标记写法。

## 四态递进

每名角色独立保存 `calm 平静`、`orgasm 高潮`、`squirt 潮吹`、`incontinence 失禁`，区间为 `normal 正常`、`pre_orgasm 准备高潮`。默认单次高潮阈值 `progress >= 600`；实际高潮累计达到3次后，后续释放进入潮吹阶段；潮吹达到2次后下一次释放进入失禁并清零循环计数。可调阈值、两个循环次数、倍率、封顶、奖励和阿黑颜概率。

- 动作档与 buff 档决定本轮增益；弱点、专用 buff、媚药/淫纹乘数共同参与，最终增益累加到本角色 `progress`。
- `buff1` 为胸部跳蛋（双乳 A1），无 `buff2`；`buff3` 阴蒂（C3），`buff4` 肛门震动棒（D4），`buff5` 按摩棒按本轮 `weak/body` 路线生效，`buff6` 电动阳具绑定 E5/F6/C3 并顶掉 buff3，允许 buff4 共存。
- 媚药、淫纹按角色独立；两者同时生效时倍率按生效倍率相加（默认各200，双开总倍率400）。
- 口球是独立布尔，不影响其他数值；冻结保留，大轮结算结束清掉。
- `SKILL use` 是寸止：活动轮继续 `use` 时，新释放候选储存而不输出；明确 `end` 或活动轮漏写继续时，在该回合结束前释放全部储存和本轮新候选，按时间顺序更新四态计数。冻结或 IDLE 时保留且不释放。
- 阿黑颜在角色结算为潮吹或失禁后独立抽样，以整场累计条件计算概率并受每人大轮上限及冷却限制；命中后下一活动轮脉冲。默认基础40%，持续寸止每轮加5个百分点（最多25），累计高潮超额每次加5个百分点（最多15），累计潮吹每次加10个百分点（最多20），封顶90%，每人每大轮最多2次。
- `BATTLE_END` 先把本场实际释放的高潮/潮吹/失禁奖励统一计入 `s`，增加 `battle_count`，更新 `k`；清空本轮玩法道具、口球、阿黑颜、储存和触发计数，保留角色、熟练度与更新后的 k。

## 变量

`buildVariables` 始终输出完整默认字段。全局变量包括 `tw_round`、`battle_count`、`tw_last_event`、告警计数及消息；每槽 `p1_`/`p2_` 包括：

```text
present name state state_label area area_label frozen progress
orgasm_count squirt_count buffs buffs_label buff_tiers buff5_mode
skill_active skill_stored skill_held_rounds
aphrodisiac_active womb_tattoo_active gag_active
ahegao_active last_ahegao ahegao_count s k
last_event last_gain last_sequence last_release_n last_artifacts last_weak_hit
```

预设优先读取这些变量显示状态，不要自行重算阈值。数值设置面板可调整阈值、循环、概率、加成、封顶、奖励、两种倍率和基础种子；改名只写标签字段。

## 验证边界

离线测试覆盖核心引擎行为，以及重建后的运行时激活、同步写入、去重、停用清理和状态恢复。未在制作环境中运行真实 SillyTavern 浏览器会话；真实移动端 Termux 上最终显示、开关、面板样式、真实宏展开和刷新持久化仍须客户端验收。测试命令：`node --test --test-isolation=none "tests/*.test.mjs"`；若运行器禁止派生子进程，可直接 `node tests/core.test.mjs`。
