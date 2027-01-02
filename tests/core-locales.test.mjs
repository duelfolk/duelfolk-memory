/**
 * core-locales.test.mjs — 第二步「核心页本地化」契约守卫（2026-12-19）
 *
 * 第二阶段把核心页从「?lang=xx 客户端切语言 + 英文 canonical」升级为真正的
 * /<lang>/… 路径本地化页：英文默认无前缀，zh/ja/de/es/fr 走路径前缀，
 * hreflang 环与 sitemap 的 xhtml:link 互链、/en/ 去前缀 301。
 *
 * 这里锁住源码侧契约（不依赖 dist 产物；产物由构建期 gen-core-locales.mjs 生成，
 * 并由 filter-sitemap --validate 校验每个 <loc> 均有产物）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://memory.duelfolk.com';
const LANGS = ['en', 'zh', 'ja', 'de', 'es', 'fr'];

/** 核心页：源码路径 + 英文 URL 路径 + dist 内相对路径
 *  MEM-REBOOT Wave 3：10 个核心页。原 /quiz/ 索引页、旧知识大厅 /games/knowledge-duel/lobby/、
 *  /train 知识对战页已退役（不再做多语言本地化；/train 仅保留英文 200 过渡页）。 */
const PAGES = [
  { src: 'index.html', out: 'index.html', url: '/' },
  { src: 'battle.html', out: 'battle.html', url: '/battle' },
  { src: 'daily/index.html', out: 'daily/index.html', url: '/daily/' },
  { src: 'public/me/index.html', out: 'me/index.html', url: '/me/' },
  { src: 'public/about/index.html', out: 'about/index.html', url: '/about/' },
  { src: 'public/contact/index.html', out: 'contact/index.html', url: '/contact/' },
  { src: 'public/privacy/index.html', out: 'privacy/index.html', url: '/privacy/' },
  { src: 'public/terms/index.html', out: 'terms/index.html', url: '/terms/' },
  { src: 'public/how-to-play/index.html', out: 'how-to-play/index.html', url: '/how-to-play/' },
  { src: 'rank/index.html', out: 'rank/index.html', url: '/rank/' },
  { src: 'stats/index.html', out: 'stats/index.html', url: '/stats/' },
  { src: 'games/sequence-memory/index.html', out: 'games/sequence-memory/index.html', url: '/games/sequence-memory/' },
  { src: 'games/sequence-memory/lobby/index.html', out: 'games/sequence-memory/lobby/index.html', url: '/games/sequence-memory/lobby/' },
  { src: 'games/number-recall/index.html', out: 'games/number-recall/index.html', url: '/games/number-recall/' },
  { src: 'games/number-recall/lobby/index.html', out: 'games/number-recall/lobby/index.html', url: '/games/number-recall/lobby/' },
  { src: 'games/chimp-test/index.html', out: 'games/chimp-test/index.html', url: '/games/chimp-test/' },
  { src: 'games/chimp-test/lobby/index.html', out: 'games/chimp-test/lobby/index.html', url: '/games/chimp-test/lobby/' },
  { src: 'games/emoji-ghost/index.html', out: 'games/emoji-ghost/index.html', url: '/games/emoji-ghost/' },
  { src: 'games/emoji-ghost/lobby/index.html', out: 'games/emoji-ghost/lobby/index.html', url: '/games/emoji-ghost/lobby/' },
  { src: 'games/color-recall/index.html', out: 'games/color-recall/index.html', url: '/games/color-recall/' },
  { src: 'games/color-recall/lobby/index.html', out: 'games/color-recall/lobby/index.html', url: '/games/color-recall/lobby/' },
  { src: 'games/word-recall/index.html', out: 'games/word-recall/index.html', url: '/games/word-recall/' },
  { src: 'games/word-recall/lobby/index.html', out: 'games/word-recall/lobby/index.html', url: '/games/word-recall/lobby/' },
  { src: 'games/card-match/index.html', out: 'games/card-match/index.html', url: '/games/card-match/' },
  { src: 'games/card-match/lobby/index.html', out: 'games/card-match/lobby/index.html', url: '/games/card-match/lobby/' },
  { src: 'public/play/index.html', out: 'play/index.html', url: '/play/' },
  { src: 'public/daily-mix/index.html', out: 'daily-mix/index.html', url: '/daily-mix/' },
  { src: 'public/blog/memory-training-games/index.html', out: 'blog/memory-training-games/index.html', url: '/blog/memory-training-games/' },
  // MD2-21：/leaderboard/ 补路径式本地化页（源码保留 noindex,follow，不入 sitemap）
  { src: 'public/leaderboard/index.html', out: 'leaderboard/index.html', url: '/leaderboard/' },
  // MD2-20：/games/ 七款游戏总目录（此前 404）
  { src: 'public/games/index.html', out: 'games/index.html', url: '/games/' },
];

const RING = [
  ['en', ''],
  ['de', '/de'],
  ['es', '/es'],
  ['fr', '/fr'],
  ['zh-CN', '/zh'],
  ['ja', '/ja'],
  ['x-default', ''],
];

test('10 个核心页都有完整的 7 行路径式 hreflang 环（不再用 ?lang=）', () => {
  for (const p of PAGES) {
    const html = fs.readFileSync(path.join(ROOT, p.src), 'utf8');
    assert.ok(!/hreflang="[^"]*"[^>]*\?lang=/.test(html), `${p.src} 仍有 ?lang= 形式的 hreflang`);
    for (const [hl, prefix] of RING) {
      const href = ORIGIN + prefix + p.url;
      const needle = `hreflang="${hl}" href="${href}"`;
      assert.ok(html.includes(needle), `${p.src} 缺 hreflang ${hl} → ${href}`);
    }
    const count = (html.match(/hreflang="/g) || []).length;
    assert.equal(count, 7, `${p.src} hreflang 应恰好 7 条，实际 ${count}`);
    // canonical 必须指向英文规范 URL 自身
    assert.ok(html.includes(`rel="canonical" href="${ORIGIN}${p.url}"`), `${p.src} canonical 不是 ${ORIGIN}${p.url}`);
  }
});

test('语言跳转壳已删除，/zh/ 等不再 301 到 ?lang=', () => {
  for (const l of LANGS) {
    const shell = path.join(ROOT, 'public', l, 'index.html');
    assert.ok(!fs.existsSync(shell), `public/${l}/index.html 跳转壳应已删除（现在是构建期生成的真实本地化页）`);
  }
  const redirects = fs.readFileSync(path.join(ROOT, 'public/_redirects'), 'utf8');
  for (const l of ['zh', 'ja', 'de', 'es', 'fr']) {
    assert.ok(!new RegExp(`^/${l}/\\s+\\/\\?lang=${l}`, 'm').test(redirects), `_redirects 不应再把 /${l}/ 301 到 ?lang=${l}`);
  }
  // MEM-REBOOT Wave 3：站内零 301/302，历史 /en/*、/j/*、旧游戏与 how-to-play 跳转全部撤除
  assert.equal(redirects.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).length, 0,
    '_redirects 活跃规则必须为 0');
});

test('构建链已接入 gen-core-locales.mjs，且覆盖 10 个核心页 × 5 语言', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  for (const key of ['build', 'build:beta']) {
    const script = pkg.scripts[key];
    assert.ok(script.includes('node scripts/gen-core-locales.mjs'), `${key} 未调用 gen-core-locales.mjs`);
    const gi = script.indexOf('node scripts/gen-core-locales.mjs');
    const fi = script.indexOf('filter-sitemap.mjs');
    assert.ok(gi > 0 && fi > gi, `${key} 中 gen-core-locales 必须在 filter-sitemap 之前执行`);
  }
  const gen = fs.readFileSync(path.join(ROOT, 'scripts/gen-core-locales.mjs'), 'utf8');
  for (const p of PAGES) {
    assert.ok(gen.includes(`out: '${p.out}'`), `gen-core-locales.mjs 缺页面 ${p.out}`);
  }
  for (const l of ['zh', 'ja', 'de', 'es', 'fr']) {
    assert.ok(gen.includes(`code: '${l}'`), `gen-core-locales.mjs 缺语言槽 ${l}`);
  }
});

test('sitemap.xml：12 个可索引落地页 × 6 语言 = 72 条 + 9 个单语页，每条带 7 行互链', () => {
  // MD2-21：/leaderboard/ 仍是 noindex,follow，只做本地化页与 hreflang 环，不进 sitemap
  const SITEMAP_PAGES = PAGES.filter((p) => !['/battle', '/daily/', '/me/', '/leaderboard/'].includes(p.url));
  const sm = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
  assert.ok(sm.includes('xmlns:xhtml="http://www.w3.org/1999/xhtml"'), 'sitemap 缺 xhtml 命名空间');
  const clean = sm.replace(/<!--[\s\S]*?-->/g, '');
  const blocks = [...clean.matchAll(/<url>[\s\S]*?<\/url>/g)].map((m) => m[0]);
  assert.equal(blocks.length, SITEMAP_PAGES.length * 6, `应有 ${SITEMAP_PAGES.length * 6} 个 <url>，实际 ${blocks.length}`);
  for (const prefix of ['', '/de', '/es', '/fr', '/zh', '/ja']) {
    assert.ok(!blocks.some((b) => b.includes(`<loc>${ORIGIN + prefix}/battle</loc>`)), `sitemap 不应再收录裸 ${prefix}/battle`);
  }
  for (const p of SITEMAP_PAGES) {
    for (const [, prefix] of RING.slice(0, 6)) {
      const loc = ORIGIN + prefix + p.url;
      assert.ok(blocks.some((b) => b.includes(`<loc>${loc}</loc>`)), `sitemap 缺 <loc>${loc}</loc>`);
    }
  }
  const EXTRA_URLS = new Set([]);
  for (const b of blocks) {
    const loc = /<loc>([^<]+)<\/loc>/.exec(b)[1];
    const pathFromOrigin = loc.slice(ORIGIN.length);
    if (EXTRA_URLS.has(pathFromOrigin)) { assert.equal((b.match(/xhtml:link /g) || []).length, 0, '新增单语页不应有 hreflang 环'); continue; }
    assert.equal((b.match(/xhtml:link /g) || []).length, 7, '每个 <url> 应有 7 条 xhtml:link');
    let p = loc.slice(ORIGIN.length);
    const lm = p.match(/^\/(zh|ja|de|es|fr)(\/.*)?$/);
    if (lm) p = lm[2] || '/';
    for (const [hl, prefix] of RING) {
      assert.ok(b.includes(`hreflang="${hl}" href="${ORIGIN + prefix + p}"`), `sitemap 互链不符：${loc} 应带 ${hl} → ${ORIGIN + prefix + p}`);
    }
  }
});

test('六语字典包含新增核心页键，且不是英文复制（抽样）', () => {
  const dicts = {};
  for (const l of LANGS) {
    dicts[l] = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/i18n', `${l}.json`), 'utf8'));
  }
  const get = (o, k) => k.split('.').reduce((a, p) => (a == null ? undefined : a[p]), o);
  const keys = ['seo.home.title', 'seo.home.desc', 'seo.battle.title', 'seo.daily.title', 'seo.lobby.title', 'seo.howto.title', 'seo.blog.title', 'daily.h1', 'daily.start', 'lobby_ui.h1_main', 'lobby_ui.blurb', 'howto.h1', 'blog.crumb_here', 'home_v4.quiz_title'];
  for (const k of keys) {
    const en = get(dicts.en, k);
    assert.ok(typeof en === 'string' && en.length > 0, `en 字典缺 ${k}`);
    for (const l of ['zh', 'ja', 'de', 'es', 'fr']) {
      const v = get(dicts[l], k);
      assert.ok(typeof v === 'string' && v.length > 0, `${l} 字典缺 ${k}`);
      assert.notEqual(v, en, `${l}.${k} 与英文相同，疑似未翻译`);
    }
  }
});

test('i18n 运行时：路径式切语言 + 本地化页内链补齐', () => {
  const js = fs.readFileSync(path.join(ROOT, 'public/i18n/i18n.js'), 'utf8');
  for (const needle of ['function stripLangPrefix', 'function localizedHref', 'function localizeLinks', 'LOCALIZED_QUIZ', 'window.location.assign(navTarget)', 'window.__I18N_CONFIG__']) {
    assert.ok(js.includes(needle), `i18n.js 缺 ${needle}`);
  }
  // 18 个本地化 quiz slug 必须一个不少（P1-2 新增 star-wars / pokemon）
  for (const slug of ['capitals', 'christmas', 'countries', 'disney', 'flags', 'food', 'harry-potter', 'human-body', 'marvel', 'movies', 'music', 'periodic-table', 'pokemon', 'sports', 'star-wars', 'us-presidents', 'us-states', 'world-war']) {
    assert.ok(js.includes(`'${slug}'`), `i18n.js LOCALIZED_QUIZ 缺 ${slug}`);
  }
  // 核心页本地化产物只在构建期生成，源码树里不应有手抄的 public/<lang>/train.html
  for (const l of ['zh', 'ja', 'de', 'es', 'fr']) {
    assert.ok(!fs.existsSync(path.join(ROOT, 'public', l, 'train.html')), `不应手抄 public/${l}/train.html（由 gen-core-locales 生成到 dist）`);
  }
});

test('教师端已下线：无 /teacher/ 页面源文件、sitemap 无 teacher、_redirects 301 回首页', () => {
  assert.ok(!fs.existsSync(path.join(ROOT, 'public/teacher/index.html')), 'public/teacher/index.html 应已删除');
  assert.ok(!fs.existsSync(path.join(ROOT, 'public/js/teacher.js')), 'public/js/teacher.js 应已删除');
  const gen = fs.readFileSync(path.join(ROOT, 'scripts/gen-core-locales.mjs'), 'utf8');
  assert.ok(!gen.includes("out: 'teacher/index.html'"), 'gen-core-locales 不应再生成 teacher 页');
  const sm = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
  assert.ok(!sm.includes('/teacher/'), 'sitemap 不应含 /teacher/');
  const redirects = fs.readFileSync(path.join(ROOT, 'public/_redirects'), 'utf8');
  const active = redirects.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  assert.ok(!active.some((l) => /teacher/.test(l)), '_redirects 应已无 teacher 跳转（站内零 301）');
  // 首页（含导航/页脚）与 i18n LOCALIZED_PATHS 不再出现 teacher 入口
  const home = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(!/href="\/teacher\/?"/.test(home), 'index.html 不应再有 /teacher/ 链接');
  assert.ok(!/nav_teachers|nav\.teacher"/.test(home), 'index.html 不应再引用 teacher i18n 键');
  const js = fs.readFileSync(path.join(ROOT, 'public/i18n/i18n.js'), 'utf8');
  assert.ok(!js.includes("'/teacher/'"), 'i18n.js LOCALIZED_PATHS 不应再有 /teacher/');
});

test('daily 动态文案节点用 data-i18n-static，避免被运行时 applyToDOM 覆盖', () => {
  const html = fs.readFileSync(path.join(ROOT, 'daily/index.html'), 'utf8');
  assert.ok(/id="kdDate"[^>]*data-i18n-static="daily\.today"/.test(html), 'kdDate 应是 data-i18n-static');
  assert.ok(/id="kdVerdict"[^>]*data-i18n-static="daily\.verdict_init"/.test(html), 'kdVerdict 应是 data-i18n-static');
  // i18n.js 的 applyToDOM 不应处理 data-i18n-static（否则 MutationObserver 60ms 后会冲掉 JS 写入的动态文本）
  const js = fs.readFileSync(path.join(ROOT, 'public/i18n/i18n.js'), 'utf8');
  assert.ok(!js.includes("querySelectorAll('[data-i18n-static]')"), 'i18n.js 不应在 applyToDOM 里处理 data-i18n-static');
});
