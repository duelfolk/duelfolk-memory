/* ═══════════════════════════════════════════════════════════════
   MEM-REBOOT Wave 3 + P1-A · 单机运行控制器（UI 不持有分数真相）
   ───────────────────────────────────────────────────────────────
   严格顺序：
     run/start | daily/start
       → run/round（逐关下发 stimulus + timing）
       → 展示动画结束 → run/recall-start（双锚点首写，不刷新）
       → 玩家作答（card 逐次 /run/flip） → run/submit | daily/submit
       → verdict.retry ? 同 runId 换题重试（≤3 次） : 过关或结算
   T-006：Play again 前先 abort 残留 active run，RUN_CONFLICT 自动恢复；
          finally 不得在仍有 active run 时清空 runId。
   ═══════════════════════════════════════════════════════════════ */

import { mem, MemApiError, langCode } from './api.js';
import { GAME_META, renderRound } from './game-ui.js';

export const MAX_CHALLENGE_RETRIES = 3;

/* P2-T066：音效出口（解耦 document CustomEvent 'arena:feedback'，由 arena-feedback.ts 消费；
   开关统一读 localStorage['md-sfx']，默认开）。宿主若已自带音效（play.js 传 quietSfx）则不重复发声。 */
function sfxCue(kind, combo) {
  try {
    if (typeof document !== 'undefined' && typeof CustomEvent === 'function') {
      document.dispatchEvent(new CustomEvent('arena:feedback', { detail: { kind: kind, combo: combo || 1 } }));
    }
  } catch (_) { /* 音效失败不影响对局 */ }
}

/* P2 · T-050：跨控制器实例的全局开局锁。快速双击 / 连续启停只允许一次 run/start 在途，
   避免多个实例并发发出 run/start（旧实现 running 仅实例级，0 次 abort）。 */
let GLOBAL_START_INFLIGHT = false;

/* T-016：控制器状态文案六语字典（缺词回退英文，绝不输出裸 key） */
const STATUS_I18N = Object.freeze({
  en: {
    daily_start: 'Daily Mix · {n} stages · all passed to count',
    challenge_start: 'Challenge · Stage target / {n} rounds',
    endless_start: '{g} · endless', retry: 'Not quite — new attempt {n}/{m}…',
    timing_invalid: 'TIMING_INVALID — too fast or timing anomaly, this round does not count.',
    overtime: 'Overtime — no speed bonus, but you passed.',
    passed_pb: 'Passed · New personal best!', passed_next: 'Passed · loading next stage…',
    suspect: 'Recorded, but not eligible for rankings.',
    daily_incomplete: 'Run incomplete — you can retry today.', run_ended: 'Run ended — try again!',
    daily_done: 'Today’s Daily Mix is already complete — come back tomorrow!',
    rate_limited: 'Too many requests — wait a minute and retry.',
    network: 'Network error — check your connection and retry.',
    interrupted: 'Run interrupted. Please start again.',
    start_failed: 'Could not start the run — please retry in a moment.',
    server_error: 'Service temporarily unavailable — please retry in a moment.',
    stopped: 'Run stopped.', net_generic: 'Network error — please retry.',
    checking: 'Checking your answer…',
    submit_retry_auto: 'Send hiccup — retrying your answer…',
    submit_retry: 'Your answer did not reach the server — tap “Retry submit”.',
    round_start: '{g} · Level {n} — get ready…',
  },
  zh: {
    daily_start: '每日混合 · {n} 关 · 全部通过才计入',
    challenge_start: '挑战 · 目标 {n} 轮',
    endless_start: '{g} · 无尽模式', retry: '差一点 — 第 {n}/{m} 次重试…',
    timing_invalid: '计时异常 — 本轮过快或时间异常，不计成绩。',
    overtime: '超时 — 无速度加分，但本关通过。',
    passed_pb: '通过 · 刷新个人最佳！', passed_next: '通过 · 进入下一关…',
    suspect: '已记录，但不计入排行榜。',
    daily_incomplete: '本局未完成 — 今天可再试一次。', run_ended: '本局结束 — 再来一局！',
    daily_done: '今日每日混合已完成 — 明天再来！',
    rate_limited: '请求过于频繁 — 稍等片刻再重试。',
    network: '网络错误 — 请检查连接后重试。',
    interrupted: '对局中断 — 请重新开始。',
    start_failed: '开局失败 — 请稍后重试。',
    server_error: '服务暂时不可用 — 请稍后重试。',
    stopped: '已停止本局。', net_generic: '网络错误 — 请重试。',
    checking: '正在核验答案…',
    submit_retry_auto: '发送抖动 — 正在重试提交…',
    submit_retry: '答案未送达服务端 — 请点「重试提交」。',
    round_start: '{g} · 第 {n} 关 — 准备…',
  },
  ja: {
    daily_start: 'デイリーミックス · {n} ステージ · 全クリアで記録',
    challenge_start: 'チャレンジ · 目標 {n} ラウンド',
    endless_start: '{g} · エンドレス', retry: 'もう少し — 再挑戦 {n}/{m}…',
    timing_invalid: '計時異常 — 速すぎるためこのラウンドは無効です。',
    overtime: '時間超過 — ボーナスなしで通過です。',
    passed_pb: '通過 · 自己ベスト更新！', passed_next: '通過 · 次のステージへ…',
    suspect: '記録されましたがランキング対象外です。',
    daily_incomplete: '未完了 — 今日はもう一度挑戦できます。', run_ended: '終了 — もう一度遊びましょう！',
    daily_done: '今日のデイリーミックスは完了済みです — また明日！',
    rate_limited: 'リクエストが多すぎます — 少し待って再試行してください。',
    network: 'ネットワークエラー — 接続を確認して再試行してください。',
    interrupted: '対戦が中断されました — 最初からやり直してください。',
    start_failed: '開始できませんでした — しばらくして再試行してください。',
    server_error: 'サービスが一時的に利用できません — しばらくして再試行してください。',
    stopped: '対戦を停止しました。', net_generic: 'ネットワークエラー — 再試行してください。',
    checking: '回答を確認中…',
    submit_retry_auto: '送信が途切れました — 再送中…',
    submit_retry: '回答がサーバーに届きませんでした — 「再送」をタップしてください。',
    round_start: '{g} · レベル {n} — 準備して…',
  },
  es: {
    daily_start: 'Desafío diario · {n} fases · solo cuenta si pasas todas',
    challenge_start: 'Reto · objetivo {n} rondas',
    endless_start: '{g} · sin fin', retry: 'Casi — intento {n}/{m}…',
    timing_invalid: 'Tiempo inválido — demasiado rápido, esta ronda no cuenta.',
    overtime: 'Tiempo agotado — sin bonus, pero aprobado.',
    passed_pb: '¡Aprobado · nuevo récord personal!', passed_next: 'Aprobado · siguiente fase…',
    suspect: 'Registrado, pero no apto para clasificación.',
    daily_incomplete: 'Ronda incompleta — puedes reintentar hoy.', run_ended: '¡Partida terminada — inténtalo de nuevo!',
    daily_done: 'El desafío diario de hoy ya está completo — ¡vuelve mañana!',
    rate_limited: 'Demasiadas peticiones — espera un momento y reintenta.',
    network: 'Error de red — comprueba tu conexión y reintenta.',
    interrupted: 'Partida interrumpida. Empieza de nuevo.',
    start_failed: 'No se pudo empezar — reintenta en un momento.',
    server_error: 'Servicio no disponible temporalmente — reintenta en un momento.',
    stopped: 'Partida detenida.', net_generic: 'Error de red — reintenta.',
    checking: 'Comprobando tu respuesta…',
    submit_retry_auto: 'Fallo de envío — reintentando…',
    submit_retry: 'Tu respuesta no llegó al servidor — pulsa «Reintentar envío».',
    round_start: '{g} · Nivel {n} — prepárate…',
  },
  fr: {
    daily_start: 'Défi du jour · {n} étapes · toutes réussies pour compter',
    challenge_start: 'Défi · objectif {n} manches',
    endless_start: '{g} · sans fin', retry: 'Presque — essai {n}/{m}…',
    timing_invalid: 'Temps invalide — trop rapide, cette manche ne compte pas.',
    overtime: 'Temps dépassé — pas de bonus, mais réussi.',
    passed_pb: 'Réussi · nouveau record personnel !', passed_next: 'Réussi · étape suivante…',
    suspect: 'Enregistré, mais hors classement.',
    daily_incomplete: 'Partie incomplète — vous pouvez réessayer aujourd’hui.', run_ended: 'Partie terminée — réessayez !',
    daily_done: 'Le défi du jour est déjà terminé — revenez demain !',
    rate_limited: 'Trop de requêtes — patientez puis réessayez.',
    network: 'Erreur réseau — vérifiez votre connexion et réessayez.',
    interrupted: 'Partie interrompue. Recommencez.',
    start_failed: 'Impossible de démarrer — réessayez dans un instant.',
    server_error: 'Service temporairement indisponible — réessayez dans un instant.',
    stopped: 'Partie arrêtée.', net_generic: 'Erreur réseau — réessayez.',
    checking: 'Vérification de votre réponse…',
    submit_retry_auto: 'Envoi interrompu — nouvelle tentative…',
    submit_retry: 'Votre réponse n’a pas atteint le serveur — touchez « Réessayer l’envoi ».',
    round_start: '{g} · Niveau {n} — préparez-vous…',
  },
  de: {
    daily_start: 'Tagesmix · {n} Stufen · alle bestehen zählt',
    challenge_start: 'Herausforderung · Ziel {n} Runden',
    endless_start: '{g} · Endlos', retry: 'Knapp daneben — Versuch {n}/{m}…',
    timing_invalid: 'Ungültige Zeit — zu schnell, diese Runde zählt nicht.',
    overtime: 'Zeit abgelaufen — kein Bonus, aber bestanden.',
    passed_pb: 'Bestanden · neuer persönlicher Rekord!', passed_next: 'Bestanden · nächste Stufe…',
    suspect: 'Aufgezeichnet, aber nicht für die Rangliste zugelassen.',
    daily_incomplete: 'Lauf unvollständig — heute erneut versuchen.', run_ended: 'Spiel vorbei — noch mal versuchen!',
    daily_done: 'Der heutige Tagesmix ist abgeschlossen — bis morgen!',
    rate_limited: 'Zu viele Anfragen — kurz warten und erneut versuchen.',
    network: 'Netzwerkfehler — Verbindung prüfen und erneut versuchen.',
    interrupted: 'Lauf unterbrochen. Bitte neu starten.',
    start_failed: 'Start fehlgeschlagen — bitte gleich erneut versuchen.',
    server_error: 'Dienst vorübergehend nicht verfügbar — bitte gleich erneut versuchen.',
    stopped: 'Lauf gestoppt.', net_generic: 'Netzwerkfehler — bitte erneut versuchen.',
    checking: 'Antwort wird geprüft…',
    submit_retry_auto: 'Sendeproblem — Antwort wird erneut gesendet…',
    submit_retry: 'Deine Antwort hat den Server nicht erreicht — tippe auf „Erneut senden“.',
    round_start: '{g} · Level {n} — bereit machen…',
  },
});

function ct(key, vars = {}, lang = '') {
  const lg = String(lang || langCode()).toLowerCase().split('-')[0] || 'en';
  const dict = STATUS_I18N[lg] || STATUS_I18N.en;
  return String(dict[key] || STATUS_I18N.en[key] || '').replace(/\{(\w+)\}/g, (_, k) => (
    vars[k] != null ? String(vars[k]) : ''
  ));
}

function appT(key, fallback) {
  try {
    const v = window.i18n && typeof window.i18n.t === 'function' ? window.i18n.t(key) : '';
    if (v && v !== key) return v;
  } catch (_) { /* fallback */ }
  return fallback;
}

/** 对局状态里的游戏名跟随界面语言（md2.game_*_name），缺词回退英文品牌名 */
function gameTitle(slug) {
  /* MD2-30：Daily Mix 的服务端 run.game 是合成 slug「daily-mix」，不在 GAME_META 里；
     若直接回退 slug，状态栏会显示小写「daily-mix · 第 N 关 — 准备…」中英混排。
     这里统一走本地化的 Daily Mix 名称（六语），普通游戏仍走 md2.game_*_name。 */
  if (slug === 'daily-mix' || slug === 'daily') return appT('md2.mode_daily_t', 'Daily Mix');
  const m = GAME_META[slug];
  if (m && m.nameKey) {
    const v = appT(m.nameKey, '');
    if (v) return v;
  }
  return (m && m.title) || slug || '';
}

export function formatPercentile(benchmark) {
  if (!benchmark || !benchmark.mode) return '';
  if (benchmark.mode === 'percent' && typeof benchmark.topPercent === 'number') {
    return appT('md2.top_percent', 'Top {n}%').replace('{n}', String(benchmark.topPercent));
  }
  if (benchmark.mode === 'count' && benchmark.count) {
    return appT('md2.ahead_of', 'Ahead of {n} players (need 30 for a percentile)').replace('{n}', String(benchmark.count));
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

/** T-052：传输性失败判定 —— 只有这类才允许幂等重试；4xx 业务性判负不得当网络错误重试 */
function isTransportFailure(err) {
  if (!(err instanceof MemApiError)) return true; // fetch 直接抛错（断网/DNS）按传输失败处理
  if (err.status === 0) return true;
  if (Number(err.status) >= 500) return true;
  return err.code === 'NETWORK' || err.code === 'TIMEOUT' || err.code === 'SERVER_ERROR';
}

/** T-052：在保留的作答舞台上挂一个可见「Retry submit」按钮，等待玩家点击或取消 */
function waitForRetryClick(stage, signal) {
  return new Promise((resolve) => {
    if (!stage || typeof document === 'undefined') return resolve(false);
    const old = stage.querySelector('#btn-retry-submit');
    if (old) old.remove();
    const btn = document.createElement('button');
    btn.id = 'btn-retry-submit';
    btn.type = 'button';
    btn.className = 'mem-primary';
    btn.textContent = 'Retry submit';
    btn.style.margin = '12px auto 0';
    let done = false;
    const finish = (v) => { if (done) return; done = true; btn.remove(); resolve(v); };
    let off = () => {};
    if (signal && typeof signal.onCancel === 'function') off = signal.onCancel(() => finish(false));
    btn.addEventListener('click', () => { btn.disabled = true; off(); finish(true); });
    stage.appendChild(btn);
  });
}

export class MemRunController {
  constructor({ stage, status, onResult, onState, quietSfx }) {
    this.stage = stage;
    this.status = status;
    this.onResult = onResult || (() => {});
    this.onState = onState || (() => {});
    this.quietSfx = !!quietSfx;
    this.signal = makeSignal();
    this.runId = null;
    this.mode = 'endless';
    this.running = false;
    this.errored = false;
  }

  setStatus(text, kind = '') {
    if (this.status) {
      this.status.textContent = text;
      this.status.dataset.kind = kind;
    }
  }

  async start({ game = 'number-recall', mode = 'endless', challengeCode = '', lang = '' } = {}) {
    if (this.running || GLOBAL_START_INFLIGHT) return;
    this.running = true;
    GLOBAL_START_INFLIGHT = true;
    this.errored = false;
    this.signal = makeSignal();
    let started = false;
    let activeRunId = null;
    let uiLang = langCode();
    try {
      /* T-006：Play again 前清理上一局残留 active run，避免 uq_mem_run_active_challenge 409 */
      const stale = this.runId || null;
      this.runId = null;
      if (stale) await mem.abort(stale).catch(() => {});

      let run;
      /* T-005 修正：lang 只决定服务端题面语言（词库），界面文案始终跟随当前界面语言；
         旧实现把 'all' 当成界面语言传给 ct()，导致 Solo / Daily 局内状态与结算提示全英文。 */
      const langOpt = { lang: lang || langCode() };
      uiLang = langCode();
      // 401 时 ensureSession 已清理本地凭证；RUN_CONFLICT 自动 abort 后重试一次
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          run = mode === 'daily'
            ? await mem.dailyStart()
            : await mem.runStart(game, mode, { challengeCode, ...langOpt });
          break;
        } catch (err) {
          if (err instanceof MemApiError) {
            if (err.status === 401 && attempt === 0) continue;
            if (err.code === 'RUN_CONFLICT' && err.data && err.data.activeRunId) {
              await mem.abort(err.data.activeRunId).catch(() => {});
              continue;
            }
          }
          throw err;
        }
      }
      if (!run) throw new MemApiError(0, 'RUN_CONFLICT', 'could_not_start');
      started = true;
      activeRunId = run.runId;
      this.runId = activeRunId;
      this.mode = run.mode || mode;
      this.onState({ state: 'running', run });
      this.setStatus(
        this.mode === 'daily'
          ? ct('daily_start', { n: run.maxRounds || 9 }, uiLang)
          : this.mode === 'challenge'
            ? ct('challenge_start', { n: run.maxRounds || 5 }, uiLang)
            : ct('endless_start', { g: gameTitle(run.game) }, uiLang),
        'info',
      );

      let retriesInLevel = 0;
      let lastLevel = 0;
      while (!this.signal.cancelled && activeRunId) {
        const round = await mem.round(activeRunId);
        if (this.signal.cancelled) break;
        if (round.level !== lastLevel) { retriesInLevel = 0; lastLevel = round.level; }
        /* P3-T099：开轮即把 round.level 透出给 onState，宿主（play.js）据此同步 #score-round，消除滞后一关 */
        this.onState({ state: 'running', run, round });
        /* T-068：新关首帧就重置状态栏 —— 上一关的「Passed · New personal best!」绝不带进下一关 */
        this.setStatus(ct('round_start', {
          g: gameTitle(run.game),
          n: round.level || '',
        }, uiLang), 'info');
        const result = await renderRound(this.stage, round.stimulus, {
          timing: round.timing,
          signal: this.signal,
          lang: uiLang,
          onShown: () => mem.recallStart(activeRunId, round.level),
          anchor: () => mem.recallStart(activeRunId, round.level),
          revealCard: (index) => mem.flip(activeRunId, round.level, index)
            .then((r) => (r && r.symbol)),
        });
        if (!result || this.signal.cancelled) break;
        const { answer, ms } = result;

        /* T-051：作答当帧进入「核验中」反馈，消除 submit RTT 内的静默死等 */
        this.setStatus(ct('checking', {}, uiLang), 'info');
        const verdict = await this.submitWithRetry(activeRunId, round.level, answer, ms, uiLang);
        if (this.signal.cancelled) break;

        /* T-006：challenge 答错但非 suspect 且未达上限 → 同 runId 换题重试，不结算 */
        if (verdict.retry === true && retriesInLevel < MAX_CHALLENGE_RETRIES) {
          retriesInLevel++;
          this.setStatus(ct('retry', { n: retriesInLevel, m: MAX_CHALLENGE_RETRIES }, uiLang), 'info');
          continue;
        }

        /* P2-T066：判对/过关 → 上行连击音 combo（combo 随关卡递进）；判错/配对失败 → error 音 */
        if (!this.quietSfx) sfxCue(verdict && verdict.passed ? 'combo' : 'error', Number(round && round.level) || 1);
        this.onResult(verdict, round, ms);
        if (verdict.detail && verdict.detail.timingInvalid) {
          this.setStatus(ct('timing_invalid', {}, uiLang), 'bad');
        } else if (verdict.detail && verdict.detail.overtime) {
          this.setStatus(ct('overtime', {}, uiLang), 'ok');
        } else {
          this.setStatus(
            verdict.passed
              ? ct(verdict.pb && verdict.pb.isNewPb ? 'passed_pb' : 'passed_next', {}, uiLang)
              : (verdict.suspect
                ? ct('suspect', {}, uiLang)
                : ct(this.mode === 'daily' ? 'daily_incomplete' : 'run_ended', {}, uiLang)),
            verdict.passed ? 'ok' : 'bad',
          );
        }
        if (verdict.finished || !verdict.passed || verdict.suspect) {
          activeRunId = null;
          this.runId = null;
          /* P2-T066：结算音 —— 完赛过关 win 和弦，否则 error 低音 */
          if (!this.quietSfx) sfxCue(verdict.passed && verdict.finished ? 'win' : 'error');
          this.onState({ state: 'finished', verdict, run, answer });
          break;
        }
      }
    } catch (err) {
      if (!this.signal.cancelled) {
        /* D5 / T-007：区分「开局失败」与「局中失败」，文案可读 */
        this.errored = true;
        let msg;
        if (err instanceof MemApiError) {
          if (err.code === 'DAILY_ALREADY_PLAYED') msg = ct('daily_done', {}, uiLang || langCode());
          else if (err.code === 'RATE_LIMITED') msg = ct('rate_limited', {}, uiLang || langCode());
          else if (err.code === 'NETWORK' || err.code === 'TIMEOUT') msg = ct('network', {}, uiLang || langCode());
          else if (err.code === 'SERVER_ERROR' || Number(err.status) >= 500) msg = ct('server_error', {}, uiLang || langCode());
          else if (started) msg = ct('interrupted', {}, uiLang || langCode());
          else msg = ct('start_failed', {}, uiLang || langCode());
        } else {
          msg = ct('net_generic', {}, uiLang || langCode());
        }
        this.setStatus(msg, 'bad');
        this.onState({ state: 'error', error: err, message: msg });
      }
    } finally {
      this.running = false;
      GLOBAL_START_INFLIGHT = false;
      /* T-006：仍有 active run 时绝不清空 runId（否则下一次 Play again 找不到要 abort 的 run） */
      if (activeRunId && !this.signal.cancelled && !this.errored) this.runId = activeRunId;
      else if (!activeRunId && !this.errored) this.runId = null;
    }
  }

  /* P2 · T-052：传输性失败（断网 / 超时 / 5xx）绝不立刻 abort 清场 —— 保留舞台与已选答案，
     用同一个 clientNonce 幂等重试；业务性失败（4xx 明确判负）直接抛出，不重试。 */
  async submitWithRetry(runId, level, answer, ms, uiLang) {
    const mode = this.mode;
    const nonce = `${runId}:${level}:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 8)}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (this.signal.cancelled) return null;
      try {
        return await mem.submit(runId, level, answer, ms, mode, nonce);
      } catch (err) {
        if (!isTransportFailure(err)) throw err;
        if (attempt === 0) {
          this.setStatus(ct('submit_retry_auto', {}, uiLang), 'bad');
          await new Promise((r) => setTimeout(r, 700));
        }
      }
    }
    /* 自动重试仍失败：给出可见重试入口，直到成功 / 取消 / 明确业务失败 */
    for (;;) {
      if (this.signal.cancelled) return null;
      this.setStatus(ct('submit_retry', {}, uiLang), 'bad');
      const go = await waitForRetryClick(this.stage, this.signal);
      if (!go) return null;
      try {
        return await mem.submit(runId, level, answer, ms, mode, nonce);
      } catch (err) {
        if (!isTransportFailure(err)) throw err;
      }
    }
  }

  stop() {
    if (!this.running) return;
    this.signal.cancel();
    this.stage.replaceChildren();
    // 已是错误结束时保留错误提示，不被停止提示覆盖
    if (!this.errored) this.setStatus(ct('stopped', {}, langCode()));
    const runId = this.runId;
    if (runId) mem.abort(runId).catch(() => {});
    this.runId = null;
    this.onState({ state: 'stopped' });
  }
}
