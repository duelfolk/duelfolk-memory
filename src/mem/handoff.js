/* ═══════════════════════════════════════════════════════════════
   MEM-REBOOT Wave 3 · 自愿跨域身份移交（ADR-005 / 架构 §4.2）
   ───────────────────────────────────────────────────────────────
   · 发起侧：仅用户主动点击按钮时调 POST /api/md/handoff/issue，
     再 location.assign(data.url)；页面加载阶段绝不自动跳转。
   · 消费侧：#mdh=<code> 由 index.html <head> 同步内联脚本立即抹除
     fragment 并设置 window.__mdHandoffPromise 锁；本模块提供等价的
     installHandoffConsumer() 供其它入口复用（幂等，锁已存在则不重复消费）。
   ═══════════════════════════════════════════════════════════════ */

import { mem, MemApiError, readSession, writeSession } from './api.js';

const CODE_RE = /^[A-Za-z0-9_-]{40,60}$/;

/** 发起自愿移交：必须由 click handler 调用 */
export async function issueHandoff(button) {
  if (!button) return;
  const label = button.dataset.label || button.textContent;
  button.disabled = true;
  button.textContent = 'Preparing transfer…';
  try {
    const data = await mem.handoffIssue('recallduel');
    if (!data || typeof data.url !== 'string' || !/^https:\/\/www\.recallduel\.com\/#mdh=[A-Za-z0-9_-]{40,60}$/.test(data.url)) {
      throw new MemApiError(0, 'BAD_HANDOFF_URL', 'invalid_handoff_url');
    }
    // 仅在用户本次点击之后跳转，属于本次点击的预期行为
    window.location.assign(data.url);
  } catch (e) {
    button.disabled = false;
    button.textContent = label;
    const hint = document.getElementById('handoff-hint');
    if (hint) {
      hint.textContent = e && e.code === 'UNAUTHORIZED'
        ? 'Session not ready yet — try again in a moment.'
        : 'Transfer is temporarily unavailable. Your progress stays here.';
    }
  }
}

/** 绑定非打扰式移交按钮（不自动触发） */
export function mountHandoffButton(selector = '[data-md-handoff]') {
  document.querySelectorAll(selector).forEach((btn) => {
    if (btn.dataset.mdHandoffBound === '1') return;
    btn.dataset.mdHandoffBound = '1';
    btn.dataset.label = btn.textContent;
    btn.addEventListener('click', () => { void issueHandoff(btn); });
  });
}

/** 消费侧（目标域）幂等实现；若 <head> 内联脚本已设置锁则直接返回该锁 */
export function installHandoffConsumer() {
  if (typeof window === 'undefined') return Promise.resolve({ consumed: false });
  if (window.__mdHandoffPromise) return window.__mdHandoffPromise;

  const m = /(?:^|&)mdh=([A-Za-z0-9_-]{40,60})(?:&|$)/.exec((window.location.hash || '').replace(/^#/, ''));
  if (!m) {
    window.__mdHandoffPromise = Promise.resolve({ consumed: false });
    return window.__mdHandoffPromise;
  }
  const code = m[1]; // 只活在闭包里，绝不写 localStorage / 全局变量 / 日志
  window.history.replaceState(null, '', window.location.pathname + window.location.search);

  window.__mdHandoffPromise = (async () => {
    try {
      const d = await mem.handoffConsume(code);
      if (!d || !d.pid || !d.token) return { consumed: false };
      const incoming = { pid: d.pid, token: d.token };
      const cur = readSession();
      if (cur && cur.pid !== incoming.pid) {
        const okSwitch = window.confirm(
          'Switch to the transferred identity on this browser? Your current local identity is backed up first.',
        );
        if (!okSwitch) return { consumed: false, cancelled: true };
        try {
          localStorage.setItem('md_session_prev', JSON.stringify(cur)); // P3-T087：固定单键，clearSession / 401 清理会一并删除
        } catch (_) { /* ignore */ }
      }
      writeSession(incoming);
      if (d.sso_token) {
        try {
          await fetch('/api/auth/sso/consume', {
            method: 'POST', credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: d.sso_token }),
          });
        } catch (_) { /* SSO 失败降级为纯游客会话 */ }
      }
      return { consumed: true, pid: incoming.pid };
    } catch (e) {
      return { consumed: false, reason: e && e.code || 'network' };
    }
  })();
  return window.__mdHandoffPromise;
}
