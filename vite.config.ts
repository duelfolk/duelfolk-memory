import { execSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { playgroundShell } from './scripts/playground-html';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));

/**
 * T-080（P2 裁定）：构建版本标识。
 * 优先级：GITHUB_SHA（CI）→ VITE_BUILD_SHA（显式传入）→ `git rev-parse --short HEAD`（本地）
 * → 兜底 'nogit00'（无 .git 的离线镜像也能产出非空、≥7 位、纯字母数字的标识）。
 * 结果写进每个页面 <html data-build="<sha>">，API 响应头同步 X-Build-Sha。
 */
const BUILD_SHA: string = (() => {
  const envSha = String(process.env.GITHUB_SHA || process.env.VITE_BUILD_SHA || '').trim();
  if (envSha) return envSha.slice(0, 12);
  try {
    const sha = execSync('git rev-parse --short HEAD', { cwd: here, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    if (/^[0-9a-f]{7,}$/i.test(sha)) return sha;
  } catch (_) { /* 无 .git 时忽略，走兜底 */ }
  return 'nogit00';
})();
process.env.VITE_BUILD_SHA = BUILD_SHA;

/** 把 <html … data-build="…"> 统一改写为 data-build="<BUILD_SHA>"；缺失则补上 */
function stampBuildSha(html: string): string {
  if (/\sdata-build="[^"]*"/i.test(html)) return html.replace(/(<html\b[^>]*?)\sdata-build="[^"]*"/i, `$1 data-build="${BUILD_SHA}"`);
  return html.replace(/<html\b/i, `<html data-build="${BUILD_SHA}"`);
}

function injectBuildSha() {
  return {
    name: 'inject-build-sha',
    transformIndexHtml: {
      order: 'post' as const,
      handler(html: string) { return stampBuildSha(html); },
    },
    /* dist 里还有从 public/ 原样拷贝的 HTML（404 等），构建收尾时统一补写 data-build */
    closeBundle() {
      const outDir = resolve(here, 'dist');
      const walk = (dir: string) => {
        for (const name of readdirSync(dir)) {
          const p = resolve(dir, name);
          if (statSync(p).isDirectory()) { walk(p); continue; }
          if (!/\.html$/i.test(name)) continue;
          const src = readFileSync(p, 'utf8');
          const out = stampBuildSha(src);
          if (out !== src) writeFileSync(p, out, 'utf8');
        }
      };
      try { walk(outDir); } catch (_) { /* dist 不存在时忽略 */ }
    },
  };
}

/**
 * 发布阶段过滤（feature flag）
 *
 * 首页的游戏卡片与侧边栏入口带 data-stage="live" | "beta"。
 * 生产构建（VITE_SHOW_BETA 未设置）直接把 beta 元素从 HTML 中移除，
 * 因此线上源码里不会残留未上线游戏的链接，也不需要 JS 参与，SEO 准确。
 * 测试构建（VITE_SHOW_BETA=1）保留全部入口。
 */
function filterStage() {
  return {
    name: 'filter-stage',
    transformIndexHtml: {
      order: 'pre' as const,
      handler(html: string) {
        if (process.env.VITE_SHOW_BETA === '1') return html;
        return html.replace(/<a\b[^>]*\bdata-stage="beta"[^>]*>[\s\S]*?<\/a>\s*/g, '');
      },
    },
  };
}

/** 清理 index.html 里用于构建标记的环境变量占位符 */
function stripEnvPlaceholders() {
  return {
    name: 'strip-env-placeholders',
    transformIndexHtml(html: string) {
      return html.replace(/%VITE_[A-Z0-9_]+%/g, '');
    },
  };
}

/**
 * MEM-REBOOT Wave 3（决策 A/B/C 甲）：memoryduel.com 回归纯记忆小游戏站。
 * · public/_redirects 已清空全部 301/302，站内零跳转；
 * · /games/<slug>/ 由本地 200 页面承载（7 款正式上线可玩），
 *   不再 301 到知识大厅；tests/p1-5-color-duel.test.mjs 已反转为正向注册契约；
 * · /quiz/* 约 697 页由 functions/quiz/[[path]].js 返回 410 Gone + 推荐页；
 * · 历史教训：**Vite 未注册的 MPA 入口会被静默丢弃，不报错**，因此每个
 *   对外承诺的 /games/<slug>/ 都必须显式注册在下方 rollupOptions.input。
 */
export default defineConfig({
  plugins: [injectBuildSha(), filterStage(), stripEnvPlaceholders(), playgroundShell()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    manifest: true,
    rollupOptions: {
      // E1-07：daily 模板底部平台分享绑定模块引用 public/ 下原生 ESM，保持浏览器原样外链（不打包进主 bundle）
      external: (id: string) => id === '/js/share-benchmark.mjs?v=1' || id === '/js/share-platform-copy.mjs?v=1',
      input: {
        main: resolve(here, 'index.html'),
        battle: resolve(here, 'battle.html'),
        // E1-07：/daily/ 每日挑战模板 + TS 主逻辑入口（产出 dist/daily/index.html 与带 hash 外链模块）
        daily: resolve(here, 'daily/index.html'),
        // P3-T081：旧每日大厅入口（Daily Memory Challenge 选关页）登记为构建入口，对外 HTML 不再有未登记页
        dailyChallengeLobby: resolve(here, 'games/daily-challenge/lobby/index.html'),
        // 知识对决大厅：改为本地 200 过渡页（含手动 RecallDuel 链接，绝不自动跳）
        knowledgeLobby: resolve(here, 'games/knowledge-duel/lobby/index.html'),
        // 7 款正式上线记忆游戏的 /games/<slug>/ 200 可玩落地页
        memSequenceMemory: resolve(here, 'games/sequence-memory/index.html'),
        memNumberRecall: resolve(here, 'games/number-recall/index.html'),
        memChimpTest: resolve(here, 'games/chimp-test/index.html'),
        memEmojiGhost: resolve(here, 'games/emoji-ghost/index.html'),
        memColorRecall: resolve(here, 'games/color-recall/index.html'),
        memWordRecall: resolve(here, 'games/word-recall/index.html'),
        memCardMatch: resolve(here, 'games/card-match/index.html'),
        // MEM-REBOOT Wave 3：train 引擎已随旧知识对战页退役，不再注册 trainEngine 入口
        // （原 scripts/prepare-train-engine.mjs 注入步骤同步移出 build 链）
        // BoardDuel 同构壳层：7 款游戏专属 Lobby + 排行榜 / 个人数据页
        lobbySequenceMemory: resolve(here, 'games/sequence-memory/lobby/index.html'),
        lobbyNumberRecall: resolve(here, 'games/number-recall/lobby/index.html'),
        lobbyChimpTest: resolve(here, 'games/chimp-test/lobby/index.html'),
        lobbyEmojiGhost: resolve(here, 'games/emoji-ghost/lobby/index.html'),
        lobbyColorRecall: resolve(here, 'games/color-recall/lobby/index.html'),
        lobbyWordRecall: resolve(here, 'games/word-recall/lobby/index.html'),
        lobbyCardMatch: resolve(here, 'games/card-match/lobby/index.html'),
        rank: resolve(here, 'rank/index.html'),
        stats: resolve(here, 'stats/index.html'),
      },
    },
  },
});
