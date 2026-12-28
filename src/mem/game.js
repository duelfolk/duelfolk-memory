/* ═══════════════════════════════════════════════════════════════
   MEM-REBOOT Wave 3 · /games/<slug>/ 单游戏 200 落地页控制器
   · 4 款首发：真实可玩（与首页共用 MemRunController）
   · 2 款二期：明确二期说明 + 首发 4 款可玩矩阵，绝不 301/自动跳
   ═══════════════════════════════════════════════════════════════ */

import { mem } from './api.js';
import { GAME_META, LAUNCH_GAMES } from './game-ui.js';
import { MemRunController } from './controller.js';
import { installHandoffConsumer, mountHandoffButton } from './handoff.js';
import './style.css';

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = String(text);
  return n;
}

async function main() {
  installHandoffConsumer();
  mountHandoffButton();
  const game = document.documentElement.dataset.game || '';
  const meta = GAME_META[game];
  const stage = document.getElementById('mem-stage');
  const status = document.getElementById('mem-status');
  const startBtn = document.getElementById('btn-play');
  const stopBtn = document.getElementById('btn-stop');
  const result = document.getElementById('mem-result');
  const links = document.getElementById('game-links');

  if (document.getElementById('arena-play') && LAUNCH_GAMES.includes(game)) {
    const { initArenaPlay } = await import('../arena-md/play.js');
    initArenaPlay(game);
    return;
  }

  if (links) {
    links.replaceChildren();
    for (const slug of LAUNCH_GAMES) {
      const a = el('a', 'mem-chip', GAME_META[slug].short);
      a.href = `/games/${slug}/`;
      if (slug === game) a.classList.add('is-active');
      links.appendChild(a);
    }
  }

  if (!LAUNCH_GAMES.includes(game)) {
    if (status) status.textContent = meta ? `${meta.title} is scheduled for Phase 2.` : 'This game is scheduled for Phase 2.';
    if (startBtn) startBtn.hidden = true;
    if (stopBtn) stopBtn.hidden = true;
    if (result) result.textContent = 'Meanwhile, all four launch games are live and free to play — pick one above or on the home page.';
    return;
  }

  const controller = new MemRunController({
    stage, status,
    onResult: (v, _round, ms) => {
      if (!result) return;
      result.textContent = v.passed
        ? `Level ${v.level} cleared · +${v.score} pts · ${(ms / 1000).toFixed(1)}s`
        : `Level ${v.level} · ${v.suspect ? 'not ranked' : 'missed'} · score ${v.score}`;
    },
    onState: ({ state }) => { if (stopBtn) stopBtn.hidden = state !== 'running'; },
  });

  if (startBtn) {
    startBtn.addEventListener('click', () => {
      controller.stop();
      void controller.start({ game, mode: 'endless' });
    });
  }
  if (stopBtn) stopBtn.addEventListener('click', () => controller.stop());

  const params = new URLSearchParams(window.location.search);
  const code = (params.get('c') || '').toUpperCase();
  if (/^[A-Z0-9]{6,12}$/.test(code)) {
    try {
      const ch = await mem.challengeGet(code);
      if (status) status.textContent = `Challenge ${ch.code} · ${GAME_META[ch.game]?.title || ch.game} · ${ch.rounds} levels`;
    } catch (_) { /* 挑战码无效时仍允许自由练习 */ }
    void controller.start({ mode: 'challenge', challengeCode: code });
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { void main(); });
else void main();
