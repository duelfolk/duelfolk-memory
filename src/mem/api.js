/* ═══════════════════════════════════════════════════════════════
   MEM-REBOOT Wave 3 + P1-B · /api/md/mem/* 前端客户端（严格对齐 Wave 1 真契约）
   ───────────────────────────────────────────────────────────────
   · 响应信封 {ok:true,data} / {ok:false,error:{code,msg,retryable}}
   · 会话凭证固定从 localStorage.md_session = {pid, token} 读取，
     请求头 X-Player-ID / X-Player-Token；无凭证才 POST /api/md/session
   · 在 __mdHandoffPromise 未 settle 前绝不抢先创建游客会话
   · T-029：所有请求统一经 fetchWithTimeout 超时封装（开局 10s，读接口 15s），
     超时抛可读 TIMEOUT 错误且不悬空；T-005：默认语言取当前界面语言，不再写死 'all'
   ═══════════════════════════════════════════════════════════════ */

export const SESSION_KEY = 'md_session';
export const START_TIMEOUT_MS = 10000;
export const READ_TIMEOUT_MS = 15000;

export class MemApiError extends Error {
  constructor(status, code, msg, data = null) {
    super(String(msg || code || `http_${status}`));
    this.name = 'MemApiError';
    this.status = status;
    this.code = String(code || `HTTP_${status}`);
    this.data = data;
  }
}

export function langCode() {
  let stored = '';
  try {
    if (typeof localStorage !== 'undefined') stored = localStorage.getItem('memoryduel_lang') || '';
  } catch (_) { /* opaque origin / privacy mode: 不因 SecurityError 中断开局 */ }
  const raw = (typeof window !== 'undefined' && window.i18n && window.i18n.getLang && window.i18n.getLang())
    || (typeof document !== 'undefined' && document.documentElement.lang)
    || stored
    || 'en';
  return String(raw).toLowerCase().split('-')[0] || 'en';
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

/* P3-T087：移交备份键统一为固定单键（旧版曾写 md_session_prev_<ts> 且永不清理）。
   clearPrevSession 清除固定键并顺手清扫历史时间戳残留，防止旧身份 token 滞留 localStorage。 */
export const PREV_SESSION_KEY = 'md_session_prev';
export function clearPrevSession() {
  try {
    localStorage.removeItem(PREV_SESSION_KEY);
    if (typeof localStorage.key === 'function' && typeof localStorage.length === 'number') {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.indexOf('md_session_prev') === 0) localStorage.removeItem(k);
      }
    }
  } catch (_) { /* privacy mode / opaque origin */ }
}

async function waitHandoff() {
  const lock = typeof window !== 'undefined' && window.__mdHandoffPromise;
  if (lock && typeof lock.then === 'function') {
    try { await lock; } catch (_) { /* 移交失败走普通会话 */ }
  }
}

/** T-029：唯一 fetch 出口 + AbortController 超时封装；超时可读、finally 必清定时器 */
async function fetchWithTimeout(url, init = {}, timeoutMs = READ_TIMEOUT_MS) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => {
    if (controller) controller.abort(new Error('request timeout 超时'));
  }, timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      ...(controller ? { signal: controller.signal } : {}),
    });
  } catch (e) {
    const isTimeout = (e && e.name === 'AbortError')
      || /timeout|超时|abort/i.test(String((e && e.message) || e));
    throw new MemApiError(0, isTimeout ? 'TIMEOUT' : 'NETWORK',
      isTimeout ? 'request timeout 超时' : 'network_error');
  } finally {
    clearTimeout(timer);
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
    const r = await fetchWithTimeout('/api/md/session', {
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

export async function memApi(path, { method = 'GET', body = null, auth = false, timeout = READ_TIMEOUT_MS } = {}) {
  const session = auth ? await ensureSession() : readSession();
  const headers = { Accept: 'application/json' };
  if (session) {
    headers['X-Player-ID'] = session.pid;
    headers['X-Player-Token'] = session.token;
  }
  if (body !== null) headers['Content-Type'] = 'application/json';
  let r;
  try {
    r = await fetchWithTimeout(path, {
      method, credentials: 'same-origin', headers,
      body: body === null ? undefined : JSON.stringify(body),
    }, timeout);
  } catch (e) {
    if (e instanceof MemApiError) throw e;
    throw new MemApiError(0, 'NETWORK', 'network_error');
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) {
    const err = j.error || {};
    // 401 明确表示 KV 会话失效：清掉本地凭证，下次调用自动重建一次
    if (r.status === 401 && auth) {
      try { localStorage.removeItem(SESSION_KEY); } catch (_) { /* ignore */ }
      clearPrevSession(); // P3-T087：会话失效时一并清除移交备份，旧 pid token 不留存
    }
    throw new MemApiError(r.status, err.code, err.msg, j.data || null);
  }
  return j.data;
}

export const mem = {
  catalog: () => memApi('/api/md/mem/catalog'),
  dailyToday: () => memApi('/api/md/mem/daily/today'),
  dailyRank: (date) => memApi('/api/md/mem/daily/rank' + (date ? `?date=${encodeURIComponent(date)}` : '')),
  benchmark: (game, mode = 'endless', lang = langCode()) => memApi(
    `/api/md/mem/benchmark?game=${encodeURIComponent(game)}&mode=${encodeURIComponent(mode)}&lang=${encodeURIComponent(lang)}`,
  ),
  pb: () => memApi('/api/md/mem/pb', { auth: true }),
  runStart: (game, mode = 'endless', extra = {}) => {
    /* T-005：默认语言跟随当前界面语言；T-029：开局 10s 超时 */
    const langOpt = { lang: langCode() };
    return memApi('/api/md/mem/run/start', {
      method: 'POST', auth: true, timeout: START_TIMEOUT_MS,
      body: { game, mode, ...langOpt, ...extra },
    });
  },
  dailyStart: (lang = langCode()) => memApi('/api/md/mem/daily/start', {
    method: 'POST', auth: true, timeout: START_TIMEOUT_MS, body: { lang },
  }),
  round: (runId, activeRunId = '') => memApi('/api/md/mem/run/round', {
    method: 'POST', auth: true, body: { runId, ...(activeRunId ? { activeRunId } : {}) },
  }),
  recallStart: (runId, level) => memApi('/api/md/mem/run/recall-start', {
    method: 'POST', auth: true, body: { runId, level },
  }),
  /* T-004：card 逐次翻牌通道，服务端逐卡揭示并记录 flipSeq/flipAt */
  flip: (runId, level, index) => memApi('/api/md/mem/run/flip', {
    method: 'POST', auth: true, body: { runId, level, index },
  }),
  /* P2 · T-052：支持外部传入固定 clientNonce —— 传输性失败重试时复用同一 nonce，
     服务端按 (runId, level, clientNonce) 幂等，只结算一次；缺省仍每次新生成（原行为）。 */
  submit: (runId, level, answer, ms, mode = 'endless', clientNonce = '') => memApi(
    mode === 'daily' ? '/api/md/mem/daily/submit' : '/api/md/mem/run/submit',
    { method: 'POST', auth: true, body: { runId, level, answer, ms, clientNonce: clientNonce || makeNonce() } },
  ),
  /* T-012：Embed Daily 服务端权威判分（mode=daily opt-in） */
  quizEmbedSubmit: (payload) => memApi('/api/md/quiz/embed/submit', {
    method: 'POST', body: payload,
  }),
  abort: (runId) => memApi('/api/md/mem/run/abort', { method: 'POST', auth: true, body: { runId } }),
  challenges: (game, rounds = 5, lang = langCode()) => memApi('/api/md/mem/challenges', {
    method: 'POST', auth: true, body: { game, rounds, lang },
  }),
  challengeGet: (code) => memApi(`/api/md/mem/challenges/${encodeURIComponent(code)}`),
  handoffIssue: (target = 'recallduel') => memApi('/api/md/handoff/issue', {
    method: 'POST', auth: true, body: { target },
  }),
  handoffConsume: (code) => memApi('/api/md/handoff/consume', { method: 'POST', body: { code } }),
};
