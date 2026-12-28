/* MemoryDuel · /stats/ 个人数据页 */

import { mem, memApi } from '../mem/api.js';
import { initShell, LAUNCH_SLUGS, SITE_GAMES, tOr } from './shell.js';
import { formatPercentile } from '../mem/controller.js';

function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = String(val);
}

async function loadStats() {
  try {
    const me = await memApi('/api/md/mem/arena/me?game=all', { auth: true });
    setText('stat-elo', Math.round(me.rating || 1200));
    setText('stat-games', me.games || 0);
    setText('stat-wins', me.wins || 0);
    setText('stat-winrate', me.games ? `${Math.round((100 * (me.wins || 0)) / me.games)}%` : '—');
  } catch (_) {
    setText('stat-elo', '1200');
    setText('stat-games', '0');
    setText('stat-wins', '0');
    setText('stat-winrate', '—');
  }

  const wrap = document.getElementById('stats-game-cards');
  if (!wrap) return;
  let pbItems = [];
  try {
    const pb = await mem.pb();
    pbItems = (pb && pb.items) || [];
  } catch (_) { /* 后端未就绪 */ }

  for (const slug of LAUNCH_SLUGS) {
    const g = SITE_GAMES[slug];
    const item = pbItems.find((x) => x.game === slug);
    let bench = '';
    try {
      const bm = await mem.benchmark(slug, 'endless', 'all');
      bench = formatPercentile(bm && bm.benchmark);
    } catch (_) { /* ignore */ }

    const card = document.createElement('div');
    card.className = 'panel stats-game-card';
    const img = document.createElement('img');
    img.src = g.cover;
    img.alt = '';
    img.width = 58;
    img.height = 58;
    const body = document.createElement('div');
    const h3 = document.createElement('h3');
    h3.textContent = g.title;
    const p = document.createElement('p');
    p.textContent = item
      ? `${item.bestCleared} levels best · ${(Number(item.bestMs || 0) / 1000).toFixed(1)}s${bench ? ' · ' + bench : ''}`
      : `${tOr('md2.stats_pb_n', 'Personal bests appear after your first run.')}${bench ? ' · ' + bench : ''}`;
    const link = document.createElement('a');
    link.href = `/games/${slug}/lobby/`;
    link.className = 'btn btn-ghost';
    link.style.marginTop = '12px';
    link.style.padding = '8px 14px';
    link.style.fontSize = '.82rem';
    link.textContent = tOr('md2.stats_play', 'Play a game');
    body.append(h3, p, link);
    card.append(img, body);
    wrap.appendChild(card);
  }
}

function initStats() {
  initShell({ active: 'stats', playHref: '/games/sequence-memory/lobby/' });
  void loadStats();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initStats);
else initStats();
