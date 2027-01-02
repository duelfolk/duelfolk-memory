/**
 * MEM-REBOOT Wave 3 · 产物级门禁：旧知识页与 301 不得回潮
 * ────────────────────────────────────────────────────────────────
 * 决策 C 甲：约 697 个 /quiz/* 旧知识页由 Pages Function 返回 410 Gone，
 * 生产产物中不得残留任何 quiz HTML、quiz sitemap 或 /quiz/ URL 条目；
 * 决策 B 甲：station 内零 301/302，_redirects 活跃规则必须为 0。
 * 构建链不得再把旧知识页生成器接回来。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const LANGS = ['zh', 'ja', 'de', 'es', 'fr'];

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function distRead(rel) {
  return fs.readFileSync(path.join(DIST, rel), 'utf8');
}

test('dist 中不存在任何 quiz 目录 / quiz sitemap 产物', () => {
  assert.ok(fs.existsSync(DIST), '运行 pnpm test 前必须先 pnpm build 生成 dist/');
  for (const rel of ['quiz', ...LANGS.map((l) => `${l}/quiz`)]) {
    assert.ok(!fs.existsSync(path.join(DIST, rel)), `dist/${rel}/ 不得残留旧知识页`);
  }
  assert.ok(!fs.existsSync(path.join(DIST, 'sitemap-quiz.xml')), 'dist/sitemap-quiz.xml 不得存在');
});

test('dist 的 sitemap 不含任何 /quiz/ URL，robots 禁止抓取 /quiz/', () => {
  for (const sm of ['sitemap.xml', 'sitemap-daily.xml']) {
    const p = path.join(DIST, sm);
    if (!fs.existsSync(p)) continue;
    const xml = fs.readFileSync(p, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    assert.ok(!xml.includes('/quiz/'), `dist/${sm} 不得再有 /quiz/ 条目`);
  }
  const robots = distRead('robots.txt');
  assert.ok(robots.includes('Disallow: /quiz/'), 'dist/robots.txt 应 Disallow /quiz/');
  assert.ok(!robots.includes('sitemap-quiz.xml'), 'dist/robots.txt 不得再声明 sitemap-quiz.xml');
});

test('构建产物 _redirects 零 301/302', () => {
  const p = path.join(DIST, '_redirects');
  if (!fs.existsSync(p)) return; // Pages 直接读仓库根 public/_redirects，dist 副本可有可无
  const rules = fs.readFileSync(p, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  assert.equal(rules.length, 0, `dist/_redirects 不得含任何活跃规则：${rules.join(' | ')}`);
});

test('dist/index.html 为新首页：无 /quiz/、挂 src/mem/home.js、含 4 款首发入口', () => {
  const html = distRead('index.html');
  assert.ok(!html.includes('/quiz/'), 'dist/index.html 不得再出现 /quiz/');
  assert.ok(html.includes('/src/mem/home.js') || /assets\/main-[A-Za-z0-9_-]+\.js/.test(html), '首页应加载新首页入口');
  for (const slug of ['sequence-memory', 'number-recall', 'chimp-test', 'emoji-ghost']) {
    assert.ok(html.includes(`/games/${slug}/`), `dist/index.html 应含 ${slug} 入口`);

  // 主页快捷游戏图标（.dtile）统一进入对应游戏大厅 /lobby/，不直达开局页
  for (const pageRel of ['index.html', 'zh/index.html', 'ja/index.html', 'es/index.html', 'fr/index.html', 'de/index.html']) {
    const pageHtml = fs.readFileSync(path.join(DIST, pageRel), 'utf-8');
    const dtileTags = [...pageHtml.matchAll(/<a\b[^>]*class="dtile"[^>]*>/g)].map((m) => m[0]);
    assert.equal(dtileTags.length, 7, `dist/${pageRel} 应含 7 个 .dtile 快捷图标`);
    const prefix = pageRel === 'index.html' ? '' : '/' + pageRel.split('/')[0];
    for (const tag of dtileTags) {
      const href = /href="([^"]+)"/.exec(tag)?.[1] || '';
      assert.match(href, new RegExp('^' + prefix + '/games/[a-z0-9-]+/lobby/$'), `dist/${pageRel} .dtile 应指向大厅，实际 ${href}`);
    }
  }
  }
  assert.ok(!html.includes('duel-sequence'), '首页不得再引用旧 duel-sequence');
});

test('构建链未重新接入旧知识页生成器；gen-core-locales 不再生成 quiz 索引页', () => {
  const pkg = JSON.parse(read('package.json'));
  for (const key of ['build', 'build:beta']) {
    const s = pkg.scripts[key];
    assert.ok(!s.includes('gen-search-index'), `${key} 不得接入 gen-search-index`);
    assert.ok(!s.includes('gen-category-pages'), `${key} 不得接入 gen-category-pages`);
    assert.ok(!s.includes('prepare-topic-cta'), `${key} 不得接入 prepare-topic-cta`);
    assert.ok(!s.includes('prepare-train-engine'), `${key} 不得再注入已退役 train 引擎`);
    assert.ok(s.includes('prune-trivia-output'), `${key} 必须保留 prune-trivia-output 清理步骤`);
    assert.ok(s.includes('filter-sitemap'), `${key} 必须保留 filter-sitemap 校验`);
  }
  const gen = read('scripts/gen-core-locales.mjs');
  assert.ok(!gen.includes("out: 'quiz/index.html'"), 'gen-core-locales 不得再生产 quiz 索引页');
  assert.ok(!gen.includes("out: 'train.html'"), 'gen-core-locales 不得再把已退役 train 页当核心页本地化');
  assert.ok(!gen.includes("out: 'games/knowledge-duel/lobby/index.html'"), 'gen-core-locales 不得本地化旧知识大厅');
  // 核心页本地化产物里不得出现 quiz 目录
  for (const l of LANGS) {
    assert.ok(!fs.existsSync(path.join(DIST, l, 'quiz')), `dist/${l}/quiz 不应被生成`);
  }
});

test('旧知识 URL 的 200 过渡页已进入产物且不自动跳转', () => {
  assert.ok(fs.existsSync(path.join(DIST, 'train.html')), 'dist/train.html 过渡页应存在');
  assert.ok(fs.existsSync(path.join(DIST, 'play/index.html')), 'dist/play/index.html 过渡页应存在');
  for (const rel of ['train.html', 'play/index.html']) {
    const html = distRead(rel);
    assert.ok(html.includes('https://www.recallduel.com'), `dist/${rel} 应提供手动 RecallDuel 链接`);
    assert.ok(!/location\.(?:href|replace|assign)|http-equiv=["']refresh/i.test(html), `dist/${rel} 不得自动跳转`);
  }
});
