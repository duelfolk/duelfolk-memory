#!/usr/bin/env node
/**
 * Arena E2E 门禁（真实 Chromium CDP，零第三方依赖，Node >=22 内置 WebSocket）。
 *
 * 用法：
 *   node scripts/check-arena-e2e.mjs                          # 跑全部内置用例（本地静态预览 dist）
 *   node scripts/check-arena-e2e.mjs --only=lang-cold-start   # Memory /train 冷启动语言一致性 + 字典延迟 3s + CTA 语言
 *   node scripts/check-arena-e2e.mjs --only=cls-train         # Memory /train 390×844 / 360×640 CLS 与同构骨架高度差
 *   node scripts/check-arena-e2e.mjs --base-url=https://www.memoryduel.com --only=cls-train
 *
 * CI 离线可跑：对 /api/md/session、/api/md/duel/start、/api/md/quiz/bundle 做确定性拦截响应，
 * 请求本身的真实 URL / POST body 语言参数全部经 CDP 记录并作为断言依据；i18n 字典 JSON 走真实静态文件。
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)(?:=(.*))?$/);
  return m ? [m[1], m[2] === undefined ? true : m[2]] : null;
}).filter(Boolean));

const ONLY = args.only ? String(args.only).split(',').map((s) => s.trim()) : null;
const CLS_MAX = Number(args['cls-max'] || 0.05);
const SLEEP = (ms) => new Promise((r) => setTimeout(r, ms));

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.wav': 'audio/wav', '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml',
};

async function startStaticServer(distDir) {
  const server = http.createServer((req, res) => {
    try {
      const u = new URL(req.url || '/', 'http://127.0.0.1');
      let rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
      const tryPaths = [];
      if (!rel) tryPaths.push('index.html');
      else {
        tryPaths.push(rel);
        if (rel.endsWith('/')) tryPaths.push(rel + 'index.html');
        else { tryPaths.push(rel + '.html'); tryPaths.push(rel + '/index.html'); }
      }
      for (const p of tryPaths) {
        const abs = path.resolve(distDir, p);
        if (!abs.startsWith(distDir)) continue;
        if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
          const ext = path.extname(abs).toLowerCase();
          res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': 'no-store' });
          fs.createReadStream(abs).pipe(res);
          return;
        }
      }
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('not found');
    } catch (e) {
      res.writeHead(500); res.end(String(e));
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, origin: `http://127.0.0.1:${server.address().port}` };
}

function findChrome() {
  const cands = [args.chrome, process.env.CHROME_BIN, '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return c;
  return 'chromium';
}

const L10N_Q = {
  zh: { q: (n) => `第${n}题：地球上海洋面积最大的是哪一片海域？`, opts: ['太平洋', '大西洋', '印度洋', '北冰洋'] },
  ja: { q: (n) => `第${n}問：地球上で最も広い海はどれですか？`, opts: ['太平洋', '大西洋', 'インド洋', '北極海'] },
  es: { q: (n) => `Pregunta ${n}: ¿Cuál es el océano más extenso del planeta Tierra?`, opts: ['Océano Pacífico', 'Océano Atlántico', 'Océano Índico', 'Océano Ártico'] },
  fr: { q: (n) => `Question ${n} : quel est le plus vaste océan de la planète ?`, opts: ['Océan Pacifique', 'Océan Atlantique', 'Océan Indien', 'Océan Arctique'] },
  de: { q: (n) => `Frage ${n}: Welcher Ozean ist der größte Ozean auf der Erde?`, opts: ['Pazifischer Ozean', 'Atlantischer Ozean', 'Indischer Ozean', 'Nördlicher Eismeer'] },
  en: { q: (n) => `Question ${n}: Which ocean is the largest on planet Earth?`, opts: ['Pacific Ocean', 'Atlantic Ocean', 'Indian Ocean', 'Arctic Ocean'] },
};

function quizPayload(lang, count, thinkMs) {
  const L = L10N_Q[lang] || L10N_Q.en;
  const questions = Array.from({ length: count }, (_, i) => ({
    qid: `e2e-${lang}-${i}`, category: 'general', difficulty: 'medium',
    q: L.q(i + 1), options: L.opts.slice(), correct_index: 0, explain: L.q(i + 1),
  }));
  return {
    ok: true,
    data: {
      duelId: `e2e-duel-${lang}-${Date.now()}`, category: 'general',
      bot: questions.map(() => ({ thinkMs, option: 0, correct: true, gained: 10, streak: 1 })),
      hint: { maxPerDuel: 2, cost: 20 },
      questions, total: count,
    },
  };
}

class Cdp {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.handlers = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve());
      this.ws.addEventListener('error', (e) => reject(new Error('WS error: ' + (e.message || 'unknown'))));
    });
    this.ws.addEventListener('message', (ev) => {
      let msg;
      try { msg = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data)); } catch { return; }
      if (msg.id && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else p.resolve(msg.result || {});
      } else if (msg.method) {
        for (const h of this.handlers) h(msg);
      }
    });
  }
  on(fn) { this.handlers.push(fn); }
  async send(method, params = {}, sessionId) {
    await this.ready;
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params }));
      setTimeout(() => {
        if (this.pending.has(id)) { this.pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }
      }, 25000).unref();
    });
  }
  close() { try { this.ws.close(); } catch {} }
}

async function launchChrome() {
  const bin = findChrome();
  const userDir = fs.mkdtempSync('/tmp/arena-e2e-chrome-');
  const proc = spawn(bin, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--remote-debugging-port=0', `--user-data-dir=${userDir}`, 'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  const wsUrl = await new Promise((resolve, reject) => {
    let err = '';
    const t = setTimeout(() => reject(new Error('Chromium DevTools timeout\n' + err)), 20000);
    proc.stderr.on('data', (d) => {
      err += String(d);
      const m = err.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) { clearTimeout(t); resolve(m[1]); }
    });
    proc.on('exit', (code) => { clearTimeout(t); reject(new Error(`Chromium exited early (${code})\n${err}`)); });
  });
  const cdp = new Cdp(wsUrl);
  await cdp.ready;
  return { cdp, close: async () => { try { cdp.close(); } catch {} proc.kill('SIGKILL'); try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {} } };
}

async function openIsolatedPage(cdp, { locale = 'en-US', viewport = { w: 390, h: 844 }, dictDelayMs = 0, mockApi = true }) {
  const { browserContextId } = await cdp.send('Target.createBrowserContext');
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  await cdp.send('Network.enable', {}, sessionId);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: viewport.w, height: viewport.h, deviceScaleFactor: 2, mobile: true }, sessionId);
  await cdp.send('Emulation.setLocaleOverride', { locale }).catch(() => {});
  const locSafe = JSON.stringify(locale);
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `try{Object.defineProperty(navigator,'language',{get:function(){return ${locSafe}},configurable:true});Object.defineProperty(navigator,'languages',{get:function(){return [${locSafe},'en']},configurable:true});}catch(e){}`,
  }, sessionId);

  const net = { quiz: [], all: [], firstRealAt: 0 };
  let delayBudget = dictDelayMs > 0 ? 1 : 0;
  cdp.on((msg) => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === 'Network.requestWillBeSent') {
      const u = msg.params.request.url || '';
      net.all.push(u);
      if (u.includes('/api/md/quiz/bundle')) {
        try { net.quiz.push({ kind: 'bundle', lang: new URL(u).searchParams.get('lang'), url: u, t: Date.now() }); } catch {}
      }
    } else if (msg.method === 'Fetch.requestPaused') {
      const { requestId } = msg.params;
      const url = msg.params.request.url || '';
      const method = msg.params.request.method || 'GET';
      const post = msg.params.request.postData || '';
      const reply = (status, obj) => cdp.send('Fetch.fulfillRequest', {
        requestId, responseCode: status,
        responseHeaders: [{ name: 'content-type', value: 'application/json; charset=utf-8' }, { name: 'access-control-allow-origin', value: '*' }],
        body: Buffer.from(JSON.stringify(obj)).toString('base64'),
      }, sessionId).catch(() => {});
      if (/\/api\/md\//.test(url) && mockApi) {
        if (url.includes('/api/md/session')) { reply(200, { ok: true, data: { pid: 'e2e-pid', token: 'e2e-tok' } }); return; }
        if (url.includes('/api/md/duel/start')) {
          let body = {}; try { body = JSON.parse(post || '{}'); } catch {}
          const lang = String(body.lang || 'en');
          net.quiz.push({ kind: 'duel-start', lang, url, t: Date.now() });
          reply(200, quizPayload(lang, 12, 20000));
          return;
        }
        if (url.includes('/api/md/quiz/bundle')) {
          const lang = new URL(url).searchParams.get('lang') || 'en';
          reply(200, { ok: true, data: { total: 100, questions: quizPayload(lang, 100, 20000).data.questions } });
          return;
        }
        reply(200, { ok: true, data: {} });
        return;
      }
      if (delayBudget > 0 && /\/i18n\/zh(?:-CN)?\.json/.test(url)) {
        delayBudget--;
        SLEEP(dictDelayMs).then(() => cdp.send('Fetch.continueRequest', { requestId }, sessionId).catch(() => {}));
        return;
      }
      cdp.send('Fetch.continueRequest', { requestId }, sessionId).catch(() => {});
    }
  });
  const patterns = [];
  if (mockApi) patterns.push({ urlPattern: '*/api/md/*', requestStage: 'Request' });
  if (dictDelayMs > 0) patterns.push({ urlPattern: '*/i18n/*.json*', requestStage: 'Request' });
  if (patterns.length) await cdp.send('Fetch.enable', { patterns }, sessionId);

  const evaluate = async (expression) => {
    const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
    if (r.exceptionDetails) throw new Error('Eval error: ' + JSON.stringify(r.exceptionDetails).slice(0, 400));
    return r.result ? r.result.value : undefined;
  };
  const close = async () => {
    await cdp.send('Target.disposeBrowserContext', { browserContextId }).catch(() => {});
  };
  return { sessionId, evaluate, net, close };
}

async function waitFor(evaluate, fnBody, timeoutMs, label) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const v = await evaluate(fnBody).catch(() => false);
    if (v) return v;
    await SLEEP(80);
  }
  throw new Error('waitFor timeout (' + timeoutMs + 'ms): ' + label);
}

const RESULTS = [];
function report(name, ok, detail) {
  RESULTS.push({ name, ok, detail });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 500)) : ''));
}

async function runLangColdStart(origin) {
  const chrome = await launchChrome();
  const cases = [
    { locale: 'zh-CN', lang: 'zh', re: /[一-龯]/, marker: '第' },
    { locale: 'ja', lang: 'ja', re: /[぀-ヿ]/, marker: '問' },
    { locale: 'es', lang: 'es', re: /[áéíóúñ¿]/i, marker: '¿' },
    { locale: 'fr', lang: 'fr', re: /le plus vaste océan/i, marker: 'Question' },
    { locale: 'de', lang: 'de', re: /[äöüß]|Welcher Ozean/i, marker: 'Welcher Ozean' },
  ];
  try {
    for (const c of cases) {
      const p = await openIsolatedPage(chrome.cdp, { locale: c.locale, viewport: { w: 390, h: 844 }, mockApi: true });
      try {
        await chrome.cdp.send('Page.navigate', { url: `${origin}/train?mode=ai` }, p.sessionId);
        await waitFor(p.evaluate, `(() => {
          const q = document.getElementById('battleQuestion');
          const opts = document.querySelectorAll('#battleOptions .battle-opt[data-idx]');
          return opts.length >= 4 && q && q.textContent.trim().length > 3 && !document.getElementById('battleCard').classList.contains('is-skeleton');
        })()`, 9000, `首题渲染 ${c.lang}`);
        const snap = await p.evaluate(`(() => ({
          text: (document.getElementById('battleQuestion').textContent || '').trim(),
          uiLang: window.i18n && window.i18n.getLang ? window.i18n.getLang() : '',
          htmlLang: document.documentElement.lang || '',
        }))()`);
        const errs = [];
        if (!c.re.test(snap.text) || !snap.text.includes(c.marker)) errs.push('题面不含目标语言特征: ' + snap.text.slice(0, 60));
        if (/Which ocean is the largest|Which continent is the largest/.test(snap.text)) errs.push('题面回落英文: ' + snap.text.slice(0, 60));
        if (snap.uiLang !== c.lang) errs.push(`UI i18n 语言=${snap.uiLang} 期望=${c.lang}`);
        if (String(snap.htmlLang).toLowerCase().slice(0, 2) !== c.lang) errs.push(`<html lang>=${snap.htmlLang} 期望前缀=${c.lang}`);
        const badNet = p.net.quiz.filter((q) => q.lang !== c.lang);
        if (badNet.length) errs.push('出现非目标语言题目请求: ' + JSON.stringify(badNet.map((b) => b.kind + ':' + b.lang)));
        if (!p.net.quiz.length) errs.push('未捕获任何题目接口请求');
        report(`lang-cold-start:${c.locale}(/train?mode=ai 无 ?lang=)`, errs.length === 0, errs.length ? errs.join(' | ') : { firstText: snap.text.slice(0, 32), quizLangs: [...new Set(p.net.quiz.map((q) => q.lang))] });
      } finally { await p.close(); }
    }

    // 字典 3 秒延迟：前 2 秒不得出现英文题面，字典到达后渲染中文题
    {
      const p = await openIsolatedPage(chrome.cdp, { locale: 'zh-CN', viewport: { w: 390, h: 844 }, dictDelayMs: 3000, mockApi: true });
      try {
        const t0 = Date.now();
        await chrome.cdp.send('Page.navigate', { url: `${origin}/train?mode=ai` }, p.sessionId);
        const waitMs = Math.max(0, 2000 - (Date.now() - t0));
        await SLEEP(waitMs);
        const at2s = await p.evaluate(`(() => ({
          text: (document.getElementById('battleQuestion')?.textContent || '').trim(),
          realOpts: document.querySelectorAll('#battleOptions .battle-opt[data-idx]').length,
          hasEnglish: /Which ocean|Which continent|Question \\d/i.test(document.getElementById('battleQuestion')?.textContent || ''),
        }))()`);
        await waitFor(p.evaluate, `(() => {
          const q = document.getElementById('battleQuestion');
          return document.querySelectorAll('#battleOptions .battle-opt[data-idx]').length >= 4 && q && q.textContent.includes('第');
        })()`, 9000, '字典 3s 延迟后中文题渲染');
        // 验收：前 2 秒零英文题面；字典真正就绪（data-i18n-ready=true 且 i18n.getLang()==='zh'）后渲染中文题。
        // 注意：1.5s 超时兜底可能已用 navigator.language=zh 渲染中文题，故此处必须显式等待字典就绪再断言 uiLang。
        await waitFor(p.evaluate, `(() => document.documentElement.getAttribute('data-i18n-ready') === 'true' && window.i18n && window.i18n.getLang && window.i18n.getLang() === 'zh')()`, 9000, '3s 延迟字典真正就绪');
        await waitFor(p.evaluate, `(() => {
          const q = document.getElementById('battleQuestion');
          return document.querySelectorAll('#battleOptions .battle-opt[data-idx]').length >= 4 && q && /[一-龯]/.test(q.textContent || '') && !document.getElementById('battleCard').classList.contains('is-skeleton');
        })()`, 9000, '字典就绪后中文题渲染');
        const after = await p.evaluate(`({ text: document.getElementById('battleQuestion').textContent.trim(), uiLang: window.i18n?.getLang?.() || '', ready: document.documentElement.getAttribute('data-i18n-ready') })`);
        const errs = [];
        if (at2s.hasEnglish) errs.push('前 2 秒渲染了英文题面: ' + JSON.stringify(at2s));
        if (!/[一-龯]/.test(after.text) || after.uiLang !== 'zh' || after.ready !== 'true') errs.push('字典就绪后未渲染中文: ' + JSON.stringify(after));
        const badNet = p.net.quiz.filter((q) => q.lang !== 'zh');
        if (badNet.length) errs.push('延迟场景存在非 zh 拉题: ' + JSON.stringify(badNet.map((b) => b.lang)));
        report('lang-cold-start:i18n-dict-delay-3s(前2s零英文→后中文)', errs.length === 0, errs.length ? errs.join(' | ') : { at2sText: at2s.text.slice(0, 20) || '(骨架无文字)', afterText: after.text.slice(0, 24) });
      } finally { await p.close(); }
    }

    // CTA 语言保持：大厅 #kbAiBtn href 带 lang=zh 或 /zh/ 前缀；/zh/train 路径语言首题中文
    {
      const p = await openIsolatedPage(chrome.cdp, { locale: 'zh-CN', viewport: { w: 390, h: 844 }, mockApi: true });
      try {
        await chrome.cdp.send('Page.navigate', { url: `${origin}/games/knowledge-duel/lobby/?lang=zh` }, p.sessionId);
        await waitFor(p.evaluate, `(() => {
          const a = document.getElementById('kbAiBtn');
          if (!a) return false;
          const h = a.getAttribute('href') || '';
          return h.includes('lang=zh') || h.startsWith('/zh/');
        })()`, 8000, '大厅 AI CTA href 携带中文语言');
        const href = await p.evaluate(`document.getElementById('kbAiBtn').getAttribute('href')`);
        await chrome.cdp.send('Page.navigate', { url: `${origin}/zh/train?mode=ai` }, p.sessionId);
        await waitFor(p.evaluate, `(() => document.querySelectorAll('#battleOptions .battle-opt[data-idx]').length >= 4 && (document.getElementById('battleQuestion')?.textContent || '').includes('第'))()`, 9000, '/zh/train 首题中文');
        report('lang-cold-start:cta-lang(大厅 CTA + /zh/train)', true, { ctaHref: href });
      } catch (e) {
        report('lang-cold-start:cta-lang(大厅 CTA + /zh/train)', false, e.message);
      } finally { await p.close(); }
    }
  } finally { await chrome.close(); }
}

async function runClsTrain(origin) {
  const chrome = await launchChrome();
  const clsScript = `
    window.__cls = { value: 0, entries: [], cardShifts: 0, skelCardH: 0, realCardH: 0, cardTopS: null, cardTopMaxDelta: 0 };
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          if (e.hadRecentInput) continue;
          window.__cls.value += e.value;
          const srcs = (e.sources || []).map((s) => ({ id: (s.node && s.node.id) || '', tag: (s.node && s.node.tagName) || '', cls: String((s.node && s.node.className) || '').slice(0, 60) }));
          if (srcs.some((s) => s.id === 'battleCard')) window.__cls.cardShifts++;
          if (window.__cls.entries.length < 20) window.__cls.entries.push({ t: Math.round(e.startTime), v: Number(e.value.toFixed(5)), srcs });
        }
      }).observe({ type: 'layout-shift', buffered: true });
    } catch (e) {}
    (function loop() {
      try {
        const card = document.getElementById('battleCard');
        const stage = document.getElementById('battleStage');
        if (card && stage && getComputedStyle(stage).display !== 'none') {
          const r = card.getBoundingClientRect();
          if (r.height > 0) {
            if (window.__cls.cardTopS === null) window.__cls.cardTopS = r.top;
            else window.__cls.cardTopMaxDelta = Math.max(window.__cls.cardTopMaxDelta, Math.abs(r.top - window.__cls.cardTopS));
            const real = document.querySelectorAll('#battleOptions .battle-opt[data-idx]').length >= 4 && !card.classList.contains('is-skeleton');
            if (real) { if (!window.__cls.realCardH) window.__cls.realCardH = r.height; }
            else window.__cls.skelCardH = r.height;
          }
        }
      } catch (e) {}
      requestAnimationFrame(loop);
    })();
  `;
  try {
    for (const vp of [{ w: 390, h: 844 }, { w: 360, h: 640 }]) {
      const p = await openIsolatedPage(chrome.cdp, { locale: 'zh-CN', viewport: vp, mockApi: true });
      try {
        await chrome.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: clsScript }, p.sessionId);
        const t0 = Date.now();
        await chrome.cdp.send('Page.navigate', { url: `${origin}/train?mode=ai` }, p.sessionId);
        await waitFor(p.evaluate, `(() => document.querySelectorAll('#battleOptions .battle-opt[data-idx]').length >= 4 && !document.getElementById('battleCard').classList.contains('is-skeleton'))()`, 8000, '首题可交互');
        const interactiveAtMs = Date.now() - t0;
        const remain = Math.max(0, 8000 - (Date.now() - t0));
        await SLEEP(remain);
        const m = await p.evaluate(`Object.assign({}, window.__cls, { htmlLang: document.documentElement.lang, qText: (document.getElementById('battleQuestion')?.textContent || '').slice(0, 24) })`);
        const diff = Math.abs((m.skelCardH || 0) - (m.realCardH || 0));
        const errs = [];
        if (!(m.value <= CLS_MAX)) errs.push(`CLS=${m.value.toFixed(4)} > ${CLS_MAX}`);
        if (!(m.realCardH > 0 && m.skelCardH > 0)) errs.push(`骨架/实卡高度采样缺失 skel=${m.skelCardH} real=${m.realCardH}`);
        else if (diff > 4) errs.push(`骨架与实卡高度差=${diff.toFixed(2)}px > 4px`);
        if (m.cardShifts > 0) errs.push(`layout-shift 来源含 #battleCard ${m.cardShifts} 次`);
        report(`cls-train:${vp.w}x${vp.h}(无 ?lang= 中文冷启动)`, errs.length === 0, errs.length
          ? { errs, cls: Number(m.value.toFixed(5)), skelH: m.skelCardH, realH: m.realCardH, cardShifts: m.cardShifts, entries: m.entries }
          : { cls: Number(m.value.toFixed(5)), skelH: m.skelCardH, realH: m.realCardH, diff: Number(diff.toFixed(2)), cardShifts: m.cardShifts, interactiveAtMs });
      } finally { await p.close(); }
    }
  } finally { await chrome.close(); }
}

async function main() {
  const distDir = path.join(ROOT, 'dist');
  let origin = args['base-url'] ? String(args['base-url']).replace(/\/$/, '') : '';
  let srv = null;
  if (!origin) {
    if (!fs.existsSync(path.join(distDir, 'index.html'))) throw new Error('缺少 dist/index.html，请先 pnpm build，或传 --base-url=...');
    srv = await startStaticServer(distDir);
    origin = srv.origin;
    console.log('[arena-e2e] static origin =', origin);
  }
  try {
    if (!ONLY || ONLY.includes('lang-cold-start')) await runLangColdStart(origin);
    if (!ONLY || ONLY.includes('cls-train')) await runClsTrain(origin);
  } finally {
    if (srv) srv.server.close();
  }
  const failed = RESULTS.filter((r) => !r.ok);
  console.log(`\n[arena-e2e] ${RESULTS.length - failed.length}/${RESULTS.length} passed`);
  if (failed.length) { console.log('FAILED_CASES ' + failed.map((f) => f.name).join(', ')); process.exit(1); }
  console.log('ALL_ARENA_E2E_GREEN');
  process.exit(0);
}

main().catch((e) => { console.error('[arena-e2e] fatal:', e); process.exit(1); });
