/**
 * W3–4 异步战书前端契约测试
 * ────────────────────────────────────────────────────────────────
 * 覆盖：
 *  1. 10 格成绩卡：share-card.js 的 grid/gridText 在 canvas 绘制路径生效（toSVG 已按 ⑥ 删除）
 *  2. 战书客户端：端点、鉴权头、漏斗埋点、不首屏建会话
 *  3. 三处入口（/play/、/battle、/daily/）均挂载且版本同步
 *  4. 六语 challenge.* 键齐全 + dictVersion == public/i18n/VERSION
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

function loadShareCard() {
  const src = read('public/shared/share-card.js');
  const sandbox = { console };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: 'share-card.js' });
  return sandbox.ShareCard;
}

/* ⑥ 2027-01-01：toSVG 第二渲染路径已删，成绩卡断言改为真跑 renderCard（线上唯一绘制路径），
   用记录型 ctx 抓「每格填了什么色、画了什么字」。 */
function recordCard(card, site = 'memory') {
  const SC = loadShareCard();
  const ctx = { font: '10px sans-serif', texts: [], fills: [] };
  ctx.measureText = (t) => {
    const m = /(\d+(?:\.\d+)?)px/.exec(ctx.font);
    const size = m ? Number(m[1]) : 10;
    let w = 0;
    for (const ch of Array.from(String(t))) {
      w += /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F]/.test(ch) ? size : size * 0.56;
    }
    return { width: w };
  };
  const noop = () => {};
  ctx.createLinearGradient = () => ({ addColorStop: noop });
  for (const k of ['beginPath', 'moveTo', 'lineTo', 'arcTo', 'arc', 'closePath', 'save', 'restore', 'stroke']) ctx[k] = noop;
  ctx.fillRect = () => {};
  ctx.fill = () => ctx.fills.push(ctx.fillStyle);
  ctx.fillText = (t) => ctx.texts.push(String(t));
  SC.renderCard({ getContext: () => ctx, width: 0, height: 0 }, card, site);
  return ctx;
}

test('10 格成绩卡（canvas 唯一路径）：grid + gridText 生效，10 格对错可辨', () => {
  const ctx = recordCard({
    game: 'knowledge-duel', icon: '⚔️', gameName: 'Knowledge Battle',
    title: '8 / 10', subtitle: '8/10 correct',
    grid: [true, true, true, true, true, true, true, true, false, false],
    gridText: '8/10', cta: 'Accept the challenge', url: 'https://www.memoryduel.com/r/abc234567',
  });
  assert.equal(ctx.fills.filter((c) => c === '#10B981').length, 8, '应画 8 个绿色对格');
  assert.equal(ctx.fills.filter((c) => c === '#EF4444').length, 2, '应画 2 个红色错格');
  assert.equal(ctx.texts.filter((t) => t === '✓').length, 8, '8 个对格各画一个 ✓');
  assert.equal(ctx.texts.filter((t) => t === '✕').length, 2, '2 个错格各画一个 ✕');
  assert.ok(ctx.texts.includes('8/10'), '应显示 gridText');
  assert.ok(ctx.texts.includes('Accept the challenge'), '应画出 CTA（单行、不被截断）');
});

test('normalizeGrid 补齐到 10 格且零改动存量卡', () => {
  const src = read('public/shared/share-card.js');
  // 纯函数经 module.exports 暴露；在 vm 沙箱里补 module 捕获
  const cap = { console };
  cap.window = cap;
  cap.module = { exports: {} };
  vm.createContext(cap);
  vm.runInContext(src, cap, { filename: 'share-card.js' });
  const g = cap.module.exports.normalizeGrid({ grid: [true, false] });
  assert.equal(g.cells.length, 10);
  assert.equal(g.cells[0], true);
  assert.equal(g.cells[9], false);
  assert.equal(cap.module.exports.normalizeGrid({ title: 'legacy' }), null);
});

test('战书客户端：端点/鉴权/漏斗齐备且不首屏建会话', () => {
  const src = read('public/js/challenge-report.mjs');
  assert.ok(src.includes("const API = '/api/md/challenge'"));
  assert.ok(src.includes("'/api/md/session'"), '仅在 ensureSession() 内建会话');
  assert.ok(src.includes("h['X-Player-ID'] = cred.pid"));
  assert.ok(src.includes("h['X-Player-Token'] = cred.token"));
  assert.ok(src.includes("window.MD_FUNNEL_TRACK === 'function'"));
  assert.ok(src.includes("track('start_duel'"));
  assert.ok(src.includes("track('finish_duel'"));
  assert.ok(src.includes("track('share'"));
  assert.ok(src.includes('export async function createChallengeAndGo'));
  assert.ok(src.includes('/submit'), '应有交卷端点');
  // 首屏 mount() 只读 GET，不调用 ensureSession
  const mountBody = src.slice(src.indexOf('async function mount('), src.indexOf('function runQuiz('));
  assert.ok(!mountBody.includes('ensureSession'), '首屏只读不得建会话');
});

test('战书入口继续挂载且版本同步（/play/ 过渡页已无战书卡）', () => {
  const battle = read('battle.html');
  assert.ok(battle.includes('/js/challenge-report.mjs?v=2'));
  assert.ok(battle.includes('id="bd-challenge"'));
  const daily = read('daily/index.html');
  assert.ok(daily.includes('/js/challenge-report.mjs?v=2'));
  assert.ok(daily.includes('id="kdChallenge"'));
  for (const s of [battle, daily]) {
    assert.ok(s.includes('dictVersion:102'), 'dictVersion 应同步到97');
  }
});

test('六语 challenge.* 键齐全且与 dictVersion 一致', () => {
  const version = read('public/i18n/VERSION').trim();
  assert.equal(version, '102');
  const en = JSON.parse(read('public/i18n/en.json'));
  const keys = Object.keys(en.challenge);
  assert.ok(keys.length >= 20, `challenge.* 应有 ≥20 键，实际 ${keys.length}`);
  for (const lang of ['en', 'zh', 'ja', 'es', 'fr', 'de']) {
    const d = JSON.parse(read(`public/i18n/${lang}.json`));
    assert.deepEqual(Object.keys(d.challenge).sort(), [...keys].sort(), `${lang} 键集应与 en 一致`);
    for (const k of keys) assert.ok(d.challenge[k] && typeof d.challenge[k] === 'string', `${lang}.challenge.${k} 非空`);
  }
});
