/* ═══════════════════════════════════════════════════════════════
   MEM-REBOOT Wave 3 · 单机运行控制器（UI 不持有分数真相）
   ───────────────────────────────────────────────────────────────
   严格顺序：
     run/start | daily/start
       → run/round（逐关下发 stimulus + timing）
       → 展示动画结束 → run/recall-start（首写锚点，不刷新）
       → 玩家作答 → run/submit | daily/submit（服务端重建题目判分）
       → passed && !finished ? 下一关 : 结算
   自由无限练（endless）不计日榜；每日混合挑战（daily）首局完赛入榜。
   ═══════════════════════════════════════════════════════════════ */

import { mem, MemApiError } from './api.js';
import { GAME_META, renderRound } from './game-ui.js';

export function formatPercentile(benchmark) {
  if (!benchmark || !benchmark.mode) return '';
  if (benchmark.mode === 'percent' && typeof benchmark.topPercent === 'number') {
    return `Top ${benchmark.topPercent}%`;
  }
  if (benchmark.mode === 'count' && benchmark.count) {
    return `Ahead of ${benchmark.count} players (need 30 for a percentile)`;
  }
  return '';
}

/** 取消信号：cancelled 标志 + onCancel 订阅（让挂起的 round Promise 立刻 settle） */
function makeSignal() {
  const subs = new Set();
  const s = {
    cancelled: false,
    onCancel(fn) {
      if (s.cancelled) { fn(); return () => {}; }
      subs.add(fn);
      return () => subs.delete(fn);
    },
    cancel() {
      if (s.cancelled) return;
      s.cancelled = true;
      for (const fn of [...subs]) { try { fn(); } catch { /* noop */ } }
      subs.clear();
    },
  };
  return s;
}

export class MemRunController {
  constructor({ stage, status, onResult, onState }) {
    this.stage = stage;
    this.status = status;
    this.onResult = onResult || (() => {});
    this.onState = onState || (() => {});
    this.signal = makeSignal();
    this.runId = null;
    this.mode = 'endless';
    this.running = false;
  }

  setStatus(text, kind = '') {
    if (this.status) {
      this.status.textContent = text;
      this.status.dataset.kind = kind;
    }
  }

  async start({ game = 'number-recall', mode = 'endless', challengeCode = '', lang = 'all' } = {}) {
    if (this.running) return;
    this.running = true;
    this.signal = makeSignal();
    try {
      let run;
      // 401 时 ensureSession 已清理本地凭证，允许重建后重试一次
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          run = mode === 'daily'
            ? await mem.dailyStart()
            : await mem.runStart(game, mode, { challengeCode, lang });
          break;
        } catch (err) {
          if (err instanceof MemApiError && err.status === 401 && attempt === 0) continue;
          throw err;
        }
      }
      this.runId = run.runId;
      this.mode = run.mode || mode;
      this.onState({ state: 'running', run });
      this.setStatus(
        this.mode === 'daily'
          ? `Daily Mix · ${run.maxRounds || 9} stages · first finish counts`
          : `${GAME_META[run.game]?.title || run.game} · endless`,
        'info',
      );

      while (!this.signal.cancelled) {
        const round = await mem.round(this.runId);
        if (this.signal.cancelled) break;
        const result = await renderRound(this.stage, round.stimulus, {
          timing: round.timing,
          signal: this.signal,
          anchor: () => mem.recallStart(this.runId, round.level),
        });
        if (!result || this.signal.cancelled) break;
        const { answer, ms } = result;

        const verdict = await mem.submit(this.runId, round.level, answer, ms, this.mode);
        if (this.signal.cancelled) break;
        this.onResult(verdict, round, ms);
        this.setStatus(
          verdict.passed
            ? (verdict.pb && verdict.pb.isNewPb ? 'Passed · New personal best!' : 'Passed · loading next stage…')
            : (verdict.suspect ? 'Recorded, but not eligible for rankings.' : 'Run ended — try again!'),
          verdict.passed ? 'ok' : 'bad',
        );
        if (verdict.finished || !verdict.passed) {
          this.onState({ state: 'finished', verdict, run });
          break;
        }
      }
    } catch (err) {
      if (!this.signal.cancelled) {
        const msg = err instanceof MemApiError
          ? (err.code === 'DAILY_ALREADY_PLAYED'
            ? 'You already completed today’s Daily Mix. First finish counts — come back tomorrow!'
            : (err.code === 'RATE_LIMITED' ? 'Too many requests — wait a minute and retry.' : `Could not start run (${err.code}).`))
          : 'Network error — please retry.';
        this.setStatus(msg, 'bad');
        this.onState({ state: 'error', error: err });
      }
    } finally {
      this.running = false;
      this.runId = null;
    }
  }

  stop() {
    if (!this.running) return;
    this.signal.cancel();
    this.stage.replaceChildren();
    this.setStatus('Run stopped.');
    const runId = this.runId;
    if (runId) mem.abort(runId).catch(() => {});
    this.onState({ state: 'stopped' });
  }
}
