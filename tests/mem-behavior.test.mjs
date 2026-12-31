/**
 * MEM-REBOOT 行为级测试（jsdom 驱动 renderRound）
 * 覆盖：7 款展示时长公式；emoji-ghost 选项作答；sequence-memory 逐格作答；
 *       chimp-test 升序作答；取消时 Promise 必须 resolve(null)（不悬空）。
 * 只读代码，不调用任何网络接口。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html lang="en"><body><main id="stage"></main></body></html>', {
  url: 'https://www.memoryduel.com/games/sequence-memory/',
  pretendToBeVisual: true,
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
globalThis.CustomEvent = dom.window.CustomEvent;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 1);
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

const { renderRound, stimulusShowMs } = await import('../src/mem/game-ui.js');

const stage = document.getElementById('stage');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms, label) {
  const t0 = Date.now();
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() - t0 > ms) throw new Error(`timeout waiting for ${label}`);
    await sleep(10);
  }
}
const baseOptions = { timing: { showMs: 540 }, lang: 'en', anchor: async () => {}, onShown: async () => {} };

test('行为：stimulusShowMs 与 7 款展示时长公式一致', () => {
  assert.equal(stimulusShowMs({ game: 'number-recall', len: 2 }), 900);
  assert.equal(stimulusShowMs({ game: 'number-recall', len: 9 }), 2700);
  assert.equal(stimulusShowMs({ game: 'sequence-memory', len: 3 }), 1710);
  assert.equal(stimulusShowMs({ game: 'chimp-test', len: 1 }), 1500);
  assert.equal(stimulusShowMs({ game: 'chimp-test', len: 6 }), 1920);
  assert.equal(stimulusShowMs({ game: 'emoji-ghost', len: 2 }), 1100);
  assert.equal(stimulusShowMs({ game: 'color-recall', len: 4 }), 2280);
  assert.equal(stimulusShowMs({ game: 'word-recall', len: 6, lang: 'zh' }), 2400);
  assert.equal(stimulusShowMs({ game: 'word-recall', len: 6, lang: 'en' }), 2700);
  assert.equal(stimulusShowMs({ game: 'card-match', len: 8 }), 250);
});

test('行为：emoji-ghost 展示 4 个选项，点击第 3 个 → answer=2', async () => {
  stage.replaceChildren();
  const p = renderRound(stage, {
    game: 'emoji-ghost', level: 1, len: 3,
    grid: ['🍎', '🍌', '🍇'], options: ['🍎', '🍌', '🍇', '🍉'],
  }, baseOptions);
  const btns = await waitFor(() => {
    const n = document.querySelectorAll('.mem-option');
    return n.length === 4 ? n : null;
  }, 4000, '.mem-option x4');
  btns[2].click();
  const res = await p;
  assert.equal(res.answer, 2, '应返回被点选项的下标');
  assert.ok(typeof res.ms === 'number' && res.ms >= 0, '需返回作答耗时 ms');
});

test('行为：sequence-memory 展示后点 3 个格子 → 按点击顺序返回 answer', async () => {
  stage.replaceChildren();
  const p = renderRound(stage, {
    game: 'sequence-memory', level: 1, len: 3, grid: 3,
    frames: [{ t: 0, cell: 0 }, { t: 570, cell: 4 }, { t: 1140, cell: 8 }],
  }, baseOptions);
  const cells = await waitFor(() => {
    const n = document.querySelectorAll('.mem-grid.is-interactive .mem-cell');
    return n.length === 9 ? n : null;
  }, 5000, 'interactive 3x3 grid');
  cells[0].click(); cells[4].click(); cells[8].click();
  const res = await p;
  assert.deepEqual(res.answer, [0, 4, 8]);
});

test('行为：chimp-test 5×5 点两个数字格 → 返回两个格号', async () => {
  stage.replaceChildren();
  const p = renderRound(stage, {
    game: 'chimp-test', level: 1, len: 2, grid: 5,
    frames: [{ t: 0, cell: 3, label: 1 }, { t: 320, cell: 17, label: 2 }],
  }, baseOptions);
  const cells = await waitFor(() => {
    const n = document.querySelectorAll('.mem-grid.is-interactive .mem-cell');
    return n.length === 25 ? n : null;
  }, 5000, 'interactive 5x5 grid');
  cells[3].click(); cells[17].click();
  const res = await p;
  assert.deepEqual(res.answer, [3, 17]);
});

test('行为：展示中取消 → renderRound 必须 resolve(null)，不悬空', async () => {
  stage.replaceChildren();
  let cancel = null;
  const signal = { cancelled: false, onCancel(fn) { cancel = fn; return () => { cancel = null; }; } };
  const p = renderRound(stage, {
    game: 'sequence-memory', level: 1, len: 3, grid: 3,
    frames: [{ t: 0, cell: 0 }, { t: 570, cell: 4 }, { t: 1140, cell: 8 }],
  }, { ...baseOptions, signal });
  setTimeout(() => { signal.cancelled = true; if (cancel) cancel(); }, 60);
  const res = await p;
  assert.equal(res, null);
});

test('行为：number-recall 输入 3 位数字并提交 → answer 为字符串', async () => {
  stage.replaceChildren();
  const p = renderRound(stage, {
    game: 'number-recall', level: 1, len: 3,
    frames: [{ t: 0, digit: '4' }, { t: 300, digit: '1' }, { t: 600, digit: '7' }],
  }, baseOptions);
  const input = await waitFor(() => document.querySelector('.mem-input'), 5000, '.mem-input');
  input.value = '417';
  const form = document.querySelector('.mem-form');
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  const res = await p;
  assert.equal(res.answer, '417');
});

test('行为：word-recall 按序点两个词 → answer 为 choices 下标数组', async () => {
  stage.replaceChildren();
  const p = renderRound(stage, {
    game: 'word-recall', level: 1, len: 2, lang: 'en',
    frames: [{ t: 0, word: 'apple' }, { t: 450, word: 'river' }],
    choices: ['apple', 'river', 'cloud'],
  }, baseOptions);
  const btns = await waitFor(() => {
    const n = document.querySelectorAll('.mem-wordchoice');
    return n.length === 3 ? n : null;
  }, 5000, '.mem-wordchoice x3');
  btns[0].click(); btns[1].click();
  const res = await p;
  assert.deepEqual(res.answer, [0, 1]);
});

test('行为：color-recall 选色+点格两步 → answer 为 {cell,color} 数组', async () => {
  stage.replaceChildren();
  const p = renderRound(stage, {
    game: 'color-recall', level: 1, len: 2, grid: 3,
    palette: ['#E6194B', '#3CB44B', '#4363D8'],
    frames: [{ t: 0, cell: 0, color: 0 }, { t: 570, cell: 4, color: 1 }],
  }, baseOptions);
  const sw = await waitFor(() => {
    const n = document.querySelectorAll('.mem-swatch');
    return n.length === 3 ? n : null;
  }, 5000, '.mem-swatch x3');
  const cells = document.querySelectorAll('.mem-grid.is-interactive .mem-cell');
  sw[0].click(); cells[0].click();
  sw[1].click(); cells[4].click();
  const res = await p;
  assert.deepEqual(res.answer, [{ cell: 0, color: 0 }, { cell: 4, color: 1 }]);
});

test('行为：card-match 两对翻完 → answer 为配对日志 [[i,j],...]', async () => {
  stage.replaceChildren();
  const p = renderRound(stage, {
    game: 'card-match', level: 1, rows: 2, cols: 2, pairCount: 2,
    deck: ['A', 'A', 'B', 'B'],
  }, baseOptions);
  const cards = await waitFor(() => {
    const n = document.querySelectorAll('.mem-card');
    return n.length === 4 ? n : null;
  }, 5000, '.mem-card x4');
  cards[0].click(); cards[1].click();
  await sleep(30);
  cards[2].click(); cards[3].click();
  const res = await p;
  assert.deepEqual(res.answer, [[0, 1], [2, 3]]);
});
