/* MemoryDuel · /rank/ 排行榜页 */

import { memApi, readSession } from '../mem/api.js';
import { initShell, tierForRating, tOr, LAUNCH_SLUGS } from './shell.js';

let activeGame = 'all';

function node(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = String(text);
  return n;
}

function renderFullRows(host, entries) {
  host.replaceChildren();
  const head = node('div', 'rank-row-full head');
  head.append(
    node('span', '', tOr('md2.col_rank', 'Rank')),
    node('span', '', tOr('md2.col_player', 'Player')),
    node('span', 'hide-sm', tOr('md2.col_tier', 'Tier')),
    node('span', 'hide-sm', tOr('md2.col_wins', 'W–L')),
    node('span', '', tOr('md2.col_rating', 'Elo')),
  );
  host.appendChild(head);

  const me = readSession();
  const rows = Array.isArray(entries) ? entries : [];
  if (!rows.length) {
    host.appendChild(node('p', 'rank-empty', tOr('md2.rank_me_login', 'Play a ranked duel to create your guest session and appear on the board.')));
    return;
  }
  for (const [i, e] of rows.entries()) {
    const row = node('div', 'rank-row-full' + (me && e.pid === me.pid ? ' me' : ''));
    row.appendChild(node('span', 'rank', `#${Number(e.rank) || i + 1}`));
    const nm = node('span', 'nm', e.name || 'Player');
    nm.style.fontWeight = '600';
    row.appendChild(nm);
    const tier = tierForRating(e.rating);
    const badge = node('span', 'rank-badge hide-sm', e.tierName || tier.name);
    const dot = document.createElement('i');
    dot.style.background = e.tierColor || tier.color;
    badge.prepend(dot);
    row.appendChild(badge);
    row.appendChild(node('span', 'hide-sm', `${Number(e.wins) || 0}–${Number(e.losses) || 0}`));
    const rating = node('b', '', Math.round(Number(e.rating) || 1200));
    rating.style.fontVariantNumeric = 'tabular-nums';
    row.appendChild(rating);
    host.appendChild(row);
  }
}

function renderMeCard(me) {
  const host = document.getElementById('rank-me-body');
  if (!host) return;
  host.replaceChildren();
  if (!me || typeof me.rating !== 'number') {
    host.appendChild(node('p', 'pnote', tOr('md2.rank_me_login', 'Play a ranked duel to appear on the board.')));
    return;
  }
  const tier = tierForRating(me.rating);
  const badge = node('div', 'rank-badge', `${me.tierName || tier.name} · ${Math.round(me.rating)} Elo`);
  const dot = document.createElement('i');
  dot.style.background = me.tierColor || tier.color;
  badge.prepend(dot);
  const stats = node('p', 'pnote', `#${me.rank || '—'} · ${me.wins || 0}W – ${me.losses || 0}L – ${me.draws || 0}D (${me.games || 0} games)`);
  stats.style.marginTop = '10px';
  stats.style.marginBottom = '0';
  host.append(badge, stats);
}

async function loadBoard() {
  const host = document.getElementById('rank-board-rows');
  try {
    const d = await memApi(`/api/md/mem/arena/leaderboard?game=${encodeURIComponent(activeGame)}&limit=50`);
    renderFullRows(host, d && d.entries);
    renderMeCard(d && d.me);
  } catch (_) {
    renderFullRows(host, []);
  }
}

function initRank() {
  initShell({ active: 'rank', playHref: '/games/sequence-memory/lobby/' });
  document.querySelectorAll('.rank-tab[data-game]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.rank-tab[data-game]').forEach((b) => b.classList.toggle('active', b === btn));
      activeGame = btn.getAttribute('data-game') || 'all';
      void loadBoard();
    });
  });
  void LAUNCH_SLUGS.length;
  void loadBoard();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initRank);
else initRank();
