/* MemoryDuel · 游戏大厅 (/games/<slug>/lobby/) 行为层 */

import { memApi, readSession } from '../mem/api.js';
import { installHandoffConsumer, mountHandoffButton } from '../mem/handoff.js';
import {
  initShell, renderRankRows, normalizeRoomCode, SITE_GAMES, LAUNCH_SLUGS, tOr,
} from './shell.js';

function currentSlug() {
  const el = document.getElementById('lobby-root');
  const fromAttr = el && el.getAttribute('data-game');
  if (fromAttr) return fromAttr;
  const m = location.pathname.match(/^\/(?:zh|ja|de|es|fr)\/games\/([a-z0-9-]+)\/lobby/);
  return m ? m[1] : 'sequence-memory';
}

function modeUrl(slug, modeId) {
  const g = SITE_GAMES[slug];
  if (modeId === 'daily') return '/games/sequence-memory/?mode=daily';
  if (!g || !g.launch) {
    // 二期大厅的 6 张卡都直达可玩的首发游戏对应模式
    const targets = ['sequence-memory', 'number-recall', 'chimp-test', 'emoji-ghost'];
    const target = modeId === 'daily' ? 'sequence-memory' : targets[Math.max(0, ['solo', 'friend', 'ranked', 'pass', 'master'].indexOf(modeId))] || 'sequence-memory';
    return `/games/${target}/?mode=${modeId === 'daily' ? 'solo' : modeId}`;
  }
  return `/games/${slug}/?mode=${modeId}`;
}

function wireRoomPanel(slug) {
  const input = document.getElementById('roomInput');
  const createBtn = document.getElementById('createRoom');
  const joinBtn = document.getElementById('joinRoom');
  const err = document.getElementById('roomErr');
  const targetSlug = SITE_GAMES[slug] && SITE_GAMES[slug].launch ? slug : 'sequence-memory';
  const playUrl = (q) => `/games/${targetSlug}/?mode=friend&${q}`;

  if (createBtn) {
    createBtn.addEventListener('click', () => {
      window.location.assign(playUrl('create=1'));
    });
  }
  const doJoin = () => {
    const code = normalizeRoomCode(input ? input.value : '');
    if (!code) {
      if (err) err.textContent = tOr('md2.room_placeholder', '6-character code');
      if (input) input.focus();
      return;
    }
    if (err) err.textContent = '';
    window.location.assign(playUrl(`join=${encodeURIComponent(code)}`));
  };
  if (joinBtn) joinBtn.addEventListener('click', doJoin);
  if (input) {
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doJoin(); } });
    input.addEventListener('input', () => { input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); });
  }
}

async function loadLobbyBoard(slug) {
  const host = document.getElementById('rankRows');
  if (!host) return;
  const emptyText = tOr('md2.lb_note', 'Rated 1v1 duels · starting Elo 1200');
  try {
    const q = SITE_GAMES[slug] && SITE_GAMES[slug].launch ? slug : 'all';
    const d = await memApi(`/api/md/mem/arena/leaderboard?game=${encodeURIComponent(q)}&limit=10`);
    const sess = readSession();
    renderRankRows(host, d && d.entries, { mePid: sess && sess.pid, emptyText });
  } catch (_) {
    renderRankRows(host, [], { emptyText });
  }
}

export function initLobby() {
  const slug = currentSlug();
  initShell({ active: `game:${slug}`, playHref: `/games/${slug}/lobby/` });
  installHandoffConsumer();
  mountHandoffButton();

  document.querySelectorAll('a.mode[data-mode]').forEach((a) => {
    const m = a.getAttribute('data-mode');
    a.setAttribute('href', modeUrl(slug, m));
  });

  wireRoomPanel(slug);
  void loadLobbyBoard(slug);
  void LAUNCH_SLUGS.length;

  const params = new URLSearchParams(window.location.search);
  const invite = normalizeRoomCode(params.get('c') || params.get('code') || '');
  if (invite) {
    const targetSlug = SITE_GAMES[slug] && SITE_GAMES[slug].launch ? slug : 'sequence-memory';
    window.location.replace(`/games/${targetSlug}/?mode=friend&join=${encodeURIComponent(invite)}`);
    return;
  }
  const pre = normalizeRoomCode(params.get('join') || '');
  const input = document.getElementById('roomInput');
  if (pre && input) input.value = pre;
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initLobby);
else initLobby();
