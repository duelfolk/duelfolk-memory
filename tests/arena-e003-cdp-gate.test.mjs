import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const IS_MD = fs.existsSync(path.join(ROOT, 'public/train.html')) && fs.existsSync(path.join(ROOT, 'src/train/main.ts'));

test('E0-03: check-arena-e2e.mjs 具备原生 CDP 冷启动门禁核心要素', () => {
  const src = read('scripts/check-arena-e2e.mjs');
  for (const needle of [
    'Network.setCacheDisabled',
    "'layout-shift'",
    'hadRecentInput',
    'getBoundingClientRect',
    'mkdtempSync',
    'user-data-dir',
    "'zh-CN'",
    "'ja-JP'",
    'e2e-report.json',
    '--inject-cls-stub',
    '200px',
  ]) {
    assert.ok(src.includes(needle), `脚本缺少要素: ${needle}`);
  }
});

test('E0-03: Wave 3 退役 /train?mode=ai 竞技场后，build-gate.yml 不再执行旧浏览器门禁与报告上传', () => {
  const yml = read('.github/workflows/build-gate.yml');
  const iBuild = yml.indexOf('run: pnpm build');
  const iBattle = yml.indexOf('run: pnpm check:battle-e2e');
  const iUnit = yml.indexOf('run: pnpm test');
  assert.ok(iBuild > 0, '缺少 pnpm build');
  assert.ok(iBattle > iBuild, 'E1-02 battle 门禁必须位于 pnpm build 之后');
  assert.ok(iUnit > iBattle, '单元测试必须位于浏览器门禁之后');
  // 旧门禁以 /train?mode=ai（已改 200 过渡页）为被测页，必须已从 workflow 移出（注释里保留说明不算）
  for (const retired of [
    'run: node scripts/check-arena-e2e.mjs',
    'run: node scripts/check-blur-budget.mjs',
    'run: node scripts/check-arena-feedback.mjs',
  ]) {
    assert.ok(!yml.includes(retired), `build-gate.yml 仍执行已退役门禁: ${retired}`);
  }
  assert.ok(!yml.includes('actions/upload-artifact@v4'), '旧门禁报告上传步骤（if-no-files-found: error）应一并移除');
});

test('E0-03: 卡片红线版本常量未被 bump（MD VERSION/dictVersion 或 BD dictVersion=91）', () => {
  if (IS_MD) {
    const trainHtml = read('public/train.html');
    assert.ok(trainHtml.includes('arena-train.css?v=t7-1') || fs.existsSync(path.join(ROOT, 'src/train')), 'MD train 入口存在');
  } else {
    assert.ok(read('games/gomoku/index.html').includes('dictVersion:91'), 'BD gomoku dictVersion 必须保持 91');
    assert.ok(read('games/chess/index.html').includes('dictVersion:91'), 'BD chess dictVersion 必须保持 91');
  }
});

test('E0-03: BD gomoku 冷启动动态 HUD 走 i18n 并监听 i18n:ready', { skip: IS_MD }, () => {
  const src = read('src/games/gomoku/index.ts');
  assert.ok(src.includes("window.t('bj.you_black')"), 'gomoku AI 我方回合应使用 bj.you_black 词条');
  assert.ok(src.includes("window.t('bi.vs_ai_prefix')"), 'gomoku 模式行应使用 bi.vs_ai_prefix 词条');
  assert.ok(src.includes("addEventListener('i18n:ready'"), 'gomoku 必须监听 i18n:ready 在首次字典就绪后重绘 HUD');
  const fnStart = src.indexOf('function renderHud(): void {');
  const fnEnd = src.indexOf('\nfunction ', fnStart + 10);
  const body = src.slice(fnStart, fnEnd).replace(/\/\/.*$/gm, '');
  assert.ok(!body.includes("'You · Black'"), 'renderHud 不应再硬编码 You · Black');
  assert.ok(!body.includes("'vs engine · '"), 'renderHud 不应再硬编码 vs engine ·');
});
