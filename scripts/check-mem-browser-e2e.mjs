#!/usr/bin/env node
/**
 * P2-T067 真实浏览器门禁：记忆游戏页（/games/<slug>/）+ /play/ 七游戏目录（Node >=22 内置 WebSocket + Chromium/Edge CDP）。
 *
 * 用法：
 *   node scripts/check-mem-browser-e2e.mjs                                   # 本地静态预览 dist（CI 用这个）
 *   node scripts/check-mem-browser-e2e.mjs --base-url=https://www.memoryduel.com
 *   node scripts/check-mem-browser-e2e.mjs --chrome=/path/to/chrome          # 指定浏览器
 *
 * 断言（真实渲染 + 计算样式，不读源码字符串）：
 *   · 7 款游戏独立页都能打开：存在可见的 #btn-start（触摸高度 ≥44px）、#play-result / #queue-overlay 初始隐藏、无内存初始化崩溃；
 *   · 每个页面 <html data-build="<sha>"> 为 ≥7 位字母数字（与 T-080 构建标识同源，顺带防止 data-build="" 回退）；
 *   · 390px 与 375px 视口下游戏页不出现横向溢出（scrollWidth ≤ clientWidth + 1）；
 *   · /play/ 目录列出且只列出 7 款游戏卡片，链接全部指向 /games/<slug>/。
 * /api/md/* 一律被 CDP 拦截为确定性 JSON（不触达线上数据）；静态资源、bundle、CSS、i18n 均走真实产物。
 */
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)(?:=(.*))?$/);
  return m ? [m[1], m[2] === undefined ? true : m[2]] : null;
}).filter(Boolean));

const GAMES = ['sequence-memory', 'number-recall', 'chimp-test', 'emoji-ghost', 'color-recall', 'word-recall', 'card-match'];
const SLEEP = (ms) => new Promise((r) => setTimeout(r, ms));
const RESULTS = [];
function report(name, ok, detail) {
  RESULTS.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name} :: ${typeof detail === 'string' ? detail.slice(0, 500) : JSON.stringify(detail)?.slice(0, 500)}`);
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.wav': 'audio/wav', '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.mp3': 'audio/mpeg',
};

async function startStaticServer(distDir) {
  const server = http.createServer((req, res) => {
    try {
      const u = new URL(req.url || '/', 'http://127.0.0.1');
      const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
      const tryPaths = [];
      if (!rel) tryPaths.push('index.html');
      else if (rel.endsWith('/')) tryPaths.push(rel + 'index.html');
      else tryPaths.push(rel, rel + '.html', rel + '/index.html');
      for (const p of tryPaths) {
        const abs = path.resolve(distDir, p);
        if (!abs.startsWith(distDir)) continue;
        if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
          res.writeHead(200, { 'content-type': MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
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
  const cands = [
    args.chrome,
    process.env.CHROME_BIN,
    process.env.CHROMIUM_PATH,
    process.env.PUPPETEER_EXECUTABLE_PATH,
    process.env.AUDIT_EDGE_PATH,
    '/usr/bin/google-chrome-stable',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ].filter(Boolean);
  for (const c of cands) if (fs.existsSync(String(c))) return String(c);
  return 'chromium';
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
  close() { try { this.ws.close(); } catch { /* noop */ } }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

async function getJson(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(1500) });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}

async function launchChrome() {
  const bin = findChrome();
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mem-e2e-chrome-'));
  const port = await freePort();
  /* 固定调试端口 + 轮询 /json/version（与本地 cdp-lib 同法：Windows 上浏览器可能从父进程 stdio 脱离，
     不能依赖 stderr 打印 DevTools 行） */
  spawn(bin, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--disable-features=Translate', '--autoplay-policy=no-user-gesture-required',
    `--remote-debugging-port=${port}`, `--user-data-dir=${userDir}`, 'about:blank',
  ], { stdio: 'ignore' });
  let ver = null;
  for (let i = 0; i < 100; i++) {
    ver = await getJson(`http://127.0.0.1:${port}/json/version`);
    if (ver && ver.webSocketDebuggerUrl) break;
    await SLEEP(200);
  }
  if (!ver || !ver.webSocketDebuggerUrl) {
    try { fs.rmSync(userDir, { recursive: true, force: true }); } catch { /* noop */ }
    throw new Error(`Chromium/Edge CDP failed to start (bin=${bin}, port=${port})`);
  }
  const cdp = new Cdp(ver.webSocketDebuggerUrl);
  await cdp.ready;
  return {
    cdp,
    close: async () => {
      try { await cdp.send('Browser.close'); } catch { /* noop */ }
      try { cdp.close(); } catch { /* noop */ }
      await SLEEP(150);
      try { fs.rmSync(userDir, { recursive: true, force: true }); } catch { /* noop */ }
    },
  };
}

async function openIsolatedPage(cdp, { locale = 'en-US', viewport = { w: 390, h: 844 } } = {}) {
  const { browserContextId } = await cdp.send('Target.createBrowserContext');
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  await cdp.send('Network.enable', {}, sessionId);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: viewport.w, height: viewport.h, deviceScaleFactor: 2, mobile: true }, sessionId);
  const locSafe = JSON.stringify(locale);
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `try{
      Object.defineProperty(navigator,'language',{get:function(){return ${locSafe}},configurable:true});
      Object.defineProperty(navigator,'languages',{get:function(){return [${locSafe},'en']},configurable:true});
      window.__memE2eErrors = [];
      window.addEventListener('error', function(e){ try{ window.__memE2eErrors.push(String(e.message || e.error || 'error')); }catch(_){} });
      window.addEventListener('unhandledrejection', function(e){ try{ window.__memE2eErrors.push('rejection: ' + String((e.reason && e.reason.message) || e.reason || '')); }catch(_){} });
    }catch(e){}`,
  }, sessionId);

  cdp.on((msg) => {
    if (msg.sessionId !== sessionId || msg.method !== 'Fetch.requestPaused') return;
    const { requestId } = msg.params;
    const url = msg.params.request.url || '';
    const reply = (status, obj) => cdp.send('Fetch.fulfillRequest', {
      requestId, responseCode: status,
      responseHeaders: [{ name: 'content-type', value: 'application/json; charset=utf-8' }, { name: 'access-control-allow-origin', value: '*' }],
      body: Buffer.from(JSON.stringify(obj)).toString('base64'),
    }, sessionId).catch(() => {});
    if (/\/api\/md\//.test(url)) {
      if (url.includes('/api/md/session')) { reply(200, { ok: true, data: { pid: 'mem-e2e-pid', token: 'mem-e2e-tok' } }); return; }
      if (url.includes('/api/md/mem/arena/me')) { reply(200, { ok: true, data: { rating: 1200, tierName: 'Standard', games: {} } }); return; }
      if (url.includes('/api/md/mem/pb')) { reply(200, { ok: true, data: { items: [] } }); return; }
      if (url.includes('/api/md/room/status')) { reply(200, { ok: true, data: { status: 'waiting', players: [], code: '' } }); return; }
      reply(200, { ok: true, data: {} });
      return;
    }
    cdp.send('Fetch.continueRequest', { requestId }, sessionId).catch(() => {});
  });
  // 只拦 /api/md/*；其余静态资源真实加载
  await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/md/*', requestStage: 'Request' }] }, sessionId);

  const evaluate = async (expression) => {
    const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
    if (r.exceptionDetails) throw new Error('Eval error: ' + JSON.stringify(r.exceptionDetails).slice(0, 400));
    return r.result ? r.result.value : undefined;
  };
  return {
    sessionId, evaluate,
    close: async () => {
      try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* noop */ }
      try { await cdp.send('Target.disposeBrowserContext', { browserContextId }); } catch { /* noop */ }
    },
  };
}

async function waitFor(fn, timeoutMs, label) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { const v = await fn(); if (v) return v; } catch { /* ignore */ }
    await SLEEP(80);
  }
  throw new Error('timeout waiting: ' + label);
}

/* 页面快照：真实 DOM + 计算样式 + 几何 */
const SNAPSHOT_EXPR = `(() => {
  const vis = (el) => {
    if (!el) return false;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
  };
  const start = document.getElementById('btn-start');
  const sr = start ? start.getBoundingClientRect() : null;
  return {
    build: document.documentElement.getAttribute('data-build') || '',
    hasArena: Boolean(document.getElementById('arena-play')),
    startVisible: vis(start),
    startH: sr ? Math.round(sr.height) : 0,
    resultHidden: document.getElementById('play-result') ? document.getElementById('play-result').hidden === true : null,
    queueHidden: document.getElementById('queue-overlay') ? document.getElementById('queue-overlay').hidden === true : null,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    errors: (window.__memE2eErrors || []).slice(0, 5),
  };
})()`;

async function runGamePages(chrome, origin) {
  for (const slug of GAMES) {
    const p = await openIsolatedPage(chrome.cdp, { locale: 'en-US', viewport: { w: 390, h: 844 } });
    try {
      await chrome.cdp.send('Page.navigate', { url: `${origin}/games/${slug}/` }, p.sessionId);
      await waitFor(() => p.evaluate(`Boolean(document.getElementById('arena-play') && document.getElementById('btn-start'))`), 8000, `/games/${slug}/ 舞台挂载`);
      await SLEEP(600);
      const info = await p.evaluate(SNAPSHOT_EXPR);
      const errs = [];
      if (!info.hasArena) errs.push('缺少 #arena-play');
      if (!/^[0-9a-zA-Z]{7,}$/.test(info.build)) errs.push('data-build 不是 ≥7 位字母数字: "' + info.build + '"');
      if (!info.startVisible) errs.push('#btn-start 不可见');
      if (info.startH < 44) errs.push(`#btn-start 高度 ${info.startH}px < 44px`);
      if (info.resultHidden !== true) errs.push('#play-result 初始未隐藏');
      if (info.queueHidden !== true) errs.push('#queue-overlay 初始未隐藏');
      if (info.overflow > 1) errs.push(`390px 横向溢出 ${info.overflow}px`);
      if (info.errors.length) errs.push('初始化 JS 报错: ' + info.errors.join(' | ').slice(0, 160));
      report(`mem-game:/games/${slug}/`, errs.length === 0, errs.length ? { errs, ...info } : info);
    } catch (e) {
      report(`mem-game:/games/${slug}/`, false, e.message);
    } finally { await p.close(); }
  }

  // 375px 窄屏：抽两款游戏 + /play/ + 首页，确认不横向溢出
  for (const pg of ['/games/sequence-memory/', '/games/card-match/', '/play/', '/']) {
    const p = await openIsolatedPage(chrome.cdp, { locale: 'en-US', viewport: { w: 375, h: 667 } });
    try {
      await chrome.cdp.send('Page.navigate', { url: `${origin}${pg}` }, p.sessionId);
      await SLEEP(1800);
      const info = await p.evaluate(`({
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
        build: document.documentElement.getAttribute('data-build') || '',
      })`);
      const ok = info.overflow <= 1 && /^[0-9a-zA-Z]{7,}$/.test(info.build);
      report(`narrow-375:${pg}`, ok, info);
    } catch (e) {
      report(`narrow-375:${pg}`, false, e.message);
    } finally { await p.close(); }
  }
}

async function runPlayCatalog(chrome, origin) {
  const p = await openIsolatedPage(chrome.cdp, { locale: 'en-US', viewport: { w: 390, h: 844 } });
  try {
    await chrome.cdp.send('Page.navigate', { url: `${origin}/play/` }, p.sessionId);
    await SLEEP(1500);
    const info = await p.evaluate(`(() => {
      const cards = Array.from(document.querySelectorAll('.cards a.card[href^="/games/"]'));
      return { n: cards.length, hrefs: cards.map((a) => new URL(a.getAttribute('href'), location.origin).pathname) };
    })()`);
    const want = GAMES.map((g) => `/games/${g}/`);
    const missing = want.filter((w) => !info.hrefs.includes(w));
    report('play-catalog:7-games', info.n === 7 && missing.length === 0, { n: info.n, missing, hrefs: info.hrefs });
  } catch (e) {
    report('play-catalog:7-games', false, e.message);
  } finally { await p.close(); }
}

async function main() {
  const distDir = path.join(ROOT, 'dist');
  let origin = args['base-url'] ? String(args['base-url']).replace(/\/$/, '') : '';
  let srv = null;
  if (!origin) {
    if (!fs.existsSync(path.join(distDir, 'index.html'))) throw new Error('缺少 dist/index.html，请先 pnpm build，或传 --base-url=...');
    srv = await startStaticServer(distDir);
    origin = srv.origin;
    console.log('[mem-e2e] static origin =', origin);
  }
  const chrome = await launchChrome();
  try {
    await runGamePages(chrome, origin);
    await runPlayCatalog(chrome, origin);
  } finally {
    await chrome.close();
    if (srv) srv.server.close();
  }
  const failed = RESULTS.filter((r) => !r.ok);
  console.log(`\n[mem-e2e] ${RESULTS.length - failed.length}/${RESULTS.length} passed`);
  if (failed.length) { console.log('FAILED_CASES ' + failed.map((f) => f.name).join(', ')); process.exit(1); }
  console.log('ALL_MEM_E2E_GREEN');
  setTimeout(() => process.exit(0), 50);
}

main().catch((e) => { console.error('[mem-e2e] fatal:', e); process.exit(1); });
