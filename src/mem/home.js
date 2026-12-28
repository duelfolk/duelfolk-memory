/* ═══════════════════════════════════════════════════════════════
   MEM-REBOOT Wave 3 · 新首页控制器（游戏矩阵 + 每日混合挑战 + PB/百分位）
   ═══════════════════════════════════════════════════════════════ */

import { mem } from './api.js';
import { GAME_META, LAUNCH_GAMES, PHASE2_GAMES } from './game-ui.js';
import { MemRunController, formatPercentile } from './controller.js';
import { installHandoffConsumer, mountHandoffButton } from './handoff.js';
import './style.css';

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = String(text);
  return n;
}

function renderGameGrid(host, enabled, controller) {
  host.replaceChildren();
  const order = [...enabled, ...PHASE2_GAMES.filter((g) => !enabled.includes(g))];
  for (const game of order) {
    const meta = GAME_META[game];
    if (!meta) continue;
    const card = el('article', 'mem-game-card');
    card.dataset.game = game;
    card.appendChild(el('span', 'mem-tag', meta.tag));
    card.appendChild(el('h3', '', meta.title));
    card.appendChild(el('p', '', meta.desc));
    const row = el('div', 'mem-card-actions');
    if (enabled.includes(game)) {
      const play = el('button', 'mem-primary', 'Play');
      play.type = 'button';
      play.dataset.play = game;
      play.addEventListener('click', () => {
        controller.stop();
        void controller.start({ game, mode: 'endless' });
      });
      row.appendChild(play);
      const share = el('button', 'mem-ghost', 'Challenge link');
      share.type = 'button';
      share.dataset.challenge = game;
      share.addEventListener('click', () => void createChallenge(game, row));
      row.appendChild(share);
    } else {
      const a = el('a', 'mem-ghost', 'Phase 2');
      a.href = `/games/${game}/`;
      row.appendChild(a);
    }
    card.appendChild(row);
    host.appendChild(card);
  }
}

async function createChallenge(game, container) {
  try {
    const ch = await mem.challenges(game, 5);
    const a = el('a', 'mem-challenge-url', ch.url);
    a.href = ch.url;
    container.appendChild(a);
  } catch (_) {
    container.appendChild(el('span', 'mem-muted', 'Challenge unavailable right now'));
  }
}

function renderDailyCard(today, rank, controller) {
  const queue = document.getElementById('daily-queue');
  const status = document.getElementById('daily-status');
  const list = document.getElementById('daily-rank');
  if (queue) {
    queue.replaceChildren();
    for (const g of today.queue || []) {
      queue.appendChild(el('span', 'mem-chip', GAME_META[g]?.title || g));
    }
  }
  if (status) {
    status.textContent = today.myStatus
      ? `Today's best: ${today.myStatus.score} / ${today.levels} · ${(today.myStatus.ms / 1000).toFixed(1)}s (first finish counts)`
      : `${today.gamesPerDay} games × ${today.roundsPerGame} rounds = ${today.levels} stages · first finish counts · free practice never enters this board`;
  }
  if (list) {
    list.replaceChildren();
    const entries = (rank && rank.entries) || [];
    if (!entries.length) {
      list.appendChild(el('p', 'mem-muted', 'No finishes yet today — be the first.'));
    } else {
      for (const e of entries.slice(0, 8)) {
        const li = el('li', 'mem-rank-row');
        li.appendChild(el('span', 'mem-rank-pos', `#${e.rank || ''}`));
        li.appendChild(el('span', '', `${e.name || 'Player'}${e.isMe ? ' (you)' : ''}`));
        li.appendChild(el('span', 'mem-rank-score', `${e.score} · ${(Number(e.ms || 0) / 1000).toFixed(1)}s`));
        list.appendChild(li);
      }
    }
    if (rank && rank.me) {
      // 样本不足（mode: 'none'）时 benchmark.rank 为 null，不能拼出 "#null"
      const ranked = rank.me.rank !== null && rank.me.rank !== undefined;
      const text = ranked
        ? `You: #${rank.me.rank} of ${rank.totalPlayers ?? 0} · ${rank.me.score} pts`
        : `You: ${rank.me.score} pts`;
      list.appendChild(el('p', 'mem-muted', text));
    }
  }
  const btn = document.getElementById('btn-daily');
  if (btn) {
    btn.addEventListener('click', () => {
      controller.stop();
      void controller.start({ mode: 'daily' });
    });
  }
}

async function renderPbCard(benchmarkGame) {
  const summary = document.getElementById('pb-summary');
  const list = document.getElementById('pb-list');
  const benchLine = document.getElementById('benchmark-line');
  try {
    const [pb, bm] = await Promise.all([
      mem.pb(),
      mem.benchmark(benchmarkGame || 'number-recall', 'endless', 'all'),
    ]);
    if (summary) summary.textContent = `${pb.summary.totalPbCount} personal bests across ${pb.summary.totalGamesPlayed} games`;
    if (list) {
      list.replaceChildren();
      const byGame = new Map((pb.items || []).map((i) => [i.game, i]));
      for (const game of LAUNCH_GAMES) {
        const row = el('li', 'mem-pb-row');
        row.appendChild(el('span', '', GAME_META[game].title));
        const it = byGame.get(game);
        row.appendChild(el('span', 'mem-rank-score', it ? `${it.bestCleared} levels · ${(it.bestMs / 1000).toFixed(1)}s` : '—'));
        list.appendChild(row);
      }
    }
    if (benchLine) {
      const text = formatPercentile(bm.benchmark);
      benchLine.textContent = text || `Percentile unlocks after 30 players on ${GAME_META[benchmarkGame || 'number-recall']?.title || benchmarkGame}.`;
    }
  } catch (_) {
    if (summary) summary.textContent = 'Personal bests appear after your first run.';
    if (benchLine) benchLine.textContent = 'Benchmarks load once the server is reachable.';
  }
}

async function main() {
  installHandoffConsumer();
  mountHandoffButton();

  const controller = new MemRunController({
    stage: document.getElementById('mem-stage'),
    status: document.getElementById('mem-status'),
    onResult: (verdict, round, ms) => {
      const box = document.getElementById('mem-result');
      if (!box) return;
      box.textContent = verdict.passed
        ? `Level ${verdict.level} cleared · +${verdict.score} pts · ${(ms / 1000).toFixed(1)}s`
        : `Level ${verdict.level} · ${verdict.suspect ? 'not ranked' : 'missed'} · score ${verdict.score}`;
      if (verdict.finished && verdict.daily) {
        box.textContent += ` · Daily Mix: #${verdict.daily.myRank || '?'} of ${verdict.daily.totalPlayers}`;
      }
      const pct = formatPercentile(verdict.benchmark);
      if (pct) box.textContent += ` · ${pct}`;
      box.dataset.game = round.game;
    },
    onState: ({ state }) => {
      const stop = document.getElementById('btn-stop');
      if (stop) stop.hidden = state !== 'running';
    },
  });

  const stopBtn = document.getElementById('btn-stop');
  if (stopBtn) stopBtn.addEventListener('click', () => controller.stop());

  let catalog = null;
  try { catalog = await mem.catalog(); } catch (_) { /* fallback to launch set */ }
  const enabled = (catalog && catalog.brands && catalog.brands.memoryduel && catalog.brands.memoryduel.enabledGames) || LAUNCH_GAMES;
  renderGameGrid(document.getElementById('game-grid'), enabled, controller);

  try {
    const [today, rank] = await Promise.all([mem.dailyToday(), mem.dailyRank()]);
    renderDailyCard(today, rank, controller);
  } catch (_) {
    const status = document.getElementById('daily-status');
    if (status) status.textContent = 'Daily board is temporarily unavailable.';
  }
  void renderPbCard(enabled[0]);

  const params = new URLSearchParams(window.location.search);
  const code = (params.get('c') || '').toUpperCase();
  if (/^[A-Z0-9]{6,12}$/.test(code)) {
    void controller.start({ mode: 'challenge', challengeCode: code });
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { void main(); });
else void main();
