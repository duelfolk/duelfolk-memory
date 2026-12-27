/* E1-06：MD /daily/ 副标题六语重绘 + UTC 日界日期/倒计时契约（jsdom 驱动真实内联脚本） */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML = fs.readFileSync(path.join(ROOT, 'public/daily/index.html'), 'utf8');
const N = 10;

const EXPECTED_SUB = {
  zh: '十道题。一次机会。全世界今天都是同一套题。',
  en: 'Ten questions. One attempt. Everyone in the world gets the same set today.',
  ja: '10問。1回限りの挑戦。世界中の全員が今日同じ問題セットに挑みます。',
  es: 'Diez preguntas. Un intento. Todo el mundo recibe el mismo set hoy.',
  fr: "Dix questions. Une seule tentative. Tout le monde reçoit la même série aujourd'hui.",
  de: 'Zehn Fragen. Ein Versuch. Alle auf der Welt bekommen heute dasselbe Set.',
};

const QUESTIONS = Array.from({ length: N }, (_, i) => ({
  qid: `q${i + 1}`, cat: 'science', q: `Q${i + 1}?`,
  options: ['A0', 'B1', 'C2', 'D3'], answer: 0, explain: `e${i + 1}`,
}));

function mainInlineScript(html) {
  const blocks = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  return blocks.filter((s) => s.includes('function boot()') && s.includes('kdaily/submit')).join('\n');
}
function stripScriptsToMain(html) {
  const main = mainInlineScript(html);
  assert.ok(main, 'main inline script found');
  return html.replace(/<script(?:\s[^>]*)?>[\s\S]*?<\/script>/g, '') + `<script>${main}</script>`;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 4000, step = 20) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (fn()) return true; await sleep(step); }
  return false;
}
function hmsToSec(s) {
  const m = /^(\d+):(\d{2}):(\d{2})$/.exec(String(s || '').trim());
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : NaN;
}

function openDaily({ lang = 'zh', url, todayData, withHeaders = true, getLang }) {
  const calls = [];
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(e.message));
  let curLang = lang;
  const dom = new JSDOM(stripScriptsToMain(HTML), {
    runScripts: 'dangerously', pretendToBeVisual: true,
    url: url || `https://www.memoryduel.com/daily/?lang=${lang}`,
    virtualConsole: vc,
    beforeParse(window) {
      window.scrollTo = () => {};
      window.i18n = {
        getLang: () => (getLang ? getLang() : curLang),
        // 模拟词典未就绪时 daily.sub 回退英文；页面必须靠内联六语表避免英文副标题
        t: (key, vars, lg, fb) => (key === 'daily.sub' ? EXPECTED_SUB.en : (fb || key)),
      };
      window.fetch = async (u, opt = {}) => {
        calls.push(String(u));
        const data = String(u).includes('/api/md/session')
          ? { ok: true, data: { pid: 'p1', token: 't1' } }
          : String(u).includes('/api/md/kdaily/today')
            ? { ok: true, data: todayData }
            : { ok: true, data: {} };
        const resp = { ok: true, status: 200, json: async () => data };
        if (withHeaders) {
          resp.headers = { get: (k) => (String(k).toLowerCase() === 'date' ? new Date().toUTCString() : null) };
        }
        return resp;
      };
    },
  });
  return {
    dom, window: dom.window, doc: dom.window.document, calls, errors,
    setLang: (l) => { curLang = l; },
    close: () => dom.window.close(),
  };
}

test('E1-06 MD static red lines: dictVersion:94, data-i18n-static, dayNo, p0-6 no boot literal overwrite', () => {
  assert.ok(HTML.includes('dictVersion:94,'), 'dictVersion stays 94');
  assert.match(HTML, /id="kdDate"[^>]*data-i18n-static="daily\.today"/);
  assert.ok(HTML.includes('id="kdSub" data-i18n-static="daily.sub"'), 'kdSub keeps data-i18n-static');
  assert.ok(!HTML.includes("$('kdSub').textContent ="), 'p0-6 guard respected');
  assert.ok(HTML.includes("var base = Date.UTC(2026, 0, 1);"), 'dayNo base formula unchanged');
  assert.ok(HTML.includes('function boot()') && HTML.includes('kdaily/submit'));
});

test('E1-06 MD zh on /daily/?lang=zh has Chinese subtitle and exact ISO API date, survives dict-late i18n events', { timeout: 15000 }, async () => {
  const dateIso = new Date().toISOString().slice(0, 10);
  const h = openDaily({ lang: 'zh', todayData: { date: dateIso, questions: QUESTIONS, windowMs: 15000, streak: 0, players: 5, top: [] } });
  try {
    const expectedNo = '#' + (Math.round((Date.parse(dateIso + 'T00:00:00Z') - Date.UTC(2026, 0, 1)) / 86400000) + 1);
    assert.ok(await until(() => h.doc.getElementById('kdDate')?.textContent === dateIso && h.doc.getElementById('kdNo')?.textContent === expectedNo));
    assert.equal(h.doc.getElementById('kdDate').textContent, dateIso, 'kdDate uses API ISO date');
    assert.equal(h.doc.getElementById('kdNo').textContent, expectedNo);
    assert.equal(h.doc.getElementById('kdSub').textContent, EXPECTED_SUB.zh);
    const c1 = hmsToSec(h.doc.getElementById('kdCountdown').textContent);
    assert.ok(Number.isFinite(c1) && c1 >= 0 && c1 <= 86400, `countdown valid HH:MM:SS, got ${c1}`);
    // 模拟词典晚到：先派 ready（词典 t 仍回英文）再派 change，副标题均不得变英文
    h.window.dispatchEvent(new h.window.CustomEvent('i18n:ready', { detail: { lang: 'zh' } }));
    h.window.dispatchEvent(new h.window.CustomEvent('i18n:change', { detail: { lang: 'zh' } }));
    await sleep(50);
    assert.equal(h.doc.getElementById('kdSub').textContent, EXPECTED_SUB.zh, 'no EN flashback after i18n events');
    const todayCalls = h.calls.filter((u) => u.includes('/api/md/kdaily/today')).length;
    assert.equal(todayCalls, 1, 'i18n events do not refetch today');
    assert.deepEqual(h.errors, []);
  } finally { h.close(); }
});

test('E1-06 MD all 6 languages subtitle non-empty & accurate; i18n:change switches without extra fetch (no headers mock)', { timeout: 20000 }, async () => {
  const dateIso = '2026-12-22';
  const langs = ['en', 'zh', 'ja', 'es', 'fr', 'de'];
  for (const l of langs) {
    let active = l;
    const h = openDaily({
      lang: l, withHeaders: false,
      url: l === 'ja' ? 'https://www.memoryduel.com/ja/daily/' : `https://www.memoryduel.com/daily/?lang=${l}`,
      todayData: { date: dateIso, questions: QUESTIONS, windowMs: 15000, streak: 1, players: 3, top: [] },
      getLang: () => active,
    });
    try {
      assert.ok(await until(() => h.doc.getElementById('kdDate')?.textContent === dateIso), `${l} boot done`);
      assert.equal(h.doc.getElementById('kdSub').textContent, EXPECTED_SUB[l], `${l} subtitle exact`);
      if (l !== 'en') assert.notEqual(h.doc.getElementById('kdSub').textContent, EXPECTED_SUB.en, `${l} not EN`);
      assert.equal(h.doc.getElementById('kdNo').textContent, '#356');
      // 切语言：事件驱动重绘，不发额外请求
      active = l === 'fr' ? 'de' : 'fr';
      h.window.dispatchEvent(new h.window.CustomEvent('i18n:change', { detail: { lang: active } }));
      await sleep(30);
      assert.equal(h.doc.getElementById('kdSub').textContent, EXPECTED_SUB[active], `${l}->${active} subtitle updated`);
      assert.equal(h.calls.filter((u) => u.includes('/api/md/kdaily/today')).length, 1);
      assert.deepEqual(h.errors, [], `${l} no jsdom errors`);
    } finally { h.close(); }
  }
});

test('E1-06 MD countdown honors explicit API resetAt within 2s and rolls past stale date forward', { timeout: 10000 }, async () => {
  const targetMs = Date.now() + 5 * 3600 * 1000 + 12 * 1000;
  const dateIso = new Date().toISOString().slice(0, 10);
  const h = openDaily({
    lang: 'en',
    todayData: { date: dateIso, resetAt: new Date(targetMs).toISOString(), questions: QUESTIONS, windowMs: 15000, top: [] },
  });
  try {
    assert.ok(await until(() => h.doc.getElementById('kdDate')?.textContent === dateIso));
    await sleep(120);
    const sec = hmsToSec(h.doc.getElementById('kdCountdown').textContent);
    const expected = Math.floor((targetMs - Date.now()) / 1000);
    assert.ok(Math.abs(sec - expected) <= 2, `countdown ${sec}s vs API resetAt ${expected}s (diff <=2s)`);
    assert.equal(h.doc.getElementById('kdSub').textContent, EXPECTED_SUB.en);
    assert.deepEqual(h.errors, []);
  } finally { h.close(); }
});
