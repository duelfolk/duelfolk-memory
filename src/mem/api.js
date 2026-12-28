/* ═══════════════════════════════════════════════════════════════
   MEM-REBOOT Wave 3 · /api/md/mem/* 前端客户端（严格对齐 Wave 1 真契约）
   ───────────────────────────────────────────────────────────────
   · 响应信封 {ok:true,data} / {ok:false,error:{code,msg,retryable}}
   · 会话凭证固定从 localStorage.md_session = {pid, token} 读取，
     请求头 X-Player-ID / X-Player-Token；无凭证才 POST /api/md/session
   · 在 __mdHandoffPromise 未 settle 前绝不抢先创建游客会话
   ═══════════════════════════════════════════════════════════════ */

export const SESSION_KEY = 'md_session';

export class MemApiError extends Error {
  constructor(status, code, msg, data = null) {
    super(String(msg || code || `http_${status}`));
    this.name = 'MemApiError';
    this.status = status;
    this.code = String(code || `HTTP_${status}`);
    this.data = data;
  }
}

export function readSession() {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    if (s && typeof s.pid === 'string' && typeof s.token === 'string' && s.pid && s.token) {
      return { pid: s.pid, token: s.token };
    }
  } catch (_) { /* ignore */ }
  return null;
}

export function writeSession(session) {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ pid: session.pid, token: session.token }));
  } catch (_) { /* privacy mode */ }
}

async function waitHandoff() {
  const lock = typeof window !== 'undefined' && window.__mdHandoffPromise;
  if (lock && typeof lock.then === 'function') {
    try { await lock; } catch (_) { /* 移交失败走普通会话 */ }
  }
}

/** 幂等 ensureSession：并发调用合并为同一 Promise，避免 5/min 新建限流 */
let _sessionPromise = null;
export async function ensureSession() {
  const existing = readSession();
  if (existing) return existing;
  if (_sessionPromise) return _sessionPromise;
  _sessionPromise = (async () => {
    await waitHandoff();
    const afterHandoff = readSession();
    if (afterHandoff) return afterHandoff;
    const r = await fetch('/api/md/session', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' }, body: '{}',
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok || !j.data || !j.data.pid || !j.data.token) {
      throw new MemApiError(r.status, j.error && j.error.code, j.error && j.error.msg);
    }
    const s = { pid: j.data.pid, token: j.data.token };
    // 二次检查：移交在飞行途中完成时，不覆盖已写入的凭证
    const now = readSession();
    if (now) return now;
    writeSession(s);
    return s;
  })();
  try { return await _sessionPromise; } finally { _sessionPromise = null; }
}

function makeNonce() {
  try {
    const b = new Uint8Array(8);
    crypto.getRandomValues(b);
    return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  } catch (_) {
    return String(Date.now()) + Math.random().toString(16).slice(2);
  }
}

export async function memApi(path, { method = 'GET', body = null, auth = false } = {}) {
  const session = auth ? await ensureSession() : readSession();
  const headers = { Accept: 'application/json' };
  if (session) {
    headers['X-Player-ID'] = session.pid;
    headers['X-Player-Token'] = session.token;
  }
  if (body !== null) headers['Content-Type'] = 'application/json';
  let r;
  try {
    r = await fetch(path, {
      method, credentials: 'same-origin', headers,
      body: body === null ? undefined : JSON.stringify(body),
    });
  } catch (e) {
    throw new MemApiError(0, 'NETWORK', 'network_error');
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) {
    const err = j.error || {};
    // 401 明确表示 KV 会话失效：清掉本地凭证，下次调用自动重建一次
    if (r.status === 401 && auth) {
      try { localStorage.removeItem(SESSION_KEY); } catch (_) { /* ignore */ }
    }
    throw new MemApiError(r.status, err.code, err.msg, j.data || null);
  }
  return j.data;
}

export const mem = {
  catalog: () => memApi('/api/md/mem/catalog'),
  dailyToday: () => memApi('/api/md/mem/daily/today'),
  dailyRank: (date) => memApi('/api/md/mem/daily/rank' + (date ? `?date=${encodeURIComponent(date)}` : '')),
  benchmark: (game, mode = 'endless', lang = 'all') => memApi(
    `/api/md/mem/benchmark?game=${encodeURIComponent(game)}&mode=${encodeURIComponent(mode)}&lang=${encodeURIComponent(lang)}`,
  ),
  pb: () => memApi('/api/md/mem/pb', { auth: true }),
  runStart: (game, mode = 'endless', extra = {}) => memApi('/api/md/mem/run/start', {
    method: 'POST', auth: true,
    body: { game, mode, lang: extra.lang || 'all', ...extra },
  }),
  dailyStart: () => memApi('/api/md/mem/daily/start', { method: 'POST', auth: true, body: {} }),
  round: (runId) => memApi('/api/md/mem/run/round', { method: 'POST', auth: true, body: { runId } }),
  recallStart: (runId, level) => memApi('/api/md/mem/run/recall-start', {
    method: 'POST', auth: true, body: { runId, level },
  }),
  submit: (runId, level, answer, ms, mode = 'endless') => memApi(
    mode === 'daily' ? '/api/md/mem/daily/submit' : '/api/md/mem/run/submit',
    { method: 'POST', auth: true, body: { runId, level, answer, ms, clientNonce: makeNonce() } },
  ),
  abort: (runId) => memApi('/api/md/mem/run/abort', { method: 'POST', auth: true, body: { runId } }),
  challenges: (game, rounds = 5) => memApi('/api/md/mem/challenges', {
    method: 'POST', auth: true, body: { game, rounds },
  }),
  challengeGet: (code) => memApi(`/api/md/mem/challenges/${encodeURIComponent(code)}`),
  handoffIssue: (target = 'recallduel') => memApi('/api/md/handoff/issue', {
    method: 'POST', auth: true, body: { target },
  }),
  handoffConsume: (code) => memApi('/api/md/handoff/consume', { method: 'POST', body: { code } }),
};
