/* MemoryDuel · BoardDuel Arcade 首页控制器
 * 海报墙静态直出（SEO/无 JS 可点），本模块只负责壳层交互、每日进度、天梯预览与 PB 摘要。
 */

import { mem, memApi, readSession } from './api.js';
import { installHandoffConsumer, mountHandoffButton } from './handoff.js';
import { initShell, renderRankRows, LAUNCH_SLUGS, SITE_GAMES, tOr } from '../arena-md/shell.js';

async function loadDailyPanel() {
  const msg = document.getElementById('daily-msg');
  const bar = document.getElementById('daily-bar');
  const summary = document.getElementById('home-pb-line');
  try {
    const today = await mem.dailyToday();
    const queue = Array.isArray(today && today.queue) ? today.queue : [];
    document.querySelectorAll('.dtile[data-game]').forEach((tile) => {
      const slug = tile.getAttribute('data-game');
      if (queue.includes(slug)) tile.classList.add('is-today');
      if (today && today.myStatus && queue.includes(slug)) tile.classList.add('done');
    });
    if (bar) bar.style.width = today && today.myStatus ? '100%' : '12%';
    if (msg) {
      if (today && today.myStatus) {
        msg.textContent = `${tOr('md2.daily_done', "Daily Mix completed today — free practice is open anytime.")} (${today.myStatus.score} pts · ${(Number(today.myStatus.ms || 0) / 1000).toFixed(1)}s)`;
      } else {
        const levels = (today && today.levels) || 9;
        msg.textContent = `${tOr('md2.daily_ready', "Today’s mix is ready — 9 stages await.")} (${levels} stages)`;
      }
    }
  } catch (_) {
    if (msg) msg.textContent = tOr('md2.daily_note', '3 games × 3 stages = 9 rounds. First finish counts on today’s board.');
  }

  try {
    if (!readSession()) return;
    const pb = await mem.pb();
    if (summary && pb && pb.summary) {
      const items = Array.isArray(pb.items) ? pb.items : [];
      const bestSeq = items.find((i) => i.game === 'sequence-memory' && i.bestCleared);
      summary.textContent = bestSeq
        ? `${pb.summary.totalPbCount} PBs · Sequence best level ${bestSeq.bestCleared}`
        : `${pb.summary.totalPbCount} PBs across ${pb.summary.totalGamesPlayed} runs`;
    }
  } catch (_) { /* 匿名或后端未就绪时保留默认文案 */ }
}

async function loadHomeLeaderboard() {
  const host = document.getElementById('home-lb-rows');
  if (!host) return;
  const emptyText = tOr('md2.lb_note', 'Rated 1v1 duels · starting Elo 1200');
  try {
    const d = await memApi('/api/md/mem/arena/leaderboard?game=all&limit=5');
    const sess = readSession();
    renderRankRows(host, d && d.entries, { mePid: sess && sess.pid, emptyText });
  } catch (_) {
    renderRankRows(host, [], { emptyText });
  }
}

function initHome() {
  initShell({ active: 'home', playHref: '/games/sequence-memory/lobby/' });
  installHandoffConsumer();
  mountHandoffButton();
  void LAUNCH_SLUGS.length;
  void SITE_GAMES;
  void loadDailyPanel();
  void loadHomeLeaderboard();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initHome);
else initHome();
