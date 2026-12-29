/* MemoryDuel · Arena 对局运行时（6 模式：solo / friend / ranked / pass / master / daily + ?c= 挑战）
 * 复用 Wave 1 Solo MemRunController 与房间 PvP 契约（room/create|join|start|round|status|finish + /answer）。
 * 计时约束：/room/round 每次调用都会重置该玩家本轮计时起点，因此每轮只在内存缓存中拉取一次。
 */

import { mem, memApi, readSession, ensureSession, MemApiError } from '../mem/api.js';
import { renderRound } from '../mem/game-ui.js';
import { MemRunController, formatPercentile } from '../mem/controller.js';
import { installHandoffConsumer, mountHandoffButton } from '../mem/handoff.js';
import {
  initShell, SITE_GAMES, LAUNCH_SLUGS, normalizeRoomCode, tierForRating, tOr,
} from './shell.js';

const MODE_INFO = {
  solo: { titleKey: 'md2.mode_solo_t', title: 'Solo / Engine', tipKey: 'md2.side_tip_solo', tip: 'Endless ramp with server-side scoring. Beat your personal best and check your percentile.', startKey: 'md2.start_solo', start: 'Start solo run' },
  friend: { titleKey: 'md2.mode_friend_t', title: 'Friend room', tipKey: 'md2.side_tip_friend', tip: 'Same 5 seeded boards. A complete 2-human duel updates Elo.', startKey: 'md2.create_room', start: 'Create room' },
  ranked: { titleKey: 'md2.mode_ranked_t', title: 'Ranked duel', tipKey: 'md2.side_tip_ranked', tip: 'Complete all 5 rounds against another human to update Elo.', startKey: 'md2.start_match', start: 'Find ranked rival' },
  pass: { titleKey: 'md2.mode_pass_t', title: 'Pass & Play', tipKey: 'md2.side_tip_pass', tip: 'Two players alternate on one device on the same five boards.', startKey: 'md2.start_pass', start: 'Start 2-player game' },
  master: { titleKey: 'md2.mode_master_t', title: 'AI Master', tipKey: 'md2.side_tip_master', tip: 'AI room (easy / normal / hard), unrated practice.', startKey: 'md2.start_master', start: 'Start AI duel' },
  daily: { titleKey: 'md2.mode_daily_t', title: 'Daily Mix', tipKey: 'md2.side_tip_daily', tip: 'Nine stages across three memory games.', startKey: 'md2.start_daily', start: 'Start Daily Mix' },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
      for (const fn of [...subs]) { try { fn(); } catch (_) { /* noop */ } }
      subs.clear();
    },
  };
  return s;
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = String(text);
  return n;
}

function setKey(node, key, fallback) {
  if (!node) return;
  if (key) node.setAttribute('data-i18n', key);
  else node.removeAttribute('data-i18n');
  node.textContent = tOr(key, fallback || '');
}

function myName() {
  try {
    let n = localStorage.getItem('md_player_name');
    if (!n) {
      n = 'Player' + Math.floor(1000 + Math.random() * 9000);
      localStorage.setItem('md_player_name', n);
    }
    return n.slice(0, 20);
  } catch (_) {
    return 'Player';
  }
}

function langCode() {
  const l = (window.i18n && window.i18n.getLang && window.i18n.getLang()) || document.documentElement.lang || 'en';
  return String(l).slice(0, 2);
}

/** 把接口/网络错误翻译成玩家可读的提示（不把原始 API message/code 直接抛上状态栏） */
function errText(err, fallback) {
  if (err instanceof MemApiError) {
    if (err.status === 0 || err.code === 'NETWORK') return 'Network error — check your connection and retry.';
    if (err.code === 'RATE_LIMITED') return 'Too many requests — wait a moment and retry.';
    if (err.code === 'UNAUTHORIZED') return 'Session expired — refresh the page and retry.';
    if (err.code === 'ROOM_FULL') return 'That room is already full or has started.';
    if (err.code === 'ROOM_NOT_FOUND') return 'Room not found — check the code.';
    return fallback;
  }
  return (err && err.message) ? err.message : fallback;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}

const EMOJI_POOL = ['🦊', '🐼', '🐸', '🦋', '🐙', '🦖', '🍎', '🍋', '🍇', '🥝', '🎲', '🎯', '🚀', '🛸', '⚡', '🔥', '🐳', '🦉', '🍒', '🌈'];
/* 三款新游 Pass&Play 本地题面素材（与后端同分布；词池/色板为本地轻量版 [PLACEHOLDER]） */
const LOCAL_PALETTE = ['#E6194B', '#3CB44B', '#4363D8', '#F58231', '#911EB4', '#42D4F4', '#F032E6', '#BFEF45', '#DCBEFF', '#FFD700', '#00CED1', '#FF7F50'];
const LOCAL_WORDS = ['apple', 'bread', 'cloud', 'dance', 'eagle', 'flame', 'grape', 'house', 'island', 'jungle', 'lemon', 'mirror', 'ocean', 'pencil', 'river', 'stone', 'table', 'temple', 'umbrella', 'valley', 'window', 'yellow', 'zebra', 'bridge', 'castle', 'desert', 'forest', 'garden', 'hammer', 'lantern', 'rocket', 'sunset', 'wallet', 'anchor', 'bottle', 'candle', 'diamond', 'feather', 'guitar', 'meadow', 'orchid', 'puzzle', 'ribbon', 'tunnel', 'velvet', 'whisper', 'basket', 'carpet', 'emerald', 'harbor', 'jacket', 'kitten', 'marble', 'pepper', 'quilt', 'summit', 'willow', 'acorn', 'beacon', 'fossil', 'jigsaw', 'magnet', 'prism', 'ridge', 'tide', 'amber', 'dawn', 'echo', 'glimmer'];
const LOCAL_CARD_SYMBOLS = ['🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼', '🐨', '🐯', '🍎', '🍐', '🍊', '🍋', '🍌', '🍉', '🍇', '🍓', '🍒', '🍑', '😀', '😍', '😎', '🤔', '😴', '🥳', '😂', '😭', '🚗', '🚕', '🚌', '🚀', '🌸', '🌻', '🌈', '⭐', '🌙', '🔥', '🌲', '🍁', '⚽', '🏀', '🎾', '🎯', '🎸', '📱', '💡', '🔑'];

function makeLocalPuzzles(game, seedStr) {
  const rng = mulberry32(hashSeed(seedStr));
  const list = [];
  for (let r = 0; r < 5; r++) {
    if (game === 'sequence-memory') {
      // D3：9 格无放回取样 4..8 格。旧实现有放回抽样，同一题可能重复同一格，
      // 玩家第二次点该格会被 is-picked 拦截，永远凑不满 len → Pass&Play 死局。
      const len = 4 + r;
      const cells = [0, 1, 2, 3, 4, 5, 6, 7, 8];
      for (let i = cells.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [cells[i], cells[j]] = [cells[j], cells[i]];
      }
      list.push({ game, grid: 3, len, seq: cells.slice(0, len) });
    } else if (game === 'number-recall') {
      const len = 6 + r * 2;
      const digits = Array.from({ length: len }, () => Math.floor(rng() * 10));
      list.push({ game, len, digits });
    } else if (game === 'chimp-test') {
      const len = 4 + r;
      const pool = Array.from({ length: 25 }, (_, i) => i);
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      // D4：positions[i] = 数字 (i+1) 所在格；保持洗牌顺序（不再按格号升序排），
      // 与服务器题同分布，避免「1 永远在左上角」让升序回忆退化为从左到右扫描。
      const positions = pool.slice(0, len);
      list.push({ game, grid: 5, len, positions });
    } else if (game === 'color-recall') {
      const len = 3 + r;
      const palette = LOCAL_PALETTE.slice(0, len <= 3 ? 3 : 4);
      const cells = [0, 1, 2, 3, 4, 5, 6, 7, 8];
      for (let i = cells.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [cells[i], cells[j]] = [cells[j], cells[i]];
      }
      const targets = [];
      for (let i = 0; i < len; i++) {
        const cands = i < 9
          ? cells.filter((c) => !targets.some((t) => t.cell === c))
          : cells.filter((c) => c !== targets[i - 1].cell);
        const cell = cands[Math.floor(rng() * cands.length)] ?? cells[0];
        targets.push({ cell, color: Math.floor(rng() * palette.length) });
      }
      list.push({ game, len, grid: 3, palette, targets, colorCount: palette.length, inputMode: 'cell-color' });
    } else if (game === 'word-recall') {
      const len = 6 + r * 2;
      const pool = [...LOCAL_WORDS];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      const words = pool.slice(0, len);
      const decoys = pool.slice(len, len + Math.min(4, Math.ceil(len / 2)));
      const choices = [...words, ...decoys];
      for (let i = choices.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [choices[i], choices[j]] = [choices[j], choices[i]];
      }
      list.push({ game, len, words, choices });
    } else if (game === 'card-match') {
      const pairCount = r < 3 ? 8 : 12;
      const cols = r < 3 ? 4 : 6;
      const rows = pairCount * 2 / cols;
      const syms = [...LOCAL_CARD_SYMBOLS];
      for (let i = syms.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [syms[i], syms[j]] = [syms[j], syms[i]];
      }
      const chosen = syms.slice(0, pairCount);
      const deck = [...chosen, ...chosen];
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
      list.push({ game, len: pairCount, rows, cols, pairCount, deck, baseScore: 100, penaltyPerMiss: 5 });
    } else {
      const len = 4 + Math.floor(r / 2);
      const pool = [...EMOJI_POOL];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      const grid = pool.slice(0, len);
      const rest = pool.slice(len, len + 12);
      const missing = Math.floor(rng() * grid.length);
      const options = [grid[missing], rest[0], rest[1], rest[2]];
      for (let i = options.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [options[i], options[j]] = [options[j], options[i]];
      }
      list.push({ game: 'emoji-ghost', len, grid, options, _want: options.indexOf(grid[missing]) });
    }
  }
  return list;
}

function localJudge(game, p, answer) {
  if (game === 'number-recall') {
    const given = String(answer || '').replace(/\D/g, '');
    const want = (p.digits || []).join('');
    if (given.length !== want.length) return { score: 0, correct: false };
    let score = 0;
    for (let i = 0; i < want.length; i++) if (given[i] === want[i]) score++;
    return { score, correct: given === want };
  }
  if (game === 'sequence-memory') {
    if (!Array.isArray(answer)) return { score: 0, correct: false };
    let score = 0;
    for (let i = 0; i < Math.min(answer.length, p.seq.length); i++) {
      if (Number(answer[i]) !== Number(p.seq[i])) break;
      score++;
    }
    return { score, correct: score === p.seq.length && answer.length === p.seq.length };
  }
  if (game === 'emoji-ghost') {
    const ok = Number(answer) === p._want;
    return { score: ok ? 10 : 0, correct: ok };
  }
  // 三款新游与后端 judgeColorRecallV2 / judgeWordRecallV2 / judgeCardMatchV2 同口径
  if (game === 'color-recall') {
    const want = Array.isArray(p.targets) ? p.targets : [];
    if (!Array.isArray(answer)) return { score: 0, correct: false };
    let hit = 0;
    for (let i = 0; i < Math.min(answer.length, want.length); i++) {
      const a = answer[i];
      if (!a || typeof a !== 'object') break;
      if (Number(a.cell) !== Number(want[i].cell) || Number(a.color) !== Number(want[i].color)) break;
      hit++;
    }
    return { correct: answer.length === want.length && hit === want.length, score: hit };
  }
  if (game === 'word-recall') {
    const want = Array.isArray(p.words) ? p.words : [];
    const choices = Array.isArray(p.choices) ? p.choices : [];
    if (!Array.isArray(answer)) return { score: 0, correct: false };
    let hit = 0;
    for (let i = 0; i < Math.min(answer.length, want.length); i++) {
      const raw = answer[i];
      const word = Number.isInteger(raw) ? choices[raw] : (typeof raw === 'string' ? raw : undefined);
      if (word !== want[i]) break;
      hit++;
    }
    return { correct: answer.length === want.length && hit === want.length, score: hit };
  }
  if (game === 'card-match') {
    const deck = Array.isArray(p.deck) ? p.deck : [];
    const pairCount = Number(p.pairCount) || deck.length / 2;
    if (!Array.isArray(answer) || !deck.length || answer.length > 200) return { correct: false, score: 0 };
    const matched = new Set();
    let invalid = 0;
    for (const step of answer) {
      if (matched.size >= pairCount * 2) break;
      if (!Array.isArray(step) || step.length !== 2) return { correct: false, score: 0 };
      const a = Number(step[0]);
      const b = Number(step[1]);
      if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a >= deck.length || b >= deck.length || a === b) {
        return { correct: false, score: 0 };
      }
      if (matched.has(a) || matched.has(b)) return { correct: false, score: 0 };
      if (deck[a] === deck[b]) { matched.add(a); matched.add(b); }
      else invalid++;
    }
    if (matched.size !== pairCount * 2) return { correct: false, score: 0 };
    const base = Number(p.baseScore) || 100;
    const penalty = Number.isFinite(Number(p.penaltyPerMiss)) ? Number(p.penaltyPerMiss) : 5;
    return { correct: true, score: Math.max(0, base - penalty * invalid) };
  }
  // D4：chimp-test 与房间/每日/solo 统一为 1..N 升序前缀判分（按错即停）
  if (!Array.isArray(answer)) return { score: 0, correct: false };
  const want = p.positions || [];
  let score = 0;
  for (let i = 0; i < Math.min(answer.length, want.length); i++) {
    if (Number(answer[i]) !== Number(want[i])) break;
    score++;
  }
  return { score, correct: answer.length === want.length && score === want.length };
}

function speedGained(score, ms) {
  if (!score) return 0;
  const dt = Math.min(Math.max(Number(ms) || 5000, 0), 20000);
  const speed = Math.max(0, 1 - dt / 20000);
  return Math.round(score * (1 + 0.5 * speed) * 10) / 10;
}

export function initArenaPlay(game) {
  const meta = SITE_GAMES[game];
  if (!meta || !meta.launch) return;
  initShell({ active: `game:${game}`, playHref: `/games/${game}/lobby/` });
  installHandoffConsumer();
  mountHandoffButton();

  const $ = (id) => document.getElementById(id);
  const stage = $('mem-stage');
  const statusEl = $('play-status');
  const setupBox = $('play-setup');
  const roomBox = $('play-room');
  const resultBox = $('play-result');
  const waitBox = $('play-wait');
  const overlay = $('queue-overlay');
  const startBtn = $('btn-start');
  const startLabel = $('btn-start-label');
  const stopBtn = $('btn-stop');
  const masterTiers = $('master-tiers');

  let currentMode = 'solo';
  let masterTier = 'normal';
  let soloCtl = null;
  let activeCancel = null;
  let runToken = 0;
  let lastChallenge = '';
  let lastRoomJoin = null;

  function setStatus(text, kind = '') {
    if (!statusEl) return;
    statusEl.textContent = text || '';
    statusEl.dataset.kind = kind;
  }

  function setVisibleOnly(name) {
    if (setupBox) setupBox.hidden = name !== 'setup';
    if (roomBox) roomBox.hidden = name !== 'room';
    if (resultBox) resultBox.hidden = name !== 'result';
    if (waitBox) waitBox.hidden = name !== 'wait';
    if (name !== 'rounds' && stage) stage.replaceChildren();
    if (name !== 'setup' && masterTiers) masterTiers.hidden = true;
    if (stopBtn) stopBtn.hidden = name !== 'rounds';
  }

  function setScoreCard(which, name, sub, score, turn = false) {
    const card = $(which === 'me' ? 'pcard-me' : 'pcard-opp');
    if (!card) return;
    card.classList.toggle('turn', !!turn);
    const n = card.querySelector('.pcard-name');
    const s = card.querySelector('.pcard-sub');
    const sc = card.querySelector('.pcard-score');
    const av = card.querySelector('.pcard-av');
    if (n) n.textContent = name || (which === 'me' ? tOr('md2.you_label', 'You') : tOr('md2.opponent_label', 'Opponent'));
    if (s) s.textContent = sub || '';
    if (sc) sc.textContent = String(Math.round(Number(score) || 0));
    if (av) av.textContent = (name || '?').trim().slice(0, 1).toUpperCase();
  }

  function setRoundLabel(txt, totalTxt = '') {
    const r = $('score-round');
    if (r) r.textContent = txt;
    const sub = $('score-round-sub');
    if (sub) sub.textContent = totalTxt;
  }

  async function refreshMySideStats() {
    try {
      const me = await memApi(`/api/md/mem/arena/me?game=${encodeURIComponent(game)}`, { auth: true });
      const sideElo = $('side-elo');
      if (sideElo) sideElo.textContent = `${Math.round(me.rating || 1200)} (${me.tierName || tierForRating(me.rating).name})`;
      return me;
    } catch (_) {
      return null;
    }
  }

  async function refreshPb() {
    try {
      const pb = await mem.pb();
      const it = (pb.items || []).find((i) => i.game === game);
      const sidePb = $('side-pb');
      if (sidePb) sidePb.textContent = it ? `${it.bestCleared} levels` : '—';
    } catch (_) { /* ignore */ }
  }

  function setMasterTier(tier) {
    masterTier = ['easy', 'normal', 'hard'].includes(tier) ? tier : 'normal';
    document.querySelectorAll('#master-tiers [data-tier]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-tier') === masterTier);
    });
  }

  function showSetup(mode = currentMode, opts = {}) {
    const keepStatus = !!(opts && opts.keepStatus);
    stopAll();
    currentMode = mode;
    const info = MODE_INFO[mode] || MODE_INFO.solo;
    setVisibleOnly('setup');
    if (setupBox) {
      const desc = $('setup-desc');
      setKey($('setup-title'), info.titleKey, info.title);
      if (desc) {
        desc.textContent = info.tip;
        desc.setAttribute('data-i18n', info.tipKey);
        desc.textContent = tOr(info.tipKey, info.tip);
      }
      setKey(startLabel, info.startKey, info.start);
      if (masterTiers) masterTiers.hidden = mode !== 'master';
    }
    if (!keepStatus) setStatus('', '');
    setRoundLabel('Ready', '');
    setScoreCard('me', tOr('md2.you_label', 'You'), tOr(info.titleKey, info.title), 0, false);
    setScoreCard('opp', mode === 'master' ? tOr('md2.ai_label', 'Memory Bot') : tOr('md2.opponent_label', 'Opponent'), '', 0, false);
  }

  function stopAll() {
    runToken++;
    if (soloCtl) { try { soloCtl.stop(); } catch (_) { /* noop */ } soloCtl = null; }
    if (activeCancel) { try { activeCancel(); } catch (_) { /* noop */ } activeCancel = null; }
    if (overlay) overlay.hidden = true;
  }

  function showResultCard({ pillKey, pillFallback, titleKey, titleFallback, subText, again = true }) {
    setVisibleOnly('result');
    const pill = $('result-pill');
    const title = $('result-title');
    const sub = $('result-sub');
    if (pill) setKey(pill, pillKey || '', pillFallback || '');
    if (title) setKey(title, titleKey || '', titleFallback || '');
    if (sub) sub.textContent = subText || '';
    const againBtn = $('btn-play-again');
    if (againBtn) againBtn.hidden = !again;
  }

  /* ── Solo / Daily / 挑战码（走 Wave 1 服务端 run 状态机） ── */
  function startSoloRun({ mode = 'endless', challengeCode = '' } = {}) {
    stopAll();
    currentMode = mode === 'daily' ? 'daily' : currentMode;
    setVisibleOnly('rounds');
    setStatus('Loading…', '');
    setRoundLabel('Level 1', mode === 'daily' ? 'Daily Mix · 9 stages' : 'Solo');
    const mySession = runToken;
    soloCtl = new MemRunController({
      stage,
      status: statusEl,
      onResult: (v, round, ms) => {
        if (mySession !== runToken) return;
        // D6：分数卡显示本局累计总分 runScore（缺省回退单关 score），与结算/入榜分数同口径
        const total = v.runScore != null ? Number(v.runScore) : (Number(v.score) || 0);
        setRoundLabel(`Level ${round.level || v.level || ''}`, mode === 'daily' ? 'Daily Mix' : 'Solo');
        setScoreCard('me', tOr('md2.you_label', 'You'), v.passed ? 'Passed' : 'Run over', total, true);
        const pct = formatPercentile(v.benchmark);
        if (pct) {
          const subEl = $('pcard-me') && $('pcard-me').querySelector('.pcard-sub');
          if (subEl) subEl.textContent = pct;
        }
      },
      onState: (st) => {
        if (mySession !== runToken) return;
        if (st.state === 'running') {
          if (stopBtn) stopBtn.hidden = false;
        } else if (st.state === 'finished') {
          const v = st.verdict || {};
          const pct = formatPercentile(v.benchmark) || '';
          // D6：结算标题使用本局累计总分 runScore（= DB 入榜/入 PB 的 score_sum），不再用最后一关的单关分
          const finalScore = v.runScore != null ? Number(v.runScore) : (v.score != null ? Number(v.score) : null);
          const parts = [
            `Level ${v.level || '—'}`,
            v.pb && v.pb.isNewPb ? 'New personal best!' : '',
            pct,
          ].filter(Boolean);
          void refreshPb();
          showResultCard({
            pillKey: '', pillFallback: mode === 'daily' ? 'Daily Mix' : 'Solo',
            titleKey: '', titleFallback: `${mode === 'daily' ? 'Daily Mix' : 'Run'} · ${finalScore != null ? finalScore + ' pts' : ''}`,
            subText: parts.join(' · ') + (v.daily && v.daily.myRank ? ` · Rank #${v.daily.myRank}` : ''),
            again: true,
          });
          setStatus('', '');
        } else if (st.state === 'error') {
          if (stopBtn) stopBtn.hidden = true;
          // D5：保留错误提示（旧实现 showSetup 里 setStatus('','') 会把它清空）
          showSetup(currentMode, { keepStatus: true });
          if (st.message) setStatus(st.message, 'bad');
        }
      },
    });
    const startOpts = mode === 'daily'
      ? { game: 'number-recall', mode: 'daily' }
      : challengeCode
        ? { game, mode: 'challenge', challengeCode }
        : { game, mode: 'endless' };
    void soloCtl.start(startOpts);
  }

  /* ── 通用房间 PvP 逐轮循环（每轮 /room/round 只拉一次） ── */
  async function runRoomRounds(code, { aiExpected = false } = {}) {
    stopAll();
    const myToken = ++runToken;
    const sig = makeSignal();
    setVisibleOnly('rounds');
    setStatus(tOr('md2.lb_note', 'Starting room…'), '');

    let stopped = false;
    let pollId = null;
    activeCancel = () => { stopped = true; sig.cancel(); if (pollId) clearInterval(pollId); };

    let meScore = 0;
    let oppScore = 0;
    let oppName = tOr('md2.opponent_label', 'Opponent');
    let hasAi = aiExpected;
    const sess = readSession() || (await ensureSession().catch(() => null));
    const myPid = sess && sess.pid;

    const applyStatus = (st) => {
      const list = Array.isArray(st && st.players) ? st.players : [];
      for (const p of list) {
        if (/^ai:/.test(String(p.pid || ''))) hasAi = true;
        if (myPid && p.pid === myPid) {
          meScore = Number(p.score) || 0;
        } else {
          oppScore = Number(p.score) || 0;
          if (p.name) oppName = p.name;
        }
      }
      setScoreCard('me', tOr('md2.you_label', 'You'), '', meScore, true);
      setScoreCard('opp', oppName, '', oppScore, false);
    };

    let st = await memApi(`/api/md/room/status?code=${encodeURIComponent(code)}`, { auth: true });
    if (myToken !== runToken) return;
    if (st.status !== 'playing') {
      // 极端情况下服务端尚未完成开局翻转，先短暂等待
      for (let i = 0; i < 20 && st.status === 'waiting' && myToken === runToken; i++) {
        await sleep(1500);
        st = await memApi(`/api/md/room/status?code=${encodeURIComponent(code)}`, { auth: true });
      }
    }
    if (st.status === 'finished' || st.finished === true) {
      return finishFromRoom(code, applyStatus(st) || st, hasAi, myPid);
    }
    applyStatus(st);
    const total = Math.min(5, Number(st.totalRounds) || 5);
    const cache = new Map();

    pollId = setInterval(() => {
      if (myToken !== runToken || stopped) { clearInterval(pollId); return; }
      memApi(`/api/md/room/status?code=${encodeURIComponent(code)}`, { auth: true })
        .then((s2) => {
          if (myToken !== runToken || stopped) return;
          applyStatus(s2);
        })
        .catch(() => {});
    }, 2500);

    for (let r = 0; r < total; r++) {
      if (myToken !== runToken || sig.cancelled) { clearInterval(pollId); return; }
      setRoundLabel(`Round ${r + 1} / ${total}`, `${meta.title}`);
      setStatus(`Round ${r + 1} of ${total} — memorize!`, '');
      let data = cache.get(r);
      if (!data) {
        // 绝不重复拉同一轮（重复拉取会重置服务端计时锚点）
        data = await memApi(`/api/md/room/round?code=${encodeURIComponent(code)}&round=${r}`, { auth: true });
        cache.set(r, data);
      }
      const stimulus = { ...(data.puzzle || {}), game: data.game || game, level: r + 1 };
      const res = await renderRound(stage, stimulus, {
        timing: { minAnswerMs: 250 },
        anchor: () => Promise.resolve(null),
        signal: sig,
      });
      if (!res || myToken !== runToken || sig.cancelled) { clearInterval(pollId); return; }
      setStatus('Submitting…', '');
      const out = await memApi('/api/md/answer', {
        method: 'POST', auth: true,
        body: { code, round: r, payload: res.answer, ms: res.ms },
      });
      if (myToken !== runToken || sig.cancelled) { clearInterval(pollId); return; }
      // out.score 是本轮原始分，out.gained 是本轮加成的得分；房间总分 = SUM(gained)
      meScore = Math.round((meScore + (Number(out.gained) || 0)) * 10) / 10;
      setScoreCard('me', tOr('md2.you_label', 'You'), `+${out.gained || 0} pts`, meScore, true);
      setStatus(out.correct ? `+${out.gained} pts` : `Round ${r + 1}: +${out.gained || 0} pts`, out.correct ? 'ok' : '');
      if (out.allDone) break;
    }

    clearInterval(pollId);
    if (myToken !== runToken || sig.cancelled) return;

    // 我方 5 轮已打完：等对手完成或触发幂等结算
    setVisibleOnly('wait');
    const waitText = $('wait-text');
    const deadline = Date.now() + 120000;
    let finalSt = null;
    while (Date.now() < deadline && myToken === runToken) {
      try {
        finalSt = await memApi(`/api/md/room/status?code=${encodeURIComponent(code)}`, { auth: true });
        applyStatus(finalSt);
        if (finalSt.status === 'finished' || finalSt.finished === true) break;
        finalSt = null;
      } catch (_) { /* retry */ }
      if (waitText) waitText.textContent = `Waiting for opponent to finish the remaining rounds… (your score ${Math.round(meScore)})`;
      await sleep(2500);
    }
    if (myToken !== runToken) return;
    if (!finalSt || (finalSt.status !== 'finished' && !finalSt.finished)) {
      await memApi('/api/md/room/finish', { method: 'POST', auth: true, body: { code } }).catch(() => null);
      finalSt = await memApi(`/api/md/room/status?code=${encodeURIComponent(code)}`, { auth: true }).catch(() => finalSt || { players: [] });
    }
    finishFromRoom(code, finalSt, hasAi, myPid);
  }

  async function finishFromRoom(code, st, hasAi, myPid) {
    void code;
    const list = Array.isArray(st && st.players) ? st.players : [];
    let mine = list.find((p) => p.pid === myPid);
    if (!mine) mine = list[0] || { score: 0 };
    const other = list.find((p) => p !== mine) || { name: 'Opponent', score: 0, pid: '' };
    const ms = Number(mine.score) || 0;
    const os = Number(other.score) || 0;
    const aiRoom = hasAi || list.some((p) => /^ai:/.test(String(p.pid || ''))) || !other.pid;
    const myTurn = ms > os;
    const draw = ms === os;
    const noteKey = aiRoom ? 'md2.elo_note_unrated' : 'md2.elo_note_rated';
    const noteTxt = tOr(noteKey, aiRoom ? 'Unrated practice.' : 'Rated H2H duel — Elo updated.');
    void refreshPb();

    let eloTxt = '';
    if (!aiRoom) {
      const meArena = await refreshMySideStats();
      if (meArena && typeof meArena.rating === 'number') {
        const d = Number(meArena.lastDelta) || 0;
        eloTxt = ` · Elo ${Math.round(meArena.rating)} (${d >= 0 ? '+' : ''}${d})`;
      }
    }
    setRoundLabel('Final', tOr('md2.result_complete', 'Run complete!'));
    setScoreCard('me', tOr('md2.you_label', 'You'), tOr('md2.you_label', 'You'), ms, false);
    setScoreCard('opp', other.name || tOr('md2.opponent_label', 'Opponent'), '', os, false);
    showResultCard({
      pillKey: '', pillFallback: meta.title,
      titleKey: draw ? 'md2.result_draw' : (myTurn ? 'md2.result_win' : 'md2.result_lose'),
      titleFallback: draw ? 'Draw' : (myTurn ? 'Victory!' : 'Defeat'),
      subText: `${Math.round(ms)} : ${Math.round(os)} · ${noteTxt}${eloTxt}`,
      again: true,
    });
    setStatus('', '');
  }

  /* ── Friend room ── */
  function renderRoomWaitingView(code, isHost) {
    setVisibleOnly('room');
    const codeEl = $('room-code-val');
    const linkEl = $('room-link-input');
    const qrImg = $('room-qr-img');
    const startRoomBtn = $('btn-start-room');
    const url = `${location.origin}/games/${encodeURIComponent(game)}/lobby/?c=${encodeURIComponent(code)}`;
    if (codeEl) codeEl.textContent = code;
    if (linkEl) linkEl.value = url;
    if (qrImg) { qrImg.src = `/api/md/qr?game=${encodeURIComponent(game)}&code=${encodeURIComponent(code)}&size=220`; qrImg.alt = `QR ${code}`; }
    if (startRoomBtn) startRoomBtn.hidden = !isHost;
    setStatus('', '');
  }

  async function createAndEnterFriend() {
    stopAll();
    const myToken = runToken;
    setStatus(tOr('md2.create_room', 'Create room'), '');
    const r = await memApi('/api/md/room/create', {
      method: 'POST', auth: true,
      body: { mode: '1v1', game, rounds: 5, maxPlayers: 2, name: myName() },
    });
    if (myToken !== runToken) return;
    const code = normalizeRoomCode(r.code);
    renderRoomWaitingView(code, true);
    history.replaceState(null, '', `/games/${game}/?mode=friend&room=${code}&rejoin=1`);
    enterWaitingPoll(code, true);
  }

  async function joinFriendByCode(rawCode) {
    stopAll();
    const code = normalizeRoomCode(rawCode);
    if (!code) return showSetup('friend');
    lastRoomJoin = code;
    const myToken = runToken;
    setStatus('Joining room ' + code + '…', '');
    try {
      const r = await memApi('/api/md/room/join', {
        method: 'POST', auth: true,
        body: { code, name: myName(), lang: langCode() },
      });
      if (myToken !== runToken) return;
      if (r.started || r.status === 'playing') {
        void runRoomRounds(code, { aiExpected: false });
        return;
      }
      renderRoomWaitingView(code, false);
      history.replaceState(null, '', `/games/${game}/?mode=friend&room=${code}&rejoin=1`);
      enterWaitingPoll(code, false);
    } catch (err) {
      showSetup('friend');
      setStatus(errText(err, 'Could not join that room — please retry.'), 'bad');
    }
  }

  function enterWaitingPoll(code, isHost) {
    let stopped = false;
    const timer = setInterval(() => {
      if (stopped) { clearInterval(timer); return; }
      memApi(`/api/md/room/status?code=${encodeURIComponent(code)}`, { auth: true })
        .then((st) => {
          if (stopped) return;
          const list = Array.isArray(st.players) ? st.players : [];
          const meEntry = list.find((p) => p.pid === (readSession() || {}).pid);
          const opp = list.find((p) => !meEntry || p.pid !== meEntry.pid);
          setScoreCard('me', tOr('md2.you_label', 'You'), 'Room ' + code, 0, true);
          setScoreCard('opp', opp ? opp.name : 'Waiting…', `${list.length} / 2 players`, 0, false);
          if (st.status === 'playing' || st.finished) {
            stopped = true;
            clearInterval(timer);
            activeCancel = null;
            if (st.finished || st.status === 'finished') {
              showResultCard({ pillKey: '', pillFallback: 'Room', titleKey: 'md2.result_draw', titleFallback: 'Room closed', subText: 'This room has already finished.', again: true });
            } else {
              void runRoomRounds(code, { aiExpected: false });
            }
          }
        })
        .catch(() => {});
    }, 2000);
    activeCancel = () => { stopped = true; clearInterval(timer); };
    const startRoomBtn = $('btn-start-room');
    if (startRoomBtn) {
      startRoomBtn.onclick = isHost ? async () => {
        try {
          await memApi('/api/md/room/start', {
            method: 'POST', auth: true,
            body: { code, game, rounds: 5, lang: langCode() },
          });
          stopped = true;
          clearInterval(timer);
          activeCancel = null;
          void runRoomRounds(code, { aiExpected: false });
        } catch (_) {
          // 满员自动开局已触发时 ALREADY_STARTED 属正常，由轮询接管
        }
      } : null;
    }
  }

  /* ── Ranked 匹配（8s AI 兜底 + 可取消） ── */
  async function startRankedMatch() {
    stopAll();
    const myToken = runToken;
    setVisibleOnly('setup');
    if (overlay) overlay.hidden = false;
    setStatus(tOr('md2.searching', 'Searching…'), '');
    let matchId = null;

    const cancelMatch = async () => {
      if (myToken !== runToken) return;
      stopAll();
      const cancelToken = runToken; // stopAll 已推进 token；之后若再变说明玩家重开了新匹配
      if (matchId) await memApi('/api/md/match/cancel', { method: 'POST', auth: true, body: { matchId } }).catch(() => null);
      if (runToken !== cancelToken) return; // D7：await 期间已重新开始 → 不再把 UI 重置回 setup
      showSetup('ranked');
    };
    const cancelBtn = $('btn-cancel-queue');
    if (cancelBtn) cancelBtn.onclick = () => { void cancelMatch(); };

    try {
      let res = await memApi('/api/md/match/join', {
        method: 'POST', auth: true,
        body: { game, name: myName() },
      });
      if (myToken !== runToken) return;
      matchId = res.matchId || null;
      const startedAt = Date.now();
      while (res && res.status !== 'matched' && myToken === runToken) {
        await sleep(1800);
        if (myToken !== runToken || (overlay && overlay.hidden)) return;
        if (matchId) {
          res = await memApi(`/api/md/match/poll?matchId=${encodeURIComponent(matchId)}`, { auth: true });
        } else {
          break;
        }
        if (res && res.status === 'expired') {
          throw new Error('Match queue expired — tap Start to retry.');
        }
        if (Date.now() - startedAt > 30000) throw new Error('Matchmaking timed out — retry or try AI Master.');
      }
      if (myToken !== runToken || !res || res.status !== 'matched') return;
      if (overlay) overlay.hidden = true;
      setStatus('Matched!', 'ok');
      await memApi(`/api/md/room/status?code=${encodeURIComponent(res.code)}`, { auth: true }).catch(() => null);
      void runRoomRounds(res.code, { aiExpected: res.ai === true });
    } catch (err) {
      if (myToken !== runToken) return;
      if (overlay) overlay.hidden = true;
      showSetup('ranked');
      setStatus(errText(err, 'Matchmaking failed — please retry.'), 'bad');
    }
  }

  /* ── AI Master 房（ai-room 接口建房即开局，AI 按难度补答） ── */
  async function startMasterRoom() {
    stopAll();
    const myToken = runToken;
    setVisibleOnly('rounds');
    setStatus('Creating AI room…', '');
    try {
      const r = await memApi('/api/md/mem/arena/ai-room', {
        method: 'POST', auth: true,
        body: { game, tier: masterTier, name: myName(), lang: langCode() },
      });
      if (myToken !== runToken) return;
      void runRoomRounds(r.code, { aiExpected: true });
    } catch (err) {
      showSetup('master');
      setStatus(errText(err, 'Could not create AI room — please retry.'), 'bad');
    }
  }

  /* ── Pass & Play 本地双人同屏 ── */
  async function runPassSequence(playerIdx, puzzles, totals, seedStr, token) {
    const sig = makeSignal();
    activeCancel = () => sig.cancel();
    setVisibleOnly('rounds');
    const other = playerIdx === 0 ? 1 : 0;
    for (let r = 0; r < puzzles.length; r++) {
      if (token !== runToken || sig.cancelled) return;
      const who = `Player ${playerIdx + 1}`;
      setRoundLabel(`Player ${playerIdx + 1} · Round ${r + 1} / 5`, meta.title);
      setScoreCard('me', 'Player 1', '', totals[0], playerIdx === 0);
      setScoreCard('opp', 'Player 2', '', totals[1], playerIdx === 1);
      setStatus(`${who} — ${meta.title}`, '');
      const res = await renderRound(stage, { ...puzzles[r], level: r + 1 }, {
        timing: { minAnswerMs: 200 },
        anchor: () => Promise.resolve(null),
        signal: sig,
      });
      if (!res || token !== runToken || sig.cancelled) return;
      const j = localJudge(game, puzzles[r], res.answer);
      const gained = speedGained(j.score, res.ms);
      totals[playerIdx] += gained;
      setStatus(`+${gained} pts`, j.correct ? 'ok' : '');
      setScoreCard('me', 'Player 1', '', totals[0], playerIdx === 0);
      setScoreCard('opp', 'Player 2', '', totals[1], playerIdx === 1);
      await sleep(350);
    }
    if (token !== runToken) return;
    activeCancel = null;
    if (playerIdx === 0) {
      setVisibleOnly('wait');
      const wt = $('wait-text');
      if (wt) wt.textContent = `Player 1 scored ${Math.round(totals[0])} pts. Pass the device to Player 2!`;
      let nextBtn = $('btn-pass-next');
      if (!nextBtn) {
        nextBtn = el('button', 'btn btn-violet', 'Start Player 2');
        nextBtn.id = 'btn-pass-next';
        nextBtn.type = 'button';
        const box = waitBox && waitBox.querySelector('.play-actions');
        if (box) box.prepend(nextBtn);
      }
      nextBtn.onclick = () => { void runPassSequence(1, puzzles, totals, seedStr, token); };
    } else {
      const p1 = Math.round(totals[0]);
      const p2 = Math.round(totals[1]);
      const tKey = p1 === p2 ? 'md2.result_draw' : (p2 > p1 ? '' : '');
      showResultCard({
        pillKey: 'md2.mode_pass_t', pillFallback: 'Pass & Play',
        titleKey: tKey, titleFallback: p1 === p2 ? 'Draw!' : (p1 > p2 ? 'Player 1 wins!' : 'Player 2 wins!'),
        subText: `Player 1: ${p1} pts · Player 2: ${p2} pts`,
        again: true,
      });
      setRoundLabel('Final', '2-player result');
    }
  }

  function startPassGame() {
    stopAll();
    const token = runToken;
    const seedStr = `${game}:${Date.now()}:${Math.random()}`;
    const puzzles = makeLocalPuzzles(game, seedStr);
    void runPassSequence(0, puzzles, [0, 0], seedStr, token);
  }

  /* ── 主流程分发 ── */
  function beginMode() {
    if (currentMode === 'solo') startSoloRun({ mode: 'endless' });
    else if (currentMode === 'daily') startSoloRun({ mode: 'daily' });
    else if (currentMode === 'friend') void createAndEnterFriend().catch((e) => { showSetup('friend'); setStatus(errText(e, 'Could not create room — please retry.'), 'bad'); });
    else if (currentMode === 'ranked') void startRankedMatch();
    else if (currentMode === 'master') void startMasterRoom();
    else if (currentMode === 'pass') startPassGame();
  }

  // 侧栏模式切换列表高亮与提示
  const modeLinks = document.querySelectorAll('.play-mode-list a[data-mode]');
  const normalizeMode = (raw) => {
    const m = String(raw || 'solo').toLowerCase();
    if (m === 'ai' || m === 'engine') return 'solo';
    return MODE_INFO[m] ? m : 'solo';
  };

  document.querySelectorAll('#master-tiers [data-tier]').forEach((b) => {
    b.addEventListener('click', () => setMasterTier(b.getAttribute('data-tier')));
  });

  if (startBtn) startBtn.addEventListener('click', beginMode);
  if (stopBtn) {
    stopBtn.addEventListener('click', () => {
      const wasMode = currentMode;
      showSetup(wasMode); // showSetup 会清状态栏，停止提示必须写在它之后
      setStatus('Stopped.', '');
    });
  }
  const againBtn = $('btn-play-again');
  if (againBtn) {
    againBtn.addEventListener('click', () => {
      if (currentMode === 'solo' && lastChallenge) startSoloRun({ mode: 'challenge', challengeCode: lastChallenge });
      else beginMode();
    });
  }
  const copyBtn = $('btn-copy-invite');
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      const input = $('room-link-input');
      const val = (input && input.value) || '';
      try {
        await navigator.clipboard.writeText(val);
      } catch (_) {
        if (input) { input.select(); document.execCommand('copy'); }
      }
      setKey(copyBtn, 'md2.copied', 'Copied!');
      setTimeout(() => setKey(copyBtn, 'md2.copy_link', 'Copy invite link'), 1600);
    });
  }

  // 顶部卡片名与初始文案
  const h1 = $('play-game-title');
  if (h1) h1.textContent = meta.title;

  const params = new URLSearchParams(window.location.search);
  currentMode = normalizeMode(params.get('mode') || 'solo');
  masterTier = ['easy', 'normal', 'hard'].includes(params.get('tier')) ? params.get('tier') : (params.get('level') === 'hard' ? 'hard' : 'normal');
  setMasterTier(masterTier);

  modeLinks.forEach((a) => {
    const m = a.getAttribute('data-mode');
    a.classList.toggle('btn-violet', m === currentMode);
    a.classList.toggle('btn-ghost', m !== currentMode);
  });
  const modeLabel = $('play-mode-label');
  if (modeLabel) {
    const info = MODE_INFO[currentMode] || MODE_INFO.solo;
    setKey(modeLabel, info.titleKey, info.title);
  }
  const sideTip = $('side-tip-text');
  if (sideTip) {
    const info = MODE_INFO[currentMode] || MODE_INFO.solo;
    sideTip.textContent = tOr(info.tipKey, info.tip);
  }

  void refreshMySideStats();
  void refreshPb();

  const joinCode = normalizeRoomCode(params.get('join') || '');
  const roomCode = normalizeRoomCode(params.get('room') || '');
  const cParam = String(params.get('c') || '').trim().toUpperCase();
  const explicitMode = params.get('mode');

  if (joinCode) {
    void joinFriendByCode(joinCode);
  } else if (currentMode === 'friend') {
    if (roomCode && params.get('rejoin') === '1') void joinFriendByCode(roomCode);
    else {
      createAndEnterFriend().catch((e) => { showSetup('friend'); setStatus(errText(e, 'Could not create room — please retry.'), 'bad'); });
    }
  } else if (currentMode === 'ranked' && explicitMode) {
    void startRankedMatch();
  } else if (!explicitMode && cParam) {
    // 兼容旧挑战链接 /games/<slug>/?c=<code>：优先判为挑战码，失败再试 6 位好友房码
    lastChallenge = cParam;
    currentMode = 'solo';
    showSetup('solo');
    mem.challengeGet(cParam)
      .then(() => { setStatus(`Challenge ${cParam}`, 'ok'); startSoloRun({ mode: 'challenge', challengeCode: cParam }); })
      .catch(() => {
        const room = normalizeRoomCode(cParam);
        if (room) { currentMode = 'friend'; void joinFriendByCode(room); }
        else setStatus('Challenge or room code not found.', 'bad');
      });
  } else {
    showSetup(currentMode);
    if (params.get('autostart') === '1') beginMode();
  }

  void LAUNCH_SLUGS.length;
  window.addEventListener('beforeunload', () => { try { stopAll(); } catch (_) { /* noop */ } });
}
