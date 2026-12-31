/* MemoryDuel · Arena 对局运行时（6 模式：solo / friend / ranked / pass / master / daily + ?c= 挑战）
 * 复用 Wave 1 Solo MemRunController 与房间 PvP 契约（room/create|join|start|round|status|finish + /answer）。
 * 计时约束（T-002）：/room/round 首写锚点 DO NOTHING，重复拉取不刷新锚点；
 *   每轮仍只在内存缓存中拉取一次，展示结束后 POST /room/recall-ready 幂等信标。
 */

import { mem, memApi, readSession, ensureSession, MemApiError } from '../mem/api.js';
import { renderRound, formatAnswerItem } from '../mem/game-ui.js';
import { wordbank, WORD_LANGS } from '../mem/wordbank.js';
import { MemRunController, formatPercentile } from '../mem/controller.js';
import { installHandoffConsumer, mountHandoffButton } from '../mem/handoff.js';
import {
  initShell, SITE_GAMES, LAUNCH_SLUGS, normalizeRoomCode, tierForRating, tOr,
} from './shell.js';
/* T-066：接入仓库现有合成音效引擎（sfx.ts → arena-feedback） */
import { playSfx } from '../shared/sfx.ts';
/* 真构建修复：emitArenaFeedback 由 arena-feedback.ts 导出（sfx.ts 未再导出） */
import { emitArenaFeedback } from '../shared/arena-feedback.ts';

/* T-066：游戏链路音效统一出口（开关持久化 localStorage['md-sfx']，默认开；关闭时 emit 内部静音。
   页头可见开关在 shell.js 的 .sb-sfx 按钮；sfx.ts 的 setSfx() 写同一个键）。 */
const SFX_LS_KEY = 'md-sfx';
function sfx(kind, combo) {
  try {
    if (kind === 'win' || kind === 'lose') playSfx(kind);
    else emitArenaFeedback(kind, combo ? { combo } : undefined);
  } catch (_) { /* 音效失败绝不影响对局 */ }
}

export const MODE_INFO = {
  solo: { titleKey: 'md2.mode_solo_t', title: 'Solo / Engine', tipKey: 'md2.side_tip_solo', tip: 'Endless ramp with server-side scoring. Beat your personal best and check your percentile.', startKey: 'md2.start_solo', start: 'Start solo run' },
  /* T-048（制作人裁定）：好友自开房 = 练习局，不计 Elo（服务端 rated=0） */
  friend: { titleKey: 'md2.mode_friend_t', title: 'Friend room', tipKey: 'md2.side_tip_friend', tip: 'Friendly room — practice only, no Elo change. Play 5 seeded rounds with a friend on any device.', startKey: 'md2.create_room', start: 'Create room' },
  ranked: { titleKey: 'md2.mode_ranked_t', title: 'Ranked duel', tipKey: 'md2.side_tip_ranked', tip: 'Complete all 5 rounds against another human to update Elo.', startKey: 'md2.start_match', start: 'Find ranked rival' },
  pass: { titleKey: 'md2.mode_pass_t', title: 'Pass & Play', tipKey: 'md2.side_tip_pass', tip: 'Two players alternate round by round on one device', startKey: 'md2.start_pass', start: 'Start 2-player game' },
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

/** 极简 {var} 模板替换（i18n 文案插值；缺变量保留空串，不抛错） */
function tpl(str, vars) {
  return String(str || '').replace(/\{(\w+)\}/g, (_, k) => (vars && vars[k] != null ? String(vars[k]) : ''));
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
    if (err.status === 0 || err.code === 'NETWORK') return tOr('md2.err_network', 'Network error — check your connection and retry.');
    if (err.code === 'RATE_LIMITED') return tOr('md2.err_rate', 'Too many requests — wait a moment and retry.');
    if (err.code === 'UNAUTHORIZED') return tOr('md2.err_session', 'Session expired — refresh the page and retry.');
    if (err.code === 'ROOM_FULL') return tOr('md2.err_room_full', 'That room is already full or has started.');
    if (err.code === 'ROOM_NOT_FOUND') return tOr('md2.err_room_not_found', 'Room not found — check the code.');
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

/** 带无放回抽样的确定性 RNG（T-028 color 每轮换色板，不固定前三色） */
const EMOJI_POOL = ['🦊', '🐼', '🐸', '🦋', '🐙', '🦖', '🍎', '🍋', '🍇', '🥝', '🎲', '🎯', '🚀', '🛸', '⚡', '🔥', '🐳', '🦉', '🍒', '🌈'];
/* 三款新游 Pass&Play 本地题面素材（与后端同分布；词池/色板为本地轻量版 [PLACEHOLDER]） */
/* T-020：P&P 与后端共用 12 色唯一色库 */
/* T-020 12 色唯一色板字面量：与 game-ui.js COLOR_SWATCH_META[].hex 逐项同值，
   字面量形式使 makeLocalPuzzles 可被独立单测按源码提取复算（P1A-22）。 */
const LOCAL_PALETTE = ['#FA4242', '#AE6A04', '#869310', '#3C871D', '#22A054', '#109352',
  '#2D90D2', '#2A78C6', '#5F5FDD', '#CB15F9', '#E727C1', '#DD5F78'];
/* T-005：P&P 本地词池基线（与后端 WORDS.en 同序）；运行时按界面语言从 wordbank 取词，
   字面量形式使 makeLocalPuzzles 可被独立单测按源码提取复算（P1A-22）。 */
const LOCAL_WORDS = ['anchor', 'beacon', 'bridge', 'castle', 'cloud', 'desert', 'dance', 'eagle',
  'engine', 'flame', 'forest', 'garden', 'grape', 'hammer', 'house', 'island',
  'jungle', 'knife', 'lemon', 'mountain', 'night', 'ocean', 'pencil', 'queen',
  'river', 'stone', 'table', 'umbrella', 'violin', 'window', 'yellow', 'zebra'];
const LOCAL_CARD_SYMBOLS = ['🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼', '🐨', '🐯', '🍎', '🍐', '🍊', '🍋', '🍌', '🍉', '🍇', '🍓', '🍒', '🍑', '😀', '😍', '😎', '🤔', '😴', '🥳', '😂', '😭', '🚗', '🚕', '🚌', '🚀', '🌸', '🌻', '🌈', '⭐', '🌙', '🔥', '🌲', '🍁', '⚽', '🏀', '🎾', '🎯', '🎸', '📱', '💡', '🔑'];

function makeLocalPuzzles(game, seedStr) {
  /* 内联 sample：验收脚本动态抽取本函数时仅提供 mulberry32/hashSeed，
     不依赖外部 helper，保证 P&P 5 轮题面可独立复算。 */
  const rng = mulberry32(hashSeed(seedStr));
  rng.sample = (arr, n) => {
    const pool = arr.slice();
    const out = [];
    for (let i = 0; i < n && pool.length; i++) {
      out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    }
    return out;
  };
  const list = [];
  /* T-028：P&P 本地 5 轮参数对齐房间 buildRoomPuzzles / Solo L1–L5 */
  const CARD_RAMP = [
    { pairs: 8, rows: 4, cols: 4 },
    { pairs: 8, rows: 4, cols: 4 },
    { pairs: 12, rows: 4, cols: 6 },
    { pairs: 12, rows: 4, cols: 6 },
    { pairs: 18, rows: 6, cols: 6 },
  ];
  for (let r = 0; r < 5; r++) {
    if (game === 'sequence-memory') {
      // D3：9 格无放回取样 3..7 格。旧实现有放回抽样，同一题可能重复同一格，
      // 玩家第二次点该格会被 is-picked 拦截，永远凑不满 len → Pass&Play 死局。
      const len = 3 + r;
      const cells = [0, 1, 2, 3, 4, 5, 6, 7, 8];
      for (let i = cells.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [cells[i], cells[j]] = [cells[j], cells[i]];
      }
      list.push({ game, grid: 3, len, seq: cells.slice(0, len) });
    } else if (game === 'number-recall') {
      const len = 3 + r;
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
      const palette = rng.sample(LOCAL_PALETTE, Math.min(LOCAL_PALETTE.length, Math.max(len <= 3 ? 3 : 4, len)));
      const colorOrder = Array.from({ length: palette.length }, (_, i) => i);
      for (let i = colorOrder.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [colorOrder[i], colorOrder[j]] = [colorOrder[j], colorOrder[i]];
      }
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
        targets.push({ cell, color: colorOrder[i] });
      }
      list.push({ game, len, grid: 3, palette, targets, colorCount: palette.length, inputMode: 'cell-color' });
    } else if (game === 'word-recall') {
      const len = 6 + r * 2;
      /* T-005：运行时按界面语言取六语词库；独立单测沙箱无 import 时回退字面量基线 */
      const bank = (typeof wordbank === 'function' && typeof WORD_LANGS !== 'undefined' && typeof langCode === 'function')
        ? wordbank(WORD_LANGS.includes(langCode()) ? langCode() : 'en')
        : LOCAL_WORDS;
      const pool = [...bank];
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
      const { pairs: pairCount, rows, cols } = CARD_RAMP[r];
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
      const len = 4 + r * 2;
      const pool = [...EMOJI_POOL];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      /* P2-T040（制作人裁定）找缺失项：options = 3 个取自 grid 的已出现项 + 1 个未出现过的缺失项，
         唯一正确答案 = 缺失项（哪一个没有出现过？） */
      const grid = pool.slice(0, len);
      const absent = pool.slice(len);
      const missEmoji = absent[Math.floor(rng() * absent.length)];
      const options = [grid[0], grid[1], grid[2], missEmoji];
      for (let i = options.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [options[i], options[j]] = [options[j], options[i]];
      }
      list.push({ game: 'emoji-ghost', len, grid, options, _want: options.indexOf(missEmoji) });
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
  const dt = Math.min(Math.max(Number(ms) || 5000, 0), 15000);
  const speed = Math.max(0, 1 - dt / 15000);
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
  let dailyQueue = [];

  /* P3-T081：页面主标题随模式改写 —— 普通模式用当前游戏名；daily 用中性 "Daily Mix" + 当日三款游戏名
     （来自 /api/md/mem/daily/today 的 queue，绝不硬编码 Sequence Memory 或把 daily 固定到某一款游戏） */
  function trKey(key, fallback) {
    try {
      const v = window.i18n && window.i18n.t && window.i18n.t(key);
      return (v && v !== key) ? v : fallback;
    } catch (_) { return fallback; }
  }
  function setPlayTitle(mode, games) {
    const titleEl = $('play-game-title');
    if (mode === 'daily') {
      const q = Array.isArray(games) ? games : dailyQueue;
      const names = (q || []).map((s) => (SITE_GAMES[s] ? trKey(SITE_GAMES[s].titleKey, SITE_GAMES[s].title) : s)).filter(Boolean);
      const text = names.length ? `Daily Mix: ${names.join(' · ')}` : 'Daily Mix';
      if (titleEl) titleEl.textContent = text;
      try { document.title = `${text} — MemoryDuel`; } catch (_) { /* noop */ }
    } else if (titleEl) {
      titleEl.textContent = trKey(meta.titleKey, meta.title);
    }
  }

  /* ══════════ T-058：模态焦点管理（开局/停止/结算/排位匹配队列 四个浮层统一）══════════
     dialog 语义（role="dialog" + aria-modal="true"）+ 焦点移入 + Tab 循环陷阱 + Escape 关闭 +
     关闭后焦点归还触发钮（#btn-start / #btn-play-again / #btn-cancel-queue）+ 背景内容 inert。
     注意：不得给 .is-picked/.is-revisited/.mem-wordchoice.is-picked 加 disabled/pointer-events:none（P1-B 护栏）。 */
  const FOCUSABLE_SEL = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  let modalReturnFocus = null;
  let aiNoticePending = null;

  function focusEl(node) {
    try { if (node && typeof node.focus === 'function') node.focus(); } catch (_) { /* noop */ }
  }
  function modalFocusables(root) {
    if (!root) return [];
    return Array.from(root.querySelectorAll(FOCUSABLE_SEL)).filter((n) => !n.hidden && n.getAttribute('aria-hidden') !== 'true');
  }
  function modalBackground(dialogEl) {
    const scope = [];
    document.querySelectorAll('body > *, #arena-play .wrap > *, #arena-play .play-shell > *, #arena-play .play-main-card > *, #arena-play .play-side > *, .scorebar, #mem-stage, #play-status, #btn-stop').forEach((n) => scope.push(n));
    return scope.filter((n) => n && n !== dialogEl && !n.contains(dialogEl) && !(dialogEl && dialogEl.contains(n)));
  }
  function setModalInert(dialogEl, on) {
    let list = [];
    try { list = modalBackground(dialogEl); } catch (_) { list = []; }
    list.forEach((n) => { try { if (on) n.setAttribute('inert', ''); else n.removeAttribute('inert'); } catch (_) { /* noop */ } });
  }
  function modalKeydown(e, dialogEl, onEscape) {
    if (e.key === 'Escape' || e.key === 'Esc') {
      e.preventDefault();
      if (typeof e.stopPropagation === 'function') e.stopPropagation();
      if (typeof onEscape === 'function') onEscape();
      return;
    }
    if (e.key !== 'Tab') return;
    const list = modalFocusables(dialogEl);
    if (!list.length) { e.preventDefault(); focusEl(dialogEl); return; }
    const first = list[0];
    const last = list[list.length - 1];
    const active = document.activeElement;
    const inside = dialogEl.contains(active);
    if (e.shiftKey && (active === first || !inside)) { e.preventDefault(); focusEl(last); }
    else if (!e.shiftKey && (active === last || !inside)) { e.preventDefault(); focusEl(first); }
  }
  function openModal(dialogEl, opts = {}) {
    if (!dialogEl) return;
    dialogEl.setAttribute('role', opts.role || 'dialog');
    dialogEl.setAttribute('aria-modal', 'true');
    if (!dialogEl.hasAttribute('tabindex')) dialogEl.setAttribute('tabindex', '-1');
    if (!dialogEl.__mdModalBound) {
      dialogEl.__mdModalBound = true;
      /* keydown：Tab 循环陷阱 + Escape → onEscape()（排位队列 Escape = 取消排队） */
      dialogEl.addEventListener('keydown', (e) => modalKeydown(e, dialogEl, dialogEl.__mdEscape));
    }
    dialogEl.__mdEscape = typeof opts.onEscape === 'function' ? opts.onEscape : null;
    if (opts.returnFocus !== undefined) modalReturnFocus = opts.returnFocus || null;
    else if (document.activeElement && document.activeElement !== document.body) modalReturnFocus = document.activeElement;
    setModalInert(dialogEl, true);
    focusEl(opts.initialFocus || dialogEl);
  }
  function closeModal(dialogEl, opts = {}) {
    if (!dialogEl) return;
    dialogEl.__mdEscape = null;
    setModalInert(dialogEl, false);
    if (opts.restoreFocus === false) return;
    const back = opts.focus || modalReturnFocus;
    if (back && typeof back.focus === 'function') focusEl(back);
  }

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
    /* T-058：离开结算卡（进入其它视图）→ 释放模态（解除背景 inert） */
    if (name !== 'result' && resultBox) closeModal(resultBox, { restoreFocus: false });
  }

  function setScoreCard(which, name, sub, score, turn = false) {
    const card = $(which === 'me' ? 'pcard-me' : 'pcard-opp');
    if (!card) return;
    card.classList.toggle('turn', !!turn);
    const n = card.querySelector('.pcard-name');
    const s = card.querySelector('.pcard-sub');
    const sc = card.querySelector('.pcard-score');
    const av = card.querySelector('.pcard-av');
    /* 动态文案节点：先摘 data-i18n，避免 i18n MutationObserver 回写静态词条（“你/就绪”）覆盖玩家名、关卡与状态 */
    if (n) { n.removeAttribute('data-i18n'); n.textContent = name || (which === 'me' ? tOr('md2.you_label', 'You') : tOr('md2.opponent_label', 'Opponent')); }
    if (s) { s.removeAttribute('data-i18n'); s.textContent = sub || ''; }
    if (sc) sc.textContent = score === '—' ? '—' : String(Math.round(Number(score) || 0));
    if (av) av.textContent = (name || '?').trim().slice(0, 1).toUpperCase();
  }

  function setRoundLabel(txt, totalTxt = '') {
    const r = $('score-round');
    if (r) { r.removeAttribute('data-i18n'); r.textContent = txt; }
    const sub = $('score-round-sub');
    if (sub) { sub.removeAttribute('data-i18n'); sub.textContent = totalTxt; }
  }

  /* T-031：与侧栏 shell.js 共用单次 arena/me 请求（_mePromise 去重） */
  let _mePromise = null;
  async function refreshMySideStats() {
    try {
      if (!_mePromise) {
        _mePromise = (globalThis.__mdArenaMePromise
          || (globalThis.__mdArenaMePromise = memApi('/api/md/mem/arena/me?game=all', { auth: true })))
          .catch(() => null);
      }
      const j = await _mePromise;
      const me = j && j.ok !== false ? (j.data || j) : null;
      if (!me || typeof me.rating !== 'number') return null;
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
      if (sidePb) sidePb.textContent = it ? tpl(tOr('md2.levels_n', '{n} levels'), { n: it.bestCleared }) : '—';
    } catch (_) { /* ignore */ }
  }

  function setMasterTier(tier) {
    masterTier = ['easy', 'normal', 'hard'].includes(tier) ? tier : 'normal';
    // P3-T086：可编程选中态 —— aria-pressed 与 masterTier 同步，任一时刻恰 1 个 true
    document.querySelectorAll('#master-tiers [data-tier]').forEach((b) => {
      const on = b.getAttribute('data-tier') === masterTier;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function showSetup(mode = currentMode, opts = {}) {
    const keepStatus = !!(opts && opts.keepStatus);
    stopAll();
    currentMode = mode;
    syncModeLinks(mode); // P3-T086：模式切换时同步 .play-mode-list 的 aria-current
    setPlayTitle(mode); // P3-T081：标题随模式改写（daily → Daily Mix + 当日三款）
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
    if (!keepStatus) /* 状态由当前视图管理，不清空错误提示 */
    setRoundLabel(tOr('md2.round_ready', 'Ready'), '');
    setScoreCard('me', tOr('md2.you_label', 'You'), tOr(info.titleKey, info.title), 0, false);
    setScoreCard('opp', mode === 'master' ? tOr('md2.ai_label', 'Memory Bot') : tOr('md2.opponent_label', 'Opponent'), '', 0, false);
  }

  function stopAll() {
    runToken++;
    if (soloCtl) { try { soloCtl.stop(); } catch (_) { /* noop */ } soloCtl = null; }
    if (activeCancel) { try { activeCancel(); } catch (_) { /* noop */ } activeCancel = null; }
    if (overlay) {
      overlay.hidden = true;
      closeModal(overlay, { restoreFocus: false });
    }
    if (aiNoticePending) { const r = aiNoticePending; aiNoticePending = null; try { r(false); } catch (_) { /* noop */ } }
  }

  function showResultCard({ pillKey, pillFallback, titleKey, titleFallback, subText, again = true, verdict = null, answer = null, win = null }) {
    setVisibleOnly('result');
    const pill = $('result-pill');
    const title = $('result-title');
    const sub = $('result-sub');
    if (pill) setKey(pill, pillKey || '', pillFallback || '');
    if (title) setKey(title, titleKey || '', titleFallback || '');
    if (sub) sub.textContent = subText || '';
    /* T-022：仅提交结算后渲染复盘；首错位严格取自服务端 verdict.score 前缀命中数，
       作答阶段不得显示 .is-wrong/.is-correct 红绿 oracle。 */
    const card = $('play-result') || resultBox;
    let review = card && card.querySelector('.result-review');
    if (review) review.remove();
    /* P3-T085：结算四态（胜/平/负/PB）用类名 + data-outcome 非文案区分；PB 追加金徽章与一次性小彩带（≤120 片、≤1.2s） */
    if (card) {
      const isNewPb = !!(verdict && verdict.pb && verdict.pb.isNewPb);
      const outcome = win === false ? 'lose' : (win === true ? 'win' : 'draw');
      card.classList.remove('is-win', 'is-lose', 'is-draw', 'is-pb', 'is-milestone');
      card.classList.add('is-' + outcome);
      if (isNewPb) card.classList.add('is-pb', 'is-milestone');
      card.setAttribute('data-outcome', isNewPb ? 'pb' : outcome);
      [...card.querySelectorAll('.pb-badge, .confetti-layer')].forEach((n) => n.remove());
      if (isNewPb) {
        const badge = document.createElement('div');
        badge.className = 'pb-badge gold-badge';
        badge.setAttribute('role', 'status');
        badge.textContent = tOr('md2.new_pb_badge', '★ New PB');
        const anchor = card.querySelector('.result-pill') || card.firstChild;
        if (anchor && anchor.parentNode === card) card.insertBefore(badge, anchor.nextSibling);
        else card.insertBefore(badge, card.firstChild);
      }
      const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
      if ((outcome === 'win' || isNewPb) && !reduceMotion) {
        const layer = document.createElement('div');
        layer.className = 'confetti-layer';
        layer.setAttribute('aria-hidden', 'true');
        const COLORS = ['#F59E0B', '#FDE68A', '#7C3AED', '#34D399', '#60A5FA', '#F472B6'];
        const COUNT = 48; // ≤120 片
        for (let i = 0; i < COUNT; i++) {
          const piece = document.createElement('i');
          piece.className = 'confetti-piece';
          piece.style.left = ((i * 37) % 100) + '%';
          piece.style.background = COLORS[i % COLORS.length];
          piece.style.setProperty('--cdx', (((i * 53) % 81) - 40) + 'px');
          piece.style.setProperty('--cdy', (120 + ((i * 29) % 140)) + 'px');
          piece.style.setProperty('--cdr', (((i * 71) % 540) - 270) + 'deg');
          piece.style.setProperty('--cd', (0.7 + ((i % 5) * 0.08)).toFixed(2) + 's'); // ≤1.04s
          piece.style.animationDelay = ((i % 6) * 0.03).toFixed(2) + 's';
          layer.appendChild(piece);
        }
        card.appendChild(layer);
        setTimeout(() => { try { layer.remove(); } catch (_) { /* noop */ } }, 1250);
      }
    }
    if (verdict && verdict.correct === false && card) {
      const hit = Math.max(0, Number(verdict.score) || 0);
      const seq = Array.isArray(answer) ? answer : (Array.isArray(verdict.answer) ? verdict.answer : []);
      if (seq.length > 0) {
        review = document.createElement('div');
        review.className = 'result-review';
        const row = document.createElement('div');
        row.className = 'review-row';
        seq.forEach((val, i) => {
          const item = document.createElement('span');
          const wrong = i === hit;
          item.className = 'review-item ' + (i < hit ? 'is-correct' : (wrong ? 'is-wrong' : ''));
          const mark = document.createElement('span');
          mark.className = 'review-mark';
          mark.textContent = i < hit ? '✓' : (wrong ? '✗' : '·');
          /* MD2-27：对象型作答（color-recall 的 {cell,color}）走统一格式化，禁止直接 String(val) 落成 [object Object] */
          const itemText = formatAnswerItem(val, game, langCode());
          item.append(mark, document.createTextNode(itemText || '—'));
          row.appendChild(item);
        });
        review.appendChild(row);
        const actions = card.querySelector('.play-actions');
        if (actions) card.insertBefore(review, actions);
        else card.appendChild(review);
      }
    }
    const againBtn = $('btn-play-again');
    if (againBtn) againBtn.hidden = !again;
    /* T-066：结算音效 —— 过关/胜利和弦（win）或失败低音（lose → error 音色） */
    sfx((win !== null ? !!win : !(verdict && verdict.correct === false)) ? 'win' : 'lose');
    /* T-058：#play-result 结果卡模态化 —— role='dialog' + aria-modal="true" + 焦点移入 #btn-play-again；
       Escape 关闭回设置页并把焦点归还 #btn-start；背景内容 inert。 */
    openModal(card, {
      role: 'dialog',
      initialFocus: againBtn || card,
      onEscape: () => { dismissResultCard(); },
    });
  }

  /* T-058：Escape 关闭结果卡 → 回到当前模式的设置页，焦点归还 #btn-start */
  function dismissResultCard() {
    const card = $('play-result') || resultBox;
    closeModal(card, { restoreFocus: false });
    showSetup(currentMode);
    focusEl(startBtn || $('btn-start'));
  }

  /* ── Solo / Daily / 挑战码（走 Wave 1 服务端 run 状态机） ── */
  function startSoloRun({ mode = 'endless', challengeCode = '' } = {}) {
    stopAll();
    currentMode = mode === 'daily' ? 'daily' : currentMode;
    setVisibleOnly('rounds');
    setStatus(tOr('md2.loading', 'Loading…'), '');
    setRoundLabel(tpl(tOr('md2.level_n', 'Level {n}'), { n: 1 }), mode === 'daily' ? tOr('md2.mode_daily_t', 'Daily Mix') : tOr('md2.mode_solo_t', 'Solo / Engine'));
    const mySession = runToken;
    soloCtl = new MemRunController({
      stage,
      status: statusEl,
      /* T-066：play.js 的 onResult 已按同一事件表发声（combo/error + 结算 win/lose），控制器侧静音避免双响 */
      quietSfx: true,
      onResult: (v, round, ms) => {
        if (mySession !== runToken) return;
        /* T-066：过关 → 上行连击音（combo 随关卡递进）；未过关 → 失败低音 */
        if (v && v.passed) sfx('combo', Number(round && round.level) || 1);
        else sfx('error');
        /* P3-T085 L2：过关绿扩散环 250ms（一次性类，结束即摘除；reduced-motion 下由 CSS 置 animation:none） */
        if (v && v.passed) {
          const g = document.querySelector('.mem-grid');
          if (g) { g.classList.add('is-pass-ring'); setTimeout(() => { try { g.classList.remove('is-pass-ring'); } catch (_) { /* noop */ } }, 280); }
        }
        // D6：分数卡显示本局累计总分 runScore（缺省回退单关 score），与结算/入榜分数同口径
        const total = v.runScore != null ? Number(v.runScore) : (Number(v.score) || 0);
        setRoundLabel(tpl(tOr('md2.level_n', 'Level {n}'), { n: round.level || v.level || '' }), mode === 'daily' ? tOr('md2.mode_daily_t', 'Daily Mix') : tOr('md2.mode_solo_t', 'Solo / Engine'));
        setScoreCard('me', tOr('md2.you_label', 'You'), v.passed ? tOr('md2.passed', 'Passed') : tOr('md2.run_over', 'Run over'), total, true);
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
          // P3-T099：开轮即按 st.round.level 同步记分牌关卡标签（与舞台同源），不再等 onResult 结算后才更新
          if (st.round && st.round.level) setRoundLabel(tpl(tOr('md2.level_n', 'Level {n}'), { n: st.round.level }), mode === 'daily' ? tOr('md2.mode_daily_t', 'Daily Mix') : tOr('md2.mode_solo_t', 'Solo / Engine'));
        } else if (st.state === 'finished') {
          const verdict = st.verdict || {};
          const v = verdict;
          const pct = formatPercentile(v.benchmark) || '';
          // D6：结算标题使用本局累计总分 runScore（= DB 入榜/入 PB 的 score_sum），不再用最后一关的单关分
          const finalScore = v.runScore != null ? Number(v.runScore) : (v.score != null ? Number(v.score) : null);
          const hit = Math.max(0, Number(verdict.score) || 0);
          const failReason = verdict.correct === false
            ? (v.reason || v.msg || tpl(tOr('md2.first_mistake', 'First mistake at step {n}'), { n: hit + 1 }))
            : '';
          const parts = [
            tpl(tOr('md2.level_n', 'Level {n}'), { n: v.level || '—' }),
            finalScore > 0 && v.pb && v.pb.isNewPb ? tOr('md2.new_pb_short', 'New personal best!') : '',
            failReason,
            pct,
          ].filter(Boolean);
          void refreshPb();
          showResultCard({
            pillKey: verdict.correct === false ? '' : (mode === 'daily' ? 'md2.mode_daily_t' : 'md2.mode_solo_t'),
            pillFallback: verdict.correct === false ? tOr('md2.run_over_pill', '✗ Run over') : (mode === 'daily' ? 'Daily Mix' : 'Solo'),
            titleKey: '',
            /* 失败局：胶囊显示「✗ Run over」，标题仍显示累计得分（与旧版 ✗ RUN OVER + Run · N pts 信息结构一致） */
            titleFallback: tpl(mode === 'daily' ? tOr('md2.daily_title_pts', 'Daily Mix · {score} pts') : tOr('md2.run_title_pts', 'Run · {score} pts'), { score: finalScore != null ? finalScore : '' }),
            subText: parts.join(' · ') + (v.daily && v.daily.myRank ? ' · ' + tpl(tOr('md2.rank_n', 'Rank #{n}'), { n: v.daily.myRank }) : ''),
            again: true,
            verdict,
            answer: st.answer,
            win: verdict.correct !== false,
          });
        } else if (st.state === 'error') {
          if (stopBtn) stopBtn.hidden = true;
          // D5：保留错误提示（旧实现 showSetup 里 setStatus('','') 会把它清空）
          showSetup(currentMode, { keepStatus: true });
          if (st.message) setStatus(st.message, 'bad');
        }
      },
    });
    const startOpts = mode === 'daily'
      ? { game: 'number-recall', mode: 'daily', lang: langCode() }
      : challengeCode
        ? { game, mode: 'challenge', challengeCode, lang: langCode() }
        : { game, mode: 'endless', lang: langCode() };
    void soloCtl.start(startOpts);
  }

  /* ── T-010：房间逐轮状态机 + 指数退避 + 可恢复错误态 ── */
  const ROOM_STATES = Object.freeze({
    LOADING: 'loading-round',
    SHOWING: 'showing-stimulus',
    AWAITING: 'awaiting-recall-ready',
    ACCEPTING: 'accepting-answer',
    SUBMITTING: 'submitting',
    SETTLED: 'round-settled',
    ERROR: 'recoverable-error',
  });
  const RETRY_BACKOFF_MS = [300, 900, 2700];
  window.addEventListener('unhandledrejection', (e) => {
    if (e && e.preventDefault) e.preventDefault();
  });

  async function callWithRetry(task, sig) {
    const startedAt = Date.now();
    let lastErr = null;
    for (let attempt = 0; attempt <= RETRY_BACKOFF_MS.length; attempt++) {
      if (sig.cancelled) return null;
      try { return await task(); } catch (err) {
        lastErr = err;
        if (sig.cancelled || (err instanceof MemApiError && [400, 401, 403, 404, 409].includes(err.status))) {
          if (err instanceof MemApiError && err.status === 401) await ensureSession().catch(() => {});
          throw err;
        }
        if (attempt === RETRY_BACKOFF_MS.length || Date.now() - startedAt > 8000) break;
        if (err instanceof MemApiError && err.status === 401) await ensureSession().catch(() => {});
        await sleep(RETRY_BACKOFF_MS[attempt]);
      }
    }
    throw lastErr;
  }

  /* ── 通用房间 PvP 逐轮循环（每轮 /room/round 只拉一次） ── */
  async function runRoomRounds(code, { aiExpected = false, sourceHint = '' } = {}) {
    stopAll();
    const myToken = ++runToken;
    const sig = makeSignal();
    setVisibleOnly('rounds');
    let roomState = ROOM_STATES.LOADING;
    const setRoomState = (s) => {
      roomState = s;
      if (statusEl) statusEl.dataset.roomState = s;
    };
    setRoomState(ROOM_STATES.LOADING);
    setStatus(tOr('md2.starting_room', 'Starting room…'), '');

    let stopped = false;
    let pollId = null;
    activeCancel = () => { stopped = true; sig.cancel(); if (pollId) clearInterval(pollId); };

    let meScore = 0;
    let oppScore = 0;
    let oppName = tOr('md2.opponent_label', 'Opponent');
    let hasAi = aiExpected;
    let hadTimingInvalid = false;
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

    const showRecoverable = (retryFn, text) => {
      setRoomState(ROOM_STATES.ERROR);
      setStatus(text || tOr('md2.conn_lost_retry', 'Connection lost — retry this round.'), 'bad');
      const box = (stage && stage.querySelector('.play-actions')) || stage;
      if (!box) return;
      const old = box.querySelector('#btn-retry-round');
      if (old) old.remove();
      const btn = el('button', 'btn btn-violet', tOr('md2.retry_round', 'Retry round'));
      btn.id = 'btn-retry-round';
      btn.type = 'button';
      btn.addEventListener('click', () => { btn.remove(); void retryFn(); });
      box.appendChild(btn);
    };

    let st = await callWithRetry(
      () => memApi(`/api/md/room/status?code=${encodeURIComponent(code)}`, { auth: true }), sig,
    );
    if (!st || myToken !== runToken || sig.cancelled) return;
    if (st.status !== 'playing') {
      for (let i = 0; i < 20 && st.status === 'waiting' && myToken === runToken; i++) {
        await sleep(1500);
        st = await memApi(`/api/md/room/status?code=${encodeURIComponent(code)}`, { auth: true });
      }
    }
    if (st.status === 'finished' || st.finished === true) {
      return finishFromRoom(code, applyStatus(st) || st, hasAi, myPid, hadTimingInvalid, sourceHint);
    }
    applyStatus(st);
    const total = Math.min(5, Number(st.totalRounds) || 5);
    const cache = new Map();
    /* T-037/T-047：rejoin 恢复。服务端 /room/status 对成员返回 players[].answeredRounds，
       这里跳过「我方已作答」的轮次，从首个未答轮继续，不再从第 1 轮重播空转。
       （旧服务端无该字段时退化为空集 = 原行为，不引入新失败面。） */
    const mineEntry = (Array.isArray(st.players) ? st.players : [])
      .find((p) => myPid && p.pid === myPid);
    const answeredRounds = new Set(
      (Array.isArray(mineEntry && mineEntry.answeredRounds) ? mineEntry.answeredRounds : [])
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n >= 0),
    );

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
      /* T-037：已答过的轮次直接跳过（不重拉 /room/round、不重播、不重置计时锚点） */
      if (answeredRounds.has(r)) continue;
      const playRound = async () => {
        setRoundLabel(tpl(tOr('md2.round_of', 'Round {r} / {t}'), { r: r + 1, t: total }), tOr(meta.titleKey, meta.title));
        setRoomState(ROOM_STATES.LOADING);
        setStatus(tpl(tOr('md2.round_loading', 'Round {r} of {t} — loading…'), { r: r + 1, t: total }), '');
        let data = cache.get(r);
        if (!data) {
          // 每轮只拉一次；服务端首写锚点不覆盖；单次网络抖动自动退避重试
          data = await callWithRetry(
            () => memApi(`/api/md/room/round?code=${encodeURIComponent(code)}&round=${r}`, { auth: true }), sig,
          );
          if (!data) return;
          cache.set(r, data);
        }
        let readySent = false;
        const onShown = async () => {
          if (readySent || myToken !== runToken || sig.cancelled) return;
          setRoomState(ROOM_STATES.AWAITING);
          readySent = true;
          await callWithRetry(() => memApi('/api/md/room/recall-ready', {
            method: 'POST', auth: true, body: { code, round: r },
          }), sig).catch(() => {});
        };
        const revealCard = async (slot) => {
          const card = await callWithRetry(() => memApi('/api/md/room/card-reveal', {
            method: 'POST', auth: true, body: { code, round: r, slot },
          }), sig);
          return card && card.symbol;
        };
        const stimulus = { ...(data.puzzle || {}), game: data.game || game, level: r + 1 };
        setRoomState(ROOM_STATES.SHOWING);
        /* T-068：新关开始前清空上一关残留的状态栏（如「Round N: +X pts」「Passed」），不残留到下一关 */
        setStatus('', '');
        const res = await renderRound(stage, stimulus, {
          timing: {
            showMs: Number(data.showMs) || 0,
            minAnswerMs: Number(data.recallFloorMs) || Number(data.minAnswerMs) || 0,
          },
          anchor: () => Promise.resolve(null),
          onShown, revealCard,
          signal: sig,
        });
        if (!res || myToken !== runToken || sig.cancelled) return;
        setRoomState(ROOM_STATES.ACCEPTING);
        setRoomState(ROOM_STATES.SUBMITTING);
        setStatus(tOr('md2.sending_answer', 'Sending your answer…'), '');
        // ms 仅作诊断；速度由服务端 t0 唯一裁决；同 payload 重复提交幂等
        const out = await callWithRetry(() => memApi('/api/md/answer', {
          method: 'POST', auth: true,
          body: { code, round: r, payload: res.answer, ms: res.ms },
        }), sig);
        if (!out || myToken !== runToken || sig.cancelled) return;
        setRoomState(ROOM_STATES.SETTLED);
        if (out.already === true) {
          // 幂等恢复：服务端已计分，前端不再重复累加 gained
          setStatus(tpl(tOr('md2.round_restored', 'Round {r}: restored (already answered)'), { r: r + 1 }), 'ok');
          return out;
        }
        if (out.timingInvalid || (out.detail && out.detail.timingInvalid)) {
          hadTimingInvalid = true;
          setStatus(tOr('md2.timing_invalid', 'Too fast to count — answer invalid, no points or rating.'), 'bad');
          sfx('error');
        } else {
          meScore = Math.round((meScore + (Number(out.gained) || 0)) * 10) / 10;
          setScoreCard('me', tOr('md2.you_label', 'You'), `+${out.gained || 0} pts`, meScore, true);
          /* T-068：房间错轮必须标 'bad'（红色状态栏），不再落回中性空 kind */
          setStatus(out.correct ? `+${out.gained} pts` : `Round ${r + 1}: +${out.gained || 0} pts`, out.correct ? 'ok' : 'bad');
          /* T-066：判对 → 成功音（combo 随轮次递进）；判错 → 失败音 */
          if (out.correct) sfx('combo', r + 1); else sfx('error');
        }
        return out;
      };
      let out = null;
      try { out = await playRound(); } catch (err) {
        if (myToken !== runToken || sig.cancelled || roomState === ROOM_STATES.ERROR) { clearInterval(pollId); return; }
        showRecoverable(() => playRound().catch((e2) => showRecoverable(() => playRound(), errText(e2, tOr('md2.could_not_load_round', 'Could not load this round.')))),
          errText(err, tOr('md2.conn_lost_retry', 'Connection lost — retry this round.')));
        return;
      }
      if (!out || myToken !== runToken || sig.cancelled) { clearInterval(pollId); return; }
      if (out.allDone) break;
    }

    clearInterval(pollId);
    if (myToken !== runToken || sig.cancelled) return;

    // 我方 5 轮已打完：等对手完成或触发幂等结算
    setVisibleOnly('wait');
    const waitText = $('wait-text');
    const waitBoxEl = $('play-wait');
    const deadline = Date.now() + 120000;
    let finalSt = null;
    while (Date.now() < deadline && myToken === runToken) {
      try {
        finalSt = await memApi(`/api/md/room/status?code=${encodeURIComponent(code)}`, { auth: true });
        applyStatus(finalSt);
        if (finalSt.status === 'finished' || finalSt.finished === true) break;
        finalSt = null;
      } catch (_) { /* retry */ }
      if (waitText) waitText.textContent = tpl(tOr('md2.wait_opponent_score', 'Waiting for opponent to finish the remaining rounds… (your score {n})'), { n: Math.round(meScore) });
      await sleep(2500);
    }
    if (myToken !== runToken) return;
    if (!finalSt) {
      await memApi('/api/md/room/finish', { method: 'POST', auth: true, body: { code } }).catch(() => null);
      finalSt = await memApi(`/api/md/room/status?code=${encodeURIComponent(code)}`, { auth: true }).catch(() => null);
    }
    if (finalSt && (finalSt.status === 'finished' || finalSt.finished === true)) {
      finishFromRoom(code, finalSt, hasAi, myPid, hadTimingInvalid, sourceHint);
      return;
    }
    /* T-047：120s 内服务端仍未给出 finished —— 绝不按本地累计分伪造 Victory/Defeat 与 "Elo updated"。
       服务端 partial settle 要 ageMs≥30min 或静默 10min（arena.js 跳过 partial 的 Elo），
       所以这里只告知「对手未完成 / 等待裁决」，并明确 Elo 未变。 */
    clearInterval(pollId);
    setRoomState(ROOM_STATES.ERROR);
    if (waitText) {
      waitText.textContent = tOr('md2.wait_opponent_unresolved',
        'Your rival has not finished the remaining rounds yet. The duel will be settled once both players finish — no Elo change has been recorded yet.');
    }
    setStatus(tOr('md2.wait_opponent_unresolved_short',
      'Waiting for opponent — duel not settled yet (Elo unchanged).'), 'bad');
    if (waitBoxEl) {
      const old = waitBoxEl.querySelector('#btn-wait-exit');
      if (old) old.remove();
      const exit = el('button', 'btn btn-ghost', tOr('md2.back_to_modes', 'Back to modes'));
      exit.id = 'btn-wait-exit';
      exit.type = 'button';
      exit.addEventListener('click', () => showSetup(currentMode));
      waitBoxEl.appendChild(exit);
    }
  }

  async function finishFromRoom(code, st, hasAi, myPid, hadTimingInvalid = false, sourceHint = '') {
    void code;
    /* T-047：只有服务端明确 finished 才允许渲染胜负卡与 Elo 结论。
       否则（对手未完成 / 等待裁决）直接返回，不产生任何伪造结果。 */
    if (!st || (st.status !== 'finished' && st.finished !== true)) return false;
    const list = Array.isArray(st && st.players) ? st.players : [];
    let mine = list.find((p) => p.pid === myPid);
    if (!mine) mine = list[0] || { score: 0 };
    const other = list.find((p) => p !== mine) || { name: 'Opponent', score: 0, pid: '' };
    const ms = Number(mine.score) || 0;
    const os = Number(other.score) || 0;
    const aiRoom = hasAi || list.some((p) => /^ai:/.test(String(p.pid || ''))) || !other.pid;
    /* T-048（制作人裁定）：好友自开房 = 练习局，不计 Elo；只有排位匹配房（source=ranked）且全程真人 2 人才计分 */
    /* 旧后端 room/status 不带 source：用进入路径的 sourceHint 兜底（好友建房/加房/邀请码=friend）；新后端下发 source 时以服务端为准 */
    const roomSource = String((st && st.source) || sourceHint || '').toLowerCase();
    const unratedRoom = aiRoom || roomSource === 'friend' || roomSource === 'ai' || roomSource === 'master';
    /* 结算卡展示的是四舍五入整数分：胜负判定必须用同一口径，否则 32.4 : 32.1 会显示「32 : 32」却判一方胜/负 */
    const msR = Math.round(ms);
    const osR = Math.round(os);
    const myTurn = msR > osR;
    const draw = msR === osR;
    const noteKey = unratedRoom ? (aiRoom ? 'md2.elo_note_ai' : 'md2.elo_note_unrated') : 'md2.elo_note_rated';
    const noteFb = unratedRoom
      ? (aiRoom ? 'AI practice — unrated, no Elo change.' : 'Practice / friendly room — unrated, no Elo change.')
      : 'Rated H2H duel — Elo updated.';
    const noteTxt = hadTimingInvalid
      ? tOr('md2.elo_note_timing_invalid', 'Invalid timing detected — this duel does not count toward Elo.')
      : tOr(noteKey, noteFb);
    void refreshPb();

    let eloTxt = '';
    if (!unratedRoom) {
      const meArena = await refreshMySideStats();
      if (meArena && typeof meArena.rating === 'number') {
        const d = Number(meArena.lastDelta) || 0;
        eloTxt = ` · Elo ${Math.round(meArena.rating)} (${d >= 0 ? '+' : ''}${d})`;
      }
    }
    setRoundLabel(tOr('md2.final_label', 'Final'), tOr('md2.result_complete', 'Run complete!'));
    setScoreCard('me', tOr('md2.you_label', 'You'), tOr('md2.you_label', 'You'), ms, false);
    setScoreCard('opp', other.name || tOr('md2.opponent_label', 'Opponent'), '', os, false);
    setStatus('', ''); /* T-049：结算前清掉顶部残留的「+X pts」状态栏文案 */
    showResultCard({
      pillKey: meta.titleKey || '', pillFallback: meta.title,
      titleKey: draw ? 'md2.result_draw' : (myTurn ? 'md2.result_win' : 'md2.result_lose'),
      titleFallback: draw ? 'Draw' : (myTurn ? 'Victory!' : 'Defeat'),
      subText: `${msR} : ${osR} · ${noteTxt}${eloTxt}`,
      again: true,
      win: draw ? null : myTurn,
    });
    /* 状态由当前视图管理，不清空错误提示 */
  }

  /* ── Friend room ── */
  /* T-037：房码展示节点只有一个写入口 —— 房主建房、客人加入、重连恢复都在同一处回填真实 code，
     避免客人进房后 #room-code-val 仍停留在占位 `------`。 */
  function syncRoomCodeDisplay(code) {
    const c = normalizeRoomCode(code);
    if (!c) return;
    const codeEl = $('room-code-val');
    const linkEl = $('room-link-input');
    const qrImg = $('room-qr-img');
    if (codeEl) codeEl.textContent = c;
    if (linkEl) linkEl.value = `${location.origin}/games/${encodeURIComponent(game)}/lobby/?c=${encodeURIComponent(c)}`;
    if (qrImg) {
      qrImg.src = `/api/md/qr?game=${encodeURIComponent(game)}&code=${encodeURIComponent(c)}&size=220`;
      qrImg.alt = `QR ${c}`;
    }
  }

  function renderRoomWaitingView(code, isHost) {
    setVisibleOnly('room');
    syncRoomCodeDisplay(code);
    const startRoomBtn = $('btn-start-room');
    if (startRoomBtn) startRoomBtn.hidden = !isHost;
    /* 状态由当前视图管理，不清空错误提示 */
  }

  async function createAndEnterFriend() {
    stopAll();
    const myToken = runToken;
    setStatus(tOr('md2.creating_room', 'Creating room…'), '');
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
    /* T-037：一拿到合法房码就回填展示节点（客人不再是 `------`），
       后续无论走等待轮询还是直接进轮次都能看到真实房码。 */
    syncRoomCodeDisplay(code);
    const myToken = runToken;
    setStatus(tpl(tOr('md2.joining_room', 'Joining room {code}…'), { code }), '');
    try {
      const r = await memApi('/api/md/room/join', {
        method: 'POST', auth: true,
        body: { code, name: myName(), lang: langCode() },
      });
      if (myToken !== runToken) return;
      if (r.started || r.status === 'playing') {
        if (r.finished || r.status === 'finished') {
          showResultCard({ pillKey: 'md2.room_pill', pillFallback: 'Room', titleKey: 'md2.room_closed', titleFallback: 'Room closed', subText: tOr('md2.room_finished_sub', 'This room has already finished.'), again: true });
          return;
        }
        void runRoomRounds(code, { aiExpected: false, sourceHint: 'friend' });
        return;
      }
      renderRoomWaitingView(code, false);
      history.replaceState(null, '', `/games/${game}/?mode=friend&room=${code}&rejoin=1`);
      enterWaitingPoll(code, false);
    } catch (err) {
      /* T-037：带 room= 直开时，join 失败（过期/不存在）不得自动 POST /room/create ——
         否则每打开一次旧链接就多建一间空房。只给可读错误并留在设置页由玩家显式建房。 */
      showSetup('friend');
      const notFound = err instanceof MemApiError && (err.code === 'ROOM_NOT_FOUND' || err.status === 404);
      setStatus(notFound
        ? tpl(tOr('md2.room_not_found_msg', 'Room {code} was not found — it may have expired. Tap “Create room” to start a new one.'), { code })
        : errText(err, tOr('md2.join_failed', 'Could not join that room — please retry.')), 'bad');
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
          /* T-027/P1A-21：非排位好友房至少 2 真人才能开局；单人不得留空 bundle 的 playing 房 */
          if (startRoomBtn && isHost) {
            startRoomBtn.disabled = list.length < 2;
            if (list.length < 2) setStatus(tOr('md2.waiting_friend', 'Waiting for a friend to join before starting…'), '');
          }
          setScoreCard('me', tOr('md2.you_label', 'You'), tOr('md2.room_pill', 'Room') + ' ' + code, 0, true);
          setScoreCard('opp', opp ? opp.name : tOr('md2.waiting', 'Waiting…'), tpl(tOr('md2.players_n', '{n} / 2 players'), { n: list.length }), 0, false);
          if (st.status === 'playing' || st.finished) {
            stopped = true;
            clearInterval(timer);
            activeCancel = null;
            if (st.finished || st.status === 'finished') {
              showResultCard({ pillKey: 'md2.room_pill', pillFallback: 'Room', titleKey: 'md2.room_closed', titleFallback: 'Room closed', subText: tOr('md2.room_finished_sub', 'This room has already finished.'), again: true });
            } else {
              void runRoomRounds(code, { aiExpected: false, sourceHint: 'friend' });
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
          const cur = await memApi(`/api/md/room/status?code=${encodeURIComponent(code)}`, { auth: true });
          const players = Array.isArray(cur && cur.players) ? cur.players : [];
          if (players.length < 2) {
            setStatus(tOr('md2.waiting_friend', 'Waiting for a friend to join before starting…'), '');
            return;
          }
          await memApi('/api/md/room/start', {
            method: 'POST', auth: true,
            body: { code, game, rounds: 5, lang: langCode() },
          });
          stopped = true;
          clearInterval(timer);
          activeCancel = null;
          void runRoomRounds(code, { aiExpected: false, sourceHint: 'friend' });
        } catch (e) {
          if (e instanceof MemApiError && (e.code === 'WAITING_FOR_PLAYERS' || e.code === 'BAD_PARAM')) {
            setStatus(tOr('md2.waiting_friend', 'Waiting for a friend to join before starting…'), '');
          }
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
      setStatus(tOr('md2.queue_cancelled', 'Search cancelled.'), '');
      focusEl(startBtn || $('btn-start'));
    };
    const cancelBtn = $('btn-cancel-queue');
    if (cancelBtn) cancelBtn.onclick = () => { void cancelMatch(); };
    /* T-058：排队浮层 #queue-overlay 统一模态 —— openModal 写入 role="dialog" + aria-modal="true"，
       焦点移入 #btn-cancel-queue，Tab 循环陷阱，Escape = 取消排队，背景 inert，关闭后焦点归还 #btn-start。 */
    openModal(overlay, { role: 'dialog', initialFocus: cancelBtn || overlay, onEscape: () => { void cancelMatch(); }, returnFocus: startBtn || $('btn-start') });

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
          throw new Error(tOr('md2.queue_expired', 'Match queue expired — tap Start to retry.'));
        }
        if (Date.now() - startedAt > 30000) throw new Error(tOr('md2.queue_timeout', 'Matchmaking timed out — retry or try AI Master.'));
      }
      if (myToken !== runToken || !res || res.status !== 'matched') return;
      if (res.ai === true) {
        /* T-046（制作人裁定）：8s 无真人不得静默开局 —— 先展示英文固定提示条（不随语言切换丢失）：
           "No human player found in 8s — starting an AI practice match (unrated, does not affect Elo)"；
           玩家点「Practice with AI」或 3.5s 后自动进入；AI 练习局不写 mem_pvp_rating / players.rating。 */
        const goPractice = await showAiPracticeNotice(myToken);
        if (!goPractice || myToken !== runToken) return;
      }
      if (overlay) overlay.hidden = true;
      closeModal(overlay, { restoreFocus: false });
      setStatus(res.ai === true ? tOr('md2.ai_practice_status', 'AI practice (unrated, does not affect Elo)') : tOr('md2.matched', 'Matched!'), 'ok');
      await memApi(`/api/md/room/status?code=${encodeURIComponent(res.code)}`, { auth: true }).catch(() => null);
      void runRoomRounds(res.code, { aiExpected: res.ai === true, sourceHint: 'ranked' });
    } catch (err) {
      if (myToken !== runToken) return;
      if (overlay) overlay.hidden = true;
      closeModal(overlay, { restoreFocus: false });
      showSetup('ranked');
      setStatus(errText(err, tOr('md2.matchmaking_failed', 'Matchmaking failed — please retry.')), 'bad');
    }
  }

  /* T-046：8s 无真人 → 开局前在队列浮层里明确告知「AI practice — unrated, does not affect Elo」，
     返回 Promise<boolean>（true = 进入 AI 练习局；false = 已取消/被 stopAll 打断）。文案固定英文，不被语言切换覆盖。 */
  function showAiPracticeNotice(myToken) {
    return new Promise((resolve) => {
      const card = overlay && overlay.querySelector('.queue-card');
      if (!overlay || !card) { resolve(true); return; }
      const old = card.querySelector('.queue-ai-notice');
      if (old) old.remove();
      const spin = card.querySelector('.queue-spin');
      if (spin) spin.hidden = true;
      const notice = el('div', 'queue-ai-notice');
      notice.setAttribute('role', 'status');
      notice.setAttribute('aria-live', 'polite');
      const line = el('p', 'queue-ai-notice-text', 'No human player found in 8s — starting an AI practice match (unrated, does not affect Elo)');
      notice.appendChild(line);
      const okBtn = el('button', 'btn btn-violet', 'Practice with AI');
      okBtn.type = 'button';
      okBtn.id = 'btn-ai-practice';
      notice.appendChild(okBtn);
      card.appendChild(notice);
      let done = false;
      let timer = null;
      const finish = (go) => {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        if (aiNoticePending === finish) aiNoticePending = null;
        if (spin) spin.hidden = false;
        notice.remove();
        resolve(!!go);
      };
      aiNoticePending = finish;
      okBtn.addEventListener('click', () => finish(true));
      timer = setTimeout(() => finish(myToken === runToken), 3500);
      focusEl(okBtn);
    });
  }

  /* ── AI Master 房（ai-room 接口建房即开局，AI 按难度补答） ── */
  async function startMasterRoom() {
    stopAll();
    const myToken = runToken;
    setVisibleOnly('rounds');
    setStatus(tOr('md2.creating_ai', 'Creating AI room…'), '');
    try {
      const r = await memApi('/api/md/mem/arena/ai-room', {
        method: 'POST', auth: true,
        body: { game, tier: masterTier, name: myName(), lang: langCode() },
      });
      if (myToken !== runToken) return;
      void runRoomRounds(r.code, { aiExpected: true, sourceHint: 'master' });
    } catch (err) {
      showSetup('master');
      setStatus(errText(err, tOr('md2.could_not_create_ai', 'Could not create AI room — please retry.')), 'bad');
    }
  }

  /* ── Pass & Play：T-028 10 段逐轮交替 + 换题遮屏 + 分数遮蔽 ── */
  function hideEloPbCards() {
    const sideElo = $('side-elo');
    if (sideElo) sideElo.style.display = 'none';
    const sidePb = $('side-pb');
    if (sidePb) sidePb.style.display = 'none';
    const eloCard = sideElo && sideElo.closest('.side-card, .stat-card, .panel');
    if (eloCard) eloCard.style.display = 'none';
    const pbCard = sidePb && sidePb.closest('.side-card, .stat-card, .panel');
    if (pbCard && pbCard !== eloCard) pbCard.style.display = 'none';
  }

    /* T-049：交接遮罩走六语字典（不再只有英文硬编码），且全程不出现 QR / 分享 / 房码字样 */
    function showHandoffCover(playerIdx, r, sig, token) {
      return new Promise((resolve) => {
        if (token !== runToken || sig.cancelled) return resolve(false);
        const cover = el('div', 'mem-pass-cover');
        cover.setAttribute('role', 'dialog');
        cover.setAttribute('aria-modal', 'true');
        cover.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#151627;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;text-align:center;padding:24px';
        cover.appendChild(el('p', 'mem-pass-cover-round',
          tpl(tOr('md2.pass_round', 'Round {r} / 5 · {game}'), { r: r + 1, game: tOr(meta.titleKey, meta.title) })));
        cover.appendChild(el('h2', 'mem-pass-cover-who',
          tpl(tOr('md2.pass_turn', "Player {n}'s turn"), { n: playerIdx + 1 })));
        cover.appendChild(el('p', 'mem-pass-cover-hint',
          tOr('md2.pass_cover_hint', 'Pass the device to the other player. Cover the screen while you hand it over.')));
        const go = el('button', 'btn btn-violet',
          tpl(tOr('md2.pass_ready', "I'm Player {n} — ready"), { n: playerIdx + 1 }));
        go.type = 'button';
        cover.appendChild(go);
        document.body.appendChild(cover);
        const cleanup = () => { cover.remove(); off(); };
        const off = sig.onCancel(() => { cleanup(); resolve(false); });
        go.addEventListener('click', () => {
          if (token !== runToken) { cleanup(); resolve(false); return; }
          cleanup();
          resolve(true);
        });
        try { go.focus(); } catch (_) { /* noop */ }
      });
    }

  function maskPassScores(playerIdx) {
    const pn = (n) => tpl(tOr('md2.pass_player', 'Player {n}'), { n });
    const hidden = tOr('md2.pass_hidden_sub', 'Scores revealed after this round');
    setRoundLabel(pn(playerIdx + 1), hidden);
    setScoreCard('me', pn(1), hidden, '—', playerIdx === 0);
    setScoreCard('opp', pn(2), hidden, '—', playerIdx === 1);
  }

  async function runPassSequence(playerIdx, r, seedStr, totals, roundScores, token, sig) {
    if (token !== runToken || sig.cancelled) return 0;
    const ready = await showHandoffCover(playerIdx, r, sig, token);
    if (!ready || token !== runToken || sig.cancelled) return 0;
    setVisibleOnly('rounds');
    hideEloPbCards();
    /* 同轮 P1/P2 同参数但不同题面：各自独立种子分支，防止旁观背答案 */
    const branch = playerIdx === 0 ? '|P1' : '|P2';
    const puzzle = makeLocalPuzzles(game, seedStr + '|r' + r + branch)[r];
    maskPassScores(playerIdx);
    setStatus(tpl(tOr('md2.pass_memorize', 'Player {n} — memorize!'), { n: playerIdx + 1 }), '');
    const res = await renderRound(stage, { ...puzzle, level: r + 1 }, {
      timing: { minAnswerMs: 0 },
      anchor: () => Promise.resolve(null),
      signal: sig,
    });
    if (!res || token !== runToken || sig.cancelled) return 0;
    const j = localJudge(game, puzzle, res.answer);
    return speedGained(j.score, res.ms);
  }

  async function runPassGame(seedStr, token) {
    const sig = makeSignal();
    activeCancel = () => sig.cancel();
    setVisibleOnly('rounds');
    hideEloPbCards();
    const totals = [0, 0];
    for (let r = 0; r < 5; r++) {
      if (token !== runToken || sig.cancelled) return;
      maskPassScores(0);
      const p1 = await runPassSequence(0, r, seedStr, totals, null, token, sig);
      if (token !== runToken || sig.cancelled) return;
      maskPassScores(1);
      const p2 = await runPassSequence(1, r, seedStr, totals, null, token, sig);
      if (token !== runToken || sig.cancelled) return;
      totals[0] = Math.round((totals[0] + p1) * 10) / 10;
      totals[1] = Math.round((totals[1] + p2) * 10) / 10;
      /* 双方都提交后才揭示本轮得分与累计总分 */
      const pn = (n) => tpl(tOr('md2.pass_player', 'Player {n}'), { n });
      setScoreCard('me', pn(1), tpl(tOr('md2.pass_plus', '+{n} pts'), { n: p1 }), totals[0], false);
      setScoreCard('opp', pn(2), tpl(tOr('md2.pass_plus', '+{n} pts'), { n: p2 }), totals[1], false);
      setRoundLabel(tpl(tOr('md2.pass_round_revealed', 'Round {r} revealed'), { r: r + 1 }), tOr('md2.pass_hidden_sub', 'Scores revealed after this round'));
      setStatus(tpl(tOr('md2.pass_round_score', 'Round {r}: Player 1 +{a} · Player 2 +{b}'), { r: r + 1, a: p1, b: p2 }), 'ok');
      await sleep(900);
    }
    if (token !== runToken) return;
    activeCancel = null;
    const p1 = Math.round(totals[0]);
    const p2 = Math.round(totals[1]);
    /* T-049：胜负分支必须给真实 i18n key（旧实现 `''` 空 key + 英文硬编码，zh 下标题仍是 "Player 1 wins!"） */
    const tKey = p1 === p2 ? 'md2.result_draw' : (p1 > p2 ? 'md2.result_win_p1' : 'md2.result_win_p2');
    const tFb = p1 === p2 ? 'Draw' : (p1 > p2 ? 'Player 1 wins!' : 'Player 2 wins!');
    setStatus('', ''); /* T-049：结算前清空顶部残留的「Round N: Player 1 +X · Player 2 +Y」/「+0 pts」 */
    showResultCard({
      pillKey: 'md2.mode_pass_t', pillFallback: 'Pass & Play',
      titleKey: tKey, titleFallback: tFb,
      subText: tpl(tOr('md2.pass_result_sub', 'Player 1: {a} pts · Player 2: {b} pts'), { a: p1, b: p2 }),
      again: true,
    });
    setRoundLabel(tOr('md2.final_label', 'Final'), tOr('md2.pass_result_final', '2-player result'));
  }

  function startPassGame() {
    stopAll();
    const token = runToken;
    const seedStr = `${game}:${Date.now()}:${Math.random()}`;
    void runPassGame(seedStr, token);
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
  // P3-T086：当前模式项 aria-current="page"（视觉选中 btn-violet 同步，切换时由 showSetup 调用）
  function syncModeLinks(mode) {
    modeLinks.forEach((a) => {
      const m = a.getAttribute('data-mode');
      const on = m === mode;
      a.classList.toggle('btn-violet', on);
      a.classList.toggle('btn-ghost', !on);
      if (on) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }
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
      setStatus(tOr('md2.stopped', 'Stopped.'), '');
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

  // 顶部卡片名与初始文案（P3-T081：title 由 setPlayTitle 按模式写入，静态 H1 不再写死某一款游戏）
  const params = new URLSearchParams(window.location.search);
  currentMode = normalizeMode(params.get('mode') || 'solo');
  setPlayTitle(currentMode);
  window.addEventListener('i18n:change', () => { try { setPlayTitle(currentMode); } catch (_) { /* noop */ } });
  if (currentMode === 'daily') {
    // P3-T081：daily 落地时动态取当日队列（三款游戏名），失败则保持中性的 "Daily Mix"
    fetch('/api/md/mem/daily/today', { headers: { Accept: 'application/json' }, credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const d = j && (j.data || j);
        dailyQueue = Array.isArray(d && d.queue) ? d.queue : [];
        if (currentMode === 'daily') setPlayTitle('daily');
      })
      .catch(() => { /* 保持中性标题 */ });
  }
  masterTier = ['easy', 'normal', 'hard'].includes(params.get('tier')) ? params.get('tier') : (params.get('level') === 'hard' ? 'hard' : 'normal');
  setMasterTier(masterTier);

  syncModeLinks(currentMode);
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

  /* 首屏动作（?c= / ?mode=friend&room= / ranked / autostart）统一等词典就绪后再触发：
     旧实现在 i18n fetch 完成前就 beginMode()，首帧交接遮罩、状态栏与词库语言都落到英文兜底。 */
  const whenI18nReady = (fn) => {
    if (document.documentElement.hasAttribute('data-i18n-ready')) { fn(); return; }
    let fired = false;
    const go = () => {
      if (fired) return;
      fired = true;
      window.removeEventListener('i18n:ready', go);
      fn();
    };
    window.addEventListener('i18n:ready', go);
    setTimeout(go, 1500);
  };
  const boot = () => {
  if (joinCode) {
    void joinFriendByCode(joinCode);
  } else if (currentMode === 'friend') {
    /* T-037：URL 带 room=<code> 一律先 join/rejoin 该房（幂等），只有完全没有房码时才建房。
       旧实现要求同时带 rejoin=1 才不建房，导致「复制地址栏链接直开」误发 POST /room/create。 */
    if (roomCode) {
      void joinFriendByCode(roomCode);
    } else {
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
      .then(() => { setStatus(tpl(tOr('md2.challenge_label', 'Challenge {code}'), { code: cParam }), 'ok'); startSoloRun({ mode: 'challenge', challengeCode: cParam }); })
      .catch(() => {
        const room = normalizeRoomCode(cParam);
        if (room) { currentMode = 'friend'; void joinFriendByCode(room); }
        else setStatus(tOr('md2.code_not_found', 'Challenge or room code not found.'), 'bad');
      });
  } else {
    showSetup(currentMode);
    if (params.get('autostart') === '1') beginMode();
  }
  };
  whenI18nReady(boot);

  void LAUNCH_SLUGS.length;
  window.addEventListener('beforeunload', () => { try { stopAll(); } catch (_) { /* noop */ } });
}
