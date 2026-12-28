/**
 * MEM-REBOOT Wave 3 · 记忆游戏正向注册契约（反转自 P1-5「7 款下线游戏」旧断言）
 * ────────────────────────────────────────────────────────────────
 * 决策 A 甲：首发 4 款（sequence-memory / number-recall / chimp-test / emoji-ghost）
 * 真实可玩；二期 2 款（color-recall / word-recall）原 URL 给 200 说明页。
 * 决策 B 甲：站内零 301/302，public/_redirects 不承载任何跳转规则。
 * 决策 C 甲：/quiz/* 由 Pages Function 返回 410 Gone，不跳转。
 *
 * 本文件锁死：
 *  1. 6 款 /games/<slug>/ 源码页与 vite 入口全部存在（4 款加载 src/mem/game.js）
 *  2. public/_redirects 活跃规则数为 0（没有任何 301/302）
 *  3. 首页 / 大厅 / 6 款游戏页无 /quiz/ 内链，且 4 款首发均从首页可达
 *  4. dist/ 产出 6 款游戏 HTML，无死 chunk
 *  5. functions/quiz/[[path]].js → 410，functions/games/knowledge-duel/[[path]].js → 200
 *  6. sw.js 不引用已删除资源，install 阶段零 fetch
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LAUNCH = ['sequence-memory', 'number-recall', 'chimp-test', 'emoji-ghost'];
const PHASE2 = ['color-recall', 'word-recall'];
const ALL_GAMES = [...LAUNCH, ...PHASE2];
const LOBBY = '/games/knowledge-duel/lobby/';

function walkFiles(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walkFiles(p));
    else out.push(p);
  }
  return out;
}

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function activeRedirectRules(text) {
  return text.split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
}

test('6 款 /games/<slug>/index.html 均存在；4 款首发加载 src/mem/game.js 并声明 data-game', () => {
  for (const slug of ALL_GAMES) {
    const rel = `games/${slug}/index.html`;
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `${rel} 必须存在（本地 200 页面）`);
    const html = read(rel);
    assert.ok(html.includes(`data-game="${slug}"`), `${rel} 应声明 data-game="${slug}"`);
    assert.ok(html.includes('src="/src/mem/game.js"'), `${rel} 应加载 /src/mem/game.js`);
    assert.ok(!/http-equiv=["']refresh/i.test(html), `${rel} 不得 meta refresh 自动跳转`);
  }
  for (const slug of PHASE2) {
    const html = read(`games/${slug}/index.html`);
    assert.match(html, /Phase 2/i, `${slug} 说明页应明确标注二期`);
    assert.ok(html.includes('id="game-links"'), `${slug} 说明页应保留首发 4 款游戏链接宿主（由 src/mem/game.js 注入）`);
    assert.ok(!html.includes('btn-play'), `${slug} 说明页不得给出可点击的假开局按钮`);
    assert.ok(/four launch games/i.test(html), `${slug} 说明页应指向 4 款首发`);
  }
});

test('vite.config.ts rollupOptions.input 注册全部 6 款游戏入口与过渡大厅', () => {
  const cfg = read('vite.config.ts');
  const inputIdx = cfg.indexOf('input: {');
  assert.ok(inputIdx > 0, '应定位 rollupOptions.input');
  const inputBlock = cfg.slice(inputIdx, cfg.indexOf('},', inputIdx));
  for (const slug of ALL_GAMES) {
    assert.ok(inputBlock.includes(`games/${slug}/index.html`), `${slug} 必须注册进 vite input`);
  }
  assert.ok(inputBlock.includes('games/knowledge-duel/lobby/index.html'), '知识对决大厅过渡页入口必须保留');
});

test('public/_redirects 没有任何 301/302 活跃规则（站内零跳转）', () => {
  const rules = activeRedirectRules(read('public/_redirects'));
  assert.equal(rules.length, 0, `_redirects 应为空规则集，实际仍有：${rules.join(' | ')}`);
  // dist 产物中的副本同样必须为空规则集
  const distRedirects = path.join(ROOT, 'dist/_redirects');
  if (fs.existsSync(distRedirects)) {
    assert.equal(activeRedirectRules(fs.readFileSync(distRedirects, 'utf8')).length, 0, 'dist/_redirects 不得有活跃规则');
  }
});

test('首页与 6 款游戏页没有任何 /quiz/ 内链；4 款首发全部从首页导航可达', () => {
  const home = read('index.html');
  for (const slug of LAUNCH) {
    assert.ok(
      new RegExp(`href="/games/${slug}/"[^>]*data-stage="live"`).test(home),
      `首页应有 ${slug} 的 data-stage="live" 入口`,
    );
  }
  const pages = ['index.html', 'games/knowledge-duel/lobby/index.html', ...ALL_GAMES.map((s) => `games/${s}/index.html`)];
  for (const rel of pages) {
    const html = read(rel);
    assert.ok(!html.includes('/quiz/'), `${rel} 不得再链接 /quiz/`);
    assert.ok(!html.includes('/games/knowledge-duel/lobby/') || rel === 'games/knowledge-duel/lobby/index.html',
      `${rel} 不应把用户导回旧大厅`);
  }
});

test('构建产物 dist/ 含 6 款游戏页与大厅过渡页，且无死 chunk', () => {
  const dist = path.join(ROOT, 'dist');
  assert.ok(fs.existsSync(dist), '运行 pnpm test 前必须先 pnpm build 生成 dist/');
  const relFiles = walkFiles(dist).map((f) => path.relative(dist, f).replace(/\\/g, '/'));
  for (const slug of ALL_GAMES) {
    assert.ok(relFiles.includes(`games/${slug}/index.html`), `dist 缺少 games/${slug}/index.html`);
  }
  assert.ok(relFiles.includes('games/knowledge-duel/lobby/index.html'), 'dist 缺少大厅过渡页');
  for (const rel of relFiles) {
    assert.ok(!/(?:^|\/)duel-sequence-[^/]*\.js$/.test(rel), `dist 不应残留 duel-sequence chunk ${rel}`);
    assert.ok(!/(?:^|\/)daily-game-[^/]*\.js$/.test(rel), `dist 不应残留 daily-game chunk ${rel}`);
    assert.ok(!/(?:^|\/)train-[A-Za-z0-9_-]+\.js$/.test(rel), `dist 不应残留已退役 train 引擎 chunk ${rel}`);
  }
});

test('Pages Functions：/quiz/* 返回 410；/games/knowledge-duel/* 返回 200 过渡页（均不跳转）', async () => {
  const quizMod = await import(pathToFileURL(path.join(ROOT, 'functions/quiz/[[path]].js')).href);
  const quiz = quizMod.onRequest || quizMod.default?.onRequest;
  assert.equal(typeof quiz, 'function', 'quiz Function 必须导出 onRequest');
  const req = (method) => ({ request: { method } });
  const g = await quiz(req('GET'));
  assert.equal(g.status, 410);
  assert.ok(!/http-equiv=["']refresh/i.test(await g.text()), '410 页面不得自动跳转');
  assert.equal((await quiz(req('HEAD'))).status, 410);
  assert.equal((await quiz(req('POST'))).status, 405);

  const kdMod = await import(pathToFileURL(path.join(ROOT, 'functions/games/knowledge-duel/[[path]].js')).href);
  const kd = kdMod.onRequest || kdMod.default?.onRequest;
  assert.equal(typeof kd, 'function', 'knowledge-duel Function 必须导出 onRequest');
  const res = await kd(req('GET'));
  assert.equal(res.status, 200, '/games/knowledge-duel/* 必须 200');
  const body = await res.text();
  assert.ok(body.includes('https://www.recallduel.com'), '应含手动 RecallDuel 链接');
  assert.ok(!/location\.(?:href|replace|assign)|http-equiv=["']refresh/i.test(body), '过渡页绝不得自动跳转');
  for (const slug of LAUNCH) assert.ok(body.includes(`/games/${slug}/`), `过渡页应推荐 ${slug}`);
  assert.equal((await kd(req('POST'))).status, 405);

  // 静态过渡页同样不得自动跳转，且必须含手动 RecallDuel 链接
  for (const rel of ['public/train.html', 'public/play/index.html', 'games/knowledge-duel/lobby/index.html']) {
    const html = read(rel);
    assert.ok(html.includes('https://www.recallduel.com'), `${rel} 应含手动 RecallDuel 链接`);
    assert.ok(!/location\.(?:href|replace|assign)|http-equiv=["']refresh/i.test(html), `${rel} 不得自动跳转`);
    assert.ok(!html.includes('/quiz/'), `${rel} 不得链接 /quiz/`);
  }
  assert.ok(LOBBY.endsWith('/'), 'sanity');
});

test('public/sw.js 不引用已删除资源，且模拟 install 事件零网络请求', async () => {
  const swSrc = read('public/sw.js');
  assert.ok(!swSrc.includes('duel-sequence') && !swSrc.includes('daily-game.ts'), 'sw.js 不得引用已删 TS 资源');
  assert.ok(!swSrc.includes('train-'), 'sw.js 不得预缓存已退役 train 引擎');
  assert.ok(/mdusw-v\d+/.test(swSrc), 'sw.js 应保留版本号，Wave 3 需 bump 以清旧 quiz 离线缓存');
  assert.ok(swSrc.includes("'/quiz/'") || swSrc.includes('"/quiz/"'), 'sw.js fetch 应跳过 /quiz/ 路径');

  const listeners = {};
  const fetches = [];
  const context = {
    self: {
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
      skipWaiting() { return Promise.resolve(); },
      clients: { claim() { return Promise.resolve(); } },
      location: { origin: 'https://www.memoryduel.com' },
    },
    caches: {
      keys: async () => [],
      open: async () => ({ put: async () => {}, match: async () => undefined }),
      match: async () => undefined,
      delete: async () => true,
    },
    fetch: async (req) => { fetches.push(String((req && req.url) || req)); return { ok: true, clone() { return this; } }; },
    URL,
    Promise,
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(swSrc, context);
  assert.ok(Array.isArray(listeners.install) && listeners.install.length > 0, 'sw.js 必须注册 install 监听');
  const waits = [];
  for (const fn of listeners.install) fn({ waitUntil(p) { waits.push(p); } });
  await Promise.all(waits);
  assert.deepEqual(fetches, [], 'SW install 阶段不应发起任何预缓存 fetch');
});
