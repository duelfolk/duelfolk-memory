# MemoryDuel 三款新游戏上线规格（Color Recall / Word Recall / Card Match）

> 依据：用户 GDD 表格「这三个都帮我上线」（2026-12-29）；P1-A 数值与文案对齐《玩法与数值定稿-P1A》（2026-12-30）。
> 原则：不改坏现有四款首发；七个模式（solo endless / daily mix / challenge / friend / ranked / master AI / Pass&Play）全复用；未验证数值显式标 `[PLACEHOLDER]`。

## 0. 架构决策：双路径兼容与题面形状分派

后端存在两条题面/判分路径：

| 路径 | 出题 | 判分 | 覆盖范围 |
|---|---|---|---|
| 新主循环 | `mem/engine.js buildMemPuzzle` | `mem/judge.js judgeMem` | solo endless / daily mix / challenge |
| 旧 daily/房间 | `routes/daily.js buildPuzzle` | `routes/daily.js judgeAgainst` | 旧每日挑战、好友房、排位、AI 房、Pass&Play 服务端基准 |

**决策**：历史题面形状标记 `ruleset: 2` 仅作形状分派兼容；PB 规则集按制作人裁定统一为 `PB_RULESET_VERSION = 3`（`MEM_RULESET_VERSION = 1` 冻结题面种子版本），且在 `judgeAgainst` 中按题面**形状**分派：

- `color-recall`：`Array.isArray(puzzle.targets)` → 新「颜色＋坐标」判分；否则保留旧 HSB 色差判分（旧 `/daily/` 零回归）。
- `word-recall`：`Array.isArray(puzzle.choices)` → 新「按序点回」判分；否则保留旧 seen/new 识别判分。
- `card-match`：新增分支，`Array.isArray(puzzle.deck)` → 翻牌日志重放判分（服务端逐次揭示证据链）。

`routes/daily.js` 的 `LEVELS` / `GAMES` 保持 6 关不变（旧单测锁定）；`card-match` 由 `buildRoomPuzzle(game, seed, round, lang)` 独立生成，不进入旧每日挑战轮换池。

**安全边界**（与现有四款一致，P1-A 字段白名单）：题面 stimulus 仅下发时间轴 `frames:[{t,...}]` / card `sealedDeck`，展示结束后前端清空 DOM；服务端持有 seed 与权威判分，不接受客户端上传答案键。任何层级禁止出现 `seed / answer / answerKey / correct_index / missing / solution` 或静态 `seq / positions / digits / targets / words / deck`。

**发布开关**：新增 `PUBLISHED_GAMES = [...LAUNCH_GAMES, 'color-recall', 'word-recall', 'card-match']`，仅 `memoryduel` 品牌启用；`LAUNCH_GAMES` 保持 4 款不变（recallduel 与既有契约零影响）。前端 `SITE_GAMES` / `LAUNCH_SLUGS`、`game-ui.js LAUNCH_GAMES` 同步扩到 7 款。

## 1. Color Recall（颜色＋坐标序列）

| 项 | 规格 |
|---|---|
| Core Loop | 3×3 网格逐格闪现 k 个彩格（颜色＋坐标）→ 灭灯后按**闪现顺序**点回「颜色 + 坐标」→ 按完整序列提交，`score = 前缀命中数`，支持 Undo / Restart，过关 k+1 |
| 数值 | `grid:3, startCount:3, stepCount:1, maxCount:10`（沿用 catalog）；`minMsBase:400, minMsPerItem:90`；颜色数 L1–3 = 3、L4+ = 4 `[PLACEHOLDER：颜色数先 3 后 4，需 30 人样本校准]` |
| 私有题面 / stimulus | `{ game, level, len, grid:3, palette:[3或4个 hex], targets:[{cell:0..8, color:0..colorCount-1}], colorCount, inputMode:'cell-color' }`；公开视图以 `frames:[{t,cell,color}]` 下发；`len<=9` 时格子不重复，`len>9` 允许重复但禁连续同格 |
| 展示 | 逐格点亮 `palette[color]`，每格 `len × 570ms / len`（统一公式表 `stimulusShowMs = len × 570ms`），结束后清空 DOM |
| 作答 | 调色板选色 → 点 3×3 格提交一个 `(cell, color)` 对；凑满 len 自动提交；Undo 撤销未提交步骤、Restart 清空；进度提示 `Pick color + cell #n · (n-1)/len` |
| 判分（双路径统一） | `answer` = `[{cell,color}]`；逐位精确比对，`score = 前缀命中数`，`correct = len===targets.length && score===len`；不做本地早停、不逐点给出红绿反馈 |
| 失败信号监控 | ① L1 通过率 <70%；② L3 通过率 >85%；③ 「颜色与位置哪个算分」困惑率 >10% |

## 2. Word Recall（看词序列 → 按序点回）

| 项 | 规格 |
|---|---|
| Core Loop | 看 6 个词（逐词展示）→ 灭词后从**打乱且含干扰词**的词池按序点回 → 过关 +2 词，上限 40；提供 Undo / Restart |
| 数值 | `startLen:6, step:2, maxLen:40`（catalog 现值）；`minMsBase:500, minMsPerItem:90`；每词展示时长 `PER_WORD_MS = { zh:400, ja:400, en:450, es:450, fr:450, de:450 }`，**不随 len 下降，取消 2600ms 总时长封顶**（T-018） |
| 私有题面 / stimulus | `{ game, level, len, lang, words:[len 个唯一词，顺序即答案], choices:[打乱的 words + 干扰词] }`；公开视图以 `frames:[{t,word}]`（`t = i × PER_WORD_MS[lang]`）+ `choices` 下发 |
| 展示 | 按 `frames[].t` 逐词展示 `len × PER_WORD_MS[lang]` ms（L1 en 6×450=2700ms、zh 6×400=2400ms），结束后清空 DOM |
| 作答 | 展示 `choices` 按钮组；每次点词即记录，按 len 次后自动提交；`answer` = 所点词在 `choices` 中的下标数组 |
| 判分（双路径统一） | 按下标映射到词串，与 `words` 逐位前缀比对，`score = 前缀命中数`，`correct = 全长度完全一致`；兼容直接传词串数组；不做本地早停 |
| 语言 | 六语词库 `en/zh/ja/es/fr/de`；**不进每日轮换**（语言分裂破坏全球同题），同房同语言即同题 |
| 失败信号监控 | ① 首字母速记稳定过 20 词；② 词库重复被识破率 >20% |

## 3. Card Match（逐次翻牌配对）

| 项 | 规格 |
|---|---|
| Core Loop | 8/12/18 对翻牌找全配对 → 完成计分 = 基础分 − 多余翻牌罚分；好友房各自独立棋盘竞速，先配完（含速度加成）胜 |
| 数值 | `baseScore:100`、`penaltyPerMiss:5`、`invalidFlip` = 一次翻出两张不配对的尝试 `[PLACEHOLDER：基础分/罚分系数]`；棋盘 L1–3 = 4×4(8 对)、L4–6 = 4×6(12 对)、L7+ = 6×6(18 对)；软阈值 45/70/100s（`maxAnswerMs` 超时答对仍 `passed:true, suspect:false`）；`CARD_FLIP_MIN_MS = 150` |
| 私有题面 / stimulus | `{ game, level, len:pairCount, rows, cols, pairCount, deck:[2*pairCount 个 emoji，每符号恰好两次], baseScore, penaltyPerMiss }`；公开视图仅下发 `sealedDeck`（无牌面符号） |
| 展示 | 无「记忆闪现」阶段，仅 `250ms` 洗牌过渡；`/run/flip`（房间 `/room/card-reveal`）逐次由服务端揭示并落 `serverFlips` |
| 作答 | 点两张牌：配对则常亮 `is-matched`，不配对 450ms 后翻回并 `invalidFlip++`；全部配对后提交 `answer = [[i,j], ...]` 翻牌日志；服务端校验每张牌都已逐次揭示且相邻揭示间隔中位数 ≥150ms |
| 判分（双路径统一） | `judgeCardMatchV2` 在服务端私有 `deck` 上重放日志：合法且相等 → 配对；不等 → 无效翻牌；`correct = 全部配对`，`score = correct ? max(0, baseScore - penaltyPerMiss*invalid) : 0`；超时/中途提交 0 分 |
| 失败信号监控 | ① median 通关翻牌数接近随机期望（玩家没在记）；② 好友房出现「先手信息优势」投诉 |

## 4. 七模式覆盖矩阵

| 模式 | Color Recall | Word Recall | Card Match | 实现入口 |
|---|---|---|---|---|
| Solo Endless | ✅ | ✅ | ✅ | `mem/run/start` → `buildMemPuzzle` → `renderRound` |
| Daily Mix（9 关） | ✅（入池） | ❌（语言分裂） | ✅（入池） | `dailyQueueForDate` 池扩至 6 款抽 3 |
| Challenge `?c=` | ✅ | ✅ | ✅ | 复用 `mem/run/start`（3 次换题重试） |
| Friend Room | ✅ | ✅ | ✅ | `buildRoomPuzzle` + `judgeAgainst` + `publicView` |
| Ranked Duel | ✅ | ✅ | ✅ | `ARENA_GAMES` + `deriveMatchRoomCode`（D2 场次唯一） |
| Master AI | ✅ | ✅ | ✅ | `AI_ROOM_GAMES` + `botMemoryPayload` + `botRecallMs` |
| Pass & Play | ✅ | ✅ | ✅ | `makeLocalPuzzles` + `localJudge` + `renderRound`（10 段 P1→P2 交替） |

## 5. 验收口径

- 后端 `worker npm test` 全绿（现有 600+ 用例零回归 + 新增三款一致性/防作弊/机器人单测）。
- 前端 `npm run build` + `npm test` 全绿（更新 `tests/p1-5-color-duel.test.mjs` 为 7 款正式上线契约）。
- `work/mdtest/api-game.mjs` 与 `e2e.mjs` 扩三款新游，四款首发回归保持 266/0 口径不退化。
- 线上交付：后端 PR / 前端 PR 合并后，线上探针验证 7 款可玩、四个首发页面与模式零退化。
