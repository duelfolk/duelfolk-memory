# MemoryDuel 分支与发布规范

> **2026-12-31 现状校正**：memoryduel.com 当前主产品为 **7 款记忆小游戏**（chimp-test / color-recall / emoji-ghost / number-recall / sequence-memory / word-recall / card-match），首页与 `/play/` 目录以这 7 款为准。原「百科知识对决（knowledge-duel / 题库）」已独立为 **RecallDuel**（`https://www.recallduel.com`，裸域 301 → www）；`memoryduel.com` 的 `/quiz/*` 已下掉（410/404），旧 `/games/knowledge-duel/*` 页面仍可达但不在站内目录；`daily-challenge` 不再作为独立游戏。2026-12-24 的“唯一主玩法=知识对决、7 款记忆小游戏不要恢复”口径作废。生产 Pages 项目为 `memoryduel-web`（GitHub `main` 自动部署；本地 master 只是旧名，提交统一 `git push origin HEAD:main`）。仓库根 `CLAUDE.md` 为本机未跟踪文件，非共享契约。

> 与 `numeriduel-web`、`boardduel-web` 完全一致的架构，便于三站统一管理。

## 一、架构总览

| 层 | 说明 |
|---|---|
| `index.html` | Vite 入口首页，含 `data-stage` 发布阶段标记与 `data-build` 构建标记 |
| `public/` | 原样拷贝的静态资源（多语言、SEO 页面、service-worker、manifest、游戏页 `train.html` 等） |
| `src/mem/*` | 7 款记忆游戏运行时（game-ui.js / home.js / game.js） |
| `src/arena-md/*` | 页面壳层：shell / lobby / play / rank / stats |
| `public/` | 原样拷贝的静态资源（`play/`、`daily-mix/`、`how-to-play/`、`i18n/`、`shared/`、`css/`、`fonts/`） |
| `scripts/` | `gen-core-locales.mjs`（六语核心页）、`prune-trivia-output.mjs`（剔 quiz 输出）、`filter-sitemap.mjs`（sitemap 校验/过滤） |

> 注（2026-12-31）：旧文档中的 `legacy/`、`public/games/`、`src/assets/js/home.mjs` 均已不存在；浏览器脚本通过 `public/js/*.mjs` 与 `public/shared/*.js` 加载。`src/pages/*.ts` 仅保留历史页逻辑。

## 二、分支模型（trunk-based）

```
main         生产（memoryduel.com / www.memoryduel.com）
  ▲
beta         测试（beta.memoryduel.com）
  ▲
game/<slug>  单游戏功能分支
```

| 分支 | 对应 Pages 项目 | 环境变量 | 发布内容 |
|---|---|---|---|
| `main` | `memoryduel-web` | 无（`VITE_SHOW_BETA` 未设） | 仅 `data-stage="live"` 的游戏 |
| `beta` | `memoryduel-beta` | `VITE_SHOW_BETA=1` | 全部游戏 |
| `game/<slug>` | 预览部署 | 无 | 单游戏 PR 预览 |

## 三、发布阶段开关（feature flag）

首页游戏入口带 `data-stage="live" | "beta"`：

- **生产构建**（`VITE_SHOW_BETA` 未设置）：`vite.config.ts` 的 `filter-stage` 插件
  在构建时直接把 `data-stage="beta"` 的 `<a>` 元素从 HTML 删除，源码与线上均无残留链接，SEO 准确。
- **测试构建**（`VITE_SHOW_BETA=1`）：保留全部入口，便于内部验收。
- `src/pages/home.ts` 仅在边缘情况兜底（用户/CDN 缓存了旧版 HTML 时隐藏 beta 元素）。

## 四、标准流程

### 上线一款新游戏

1. 在 `game/<slug>` 分支开发：在 `src/mem/*` + `/games/<slug>/` 接入游戏，并同步 `LAUNCH_GAMES` / `LAUNCH_SLUGS` / `SITE_GAMES` 三处清单。
2. 合并到 `beta` 并推送 → 在 `beta.memoryduel.com` 验收。
3. 验收通过后：**先 `git merge beta` 拿到代码，再把首页入口标 `data-stage="live"`，最后推 `main`**。
   - 顺序不能反：先合代码再改标记，否则主站只有开关没有页面。
4. 同步 `beta`：`git checkout beta && git merge main && git push`。

### 新增一款「测试期」游戏（暂不主站上线）

1. 在首页/目录入口标 `data-stage="beta"`（构建期 filter-stage 会从生产 HTML 中剔除）。
2. 仅 `VITE_SHOW_BETA=1` 的 beta 构建会保留 beta 入口。

## 五、构建与产物

```bash
pnpm install --frozen-lockfile
pnpm build          # 生产：VITE_SHOW_BETA 未设，剔除 beta 元素，过滤 sitemap
pnpm build:beta     # 测试：VITE_SHOW_BETA=1，保留全部 beta 入口
```

产物在 `dist/`，由 Cloudflare Pages 以 `destination_dir: dist` 托管。
`train.html` 经 Cloudflare Pages 扩展名隐式处理，对外规范地址为 `/train`（sitemap 使用）。

## 六、验证方法（上线后自查）

```bash
# 构建态标记：主站应为空，测试站应为 1
curl -s https://memoryduel.com/        | grep -oE 'data-build="[^"]*"'
curl -s https://beta.memoryduel.com/   | grep -oE 'data-build="[^"]*"'

# 首页游戏入口
curl -s https://memoryduel.com/      | grep -oE 'href="/train[^"]*"'
curl -s https://beta.memoryduel.com/ | grep -oE 'href="/train[^"]*"'
```

## 七、注意事项

- **环境变量改动需重新部署**：改了 `VITE_SHOW_BETA` 等 Pages 环境变量后，必须触发一次部署才生效（可推一个空提交）。
- **生产 SPA 回退**：未上线的游戏路径（如 `/games/x/`）在主站应返回 404，这是预期行为，不是故障。
- **Pages 项目必须创建时带 source**：重建项目要一步带 `source.github`，之后再 PATCH 构建与环境变量；先建再改 source 类型会失败。
- **自定义域名 DNS 需手动建 CNAME**：绑定 `beta.memoryduel.com` 后，Cloudflare 不会自动写入 DNS，要用 Global API Key（`CF_EMAIL`+`CF_API_KEY`）补一条 CNAME 指向 `<项目>.pages.dev`，证书随后自动签发（约 3–5 分钟）。
