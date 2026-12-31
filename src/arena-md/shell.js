/* MemoryDuel · BoardDuel 同构 Arcade 壳层
 * 静态模板（SSR/生成期直出，SEO 友好） + 客户端行为增强（抽屉 / rail / 主题 / 语言胶囊）。
 * 不触碰 public/shared/，不引用外部图标字体。
 */
import { setSfx } from '../shared/sfx.ts';

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;

export function normalizeRoomCode(raw) {
  const v = String(raw || '').toUpperCase().replace(/\s+/g, '');
  return ROOM_CODE_RE.test(v) ? v : '';
}

export const UTM_TAIL = 'utm_source=memoryduel.com&utm_medium=cross_site&utm_campaign=arena_discovery';
export function crossUrl(origin, lang) {
  const l = lang && lang !== 'en' ? `&lang=${encodeURIComponent(lang)}` : '';
  return `${origin}/?${UTM_TAIL}${l}`;
}

export const SITE_GAMES = Object.freeze({
  'sequence-memory': {
    slug: 'sequence-memory', launch: true,
    title: 'Sequence Memory', short: 'Sequence',
    titleKey: 'md2.game_sequence_name',
    cover: '/games/sequence-memory/cover.svg',
    poster390: '/assets/posters/sequence-memory-390w.webp',
    poster640: '/assets/posters/sequence-memory-640w.webp',
    h1aKey: 'md2.sm_h1a', h1a: 'Watch the flash.',
    h1bKey: 'md2.sm_h1b', h1b: 'Tap the pattern.',
    subKey: 'md2.sm_sub',
    sub: 'Watch tiles light up on a 3×3 grid, then replay the exact sequence. Five rounds, rising length, one shared puzzle per duel.',
    chipKeys: ['md2.chip_3x3', 'md2.chip_1v1_ai', 'md2.chip_free'],
    chips: ['3×3 ordered grid', 'Solo · Friend · Ranked · AI', 'No login to play'],
    stepKeys: [['md2.sm_s1t', 'md2.sm_s1b'], ['md2.sm_s2t', 'md2.sm_s2b'], ['md2.sm_s3t', 'md2.sm_s3b'], ['md2.step4t']],
    steps: [
      ['Watch the grid', 'Tiles light up one after another. Memorize the exact order they flash.'],
      ['Replay in order', 'Tap the tiles in the same sequence. Ties broken by how fast you answer.'],
      ['Five rounds per duel', 'Both players get the same five seeded boards — no lucky draws.'],
    ],
  },
  'number-recall': {
    slug: 'number-recall', launch: true,
    title: 'Number Recall', short: 'Digits',
    titleKey: 'md2.game_number_name',
    cover: '/games/number-recall/cover.svg',
    poster390: '/assets/posters/number-recall-390w.webp',
    poster640: '/assets/posters/number-recall-640w.webp',
    h1aKey: 'md2.nr_h1a', h1a: 'Digits appear once.',
    h1bKey: 'md2.nr_h1b', h1b: 'Type them back.',
    subKey: 'md2.nr_sub',
    sub: 'A string of digits flashes and disappears. Type it back exactly — chunk it into pairs and beat your rival on speed.',
    chipKeys: ['md2.chip_digit_span', 'md2.chip_1v1_ai', 'md2.chip_free'],
    chips: ['Digit span training', 'Solo · Friend · Ranked · AI', 'No login to play'],
    stepKeys: [['md2.nr_s1t', 'md2.nr_s1b'], ['md2.nr_s2t', 'md2.nr_s2b'], ['md2.nr_s3t', 'md2.nr_s3b'], ['md2.step4t']],
    steps: [
      ['Read the string', 'A row of digits appears for a few seconds. Chunk them into pairs or triples.'],
      ['Type it exactly', 'Enter the digits in the exact order. Each correct position earns points.'],
      ['Beat the clock', 'Higher accuracy scores more; answering quickly adds a speed bonus.'],
    ],
  },
  'chimp-test': {
    slug: 'chimp-test', launch: true,
    title: 'Chimp Test', short: 'Chimp Test',
    titleKey: 'md2.game_chimp_name',
    cover: '/games/chimp-test/cover.svg',
    poster390: '/assets/posters/chimp-test-390w.webp',
    poster640: '/assets/posters/chimp-test-640w.webp',
    h1aKey: 'md2.ct_h1a', h1a: 'Numbers vanish.',
    h1bKey: 'md2.ct_h1b', h1b: 'Find their spots.',
    subKey: 'md2.ct_sub',
    sub: 'Numbers flash on a 5×5 grid and hide. Tap 1, 2, 3… in order — in solo and in duels alike.',
    chipKeys: ['md2.chip_5x5', 'md2.chip_1v1_ai', 'md2.chip_free'],
    chips: ['5×5 working memory', 'Solo · Friend · Ranked · AI', 'No login to play'],
    stepKeys: [['md2.ct_s1t', 'md2.ct_s1b'], ['md2.ct_s2t', 'md2.ct_s2b'], ['md2.ct_s3t', 'md2.ct_s3b'], ['md2.step4t']],
    steps: [
      ['Study the numbers', 'Numbers from 1 upward appear scattered across a 5×5 grid.'],
      ['Recall their positions', 'Tap 1→N in ascending order — solo and duels use the same rule.'],
      ['Longest correct prefix', 'Every mode scores your longest correct 1→N prefix; a wrong tap ends that board.'],
    ],
  },
  'emoji-ghost': {
    slug: 'emoji-ghost', launch: true,
    title: 'Emoji Recall', short: 'Emoji Recall',
    titleKey: 'md2.game_emoji_name',
    cover: '/games/emoji-ghost/cover.svg',
    poster390: '/assets/posters/emoji-ghost-390w.webp',
    poster640: '/assets/posters/emoji-ghost-640w.webp',
    h1aKey: 'md2.eg_h1a', h1a: 'A set flashes.',
    h1bKey: 'md2.eg_h1b', h1b: 'Which one was NOT shown?',
    subKey: 'md2.eg_sub',
    sub: 'Study a grid of emojis, then pick the one emoji that did NOT appear. Three options come from the set — exactly one is the missing item.',
    chipKeys: ['md2.chip_four_choice', 'md2.chip_1v1_ai', 'md2.chip_free'],
    chips: ['4-way recognition', 'Solo · Friend · Ranked · AI', 'No login to play'],
    stepKeys: [['md2.eg_s1t', 'md2.eg_s1b'], ['md2.eg_s2t', 'md2.eg_s2b'], ['md2.eg_s3t', 'md2.eg_s3b'], ['md2.step4t']],
    steps: [
      ['Memorize the set', 'A group of emojis appears together. Scan every icon before it disappears.'],
      ['Find the missing one', 'Four options: three were in the set, one was never shown. Tap the one that was NOT shown.'],
      ['Speed wins ties', 'Exact recognition plus fast recall gives you the edge over five rounds.'],
    ],
  },
  'color-recall': {
    slug: 'color-recall', launch: true,
    title: 'Color Recall', short: 'Color',
    titleKey: 'md2.game_color_name',
    cover: '/games/color-recall/cover.svg',
    poster390: '/assets/posters/sequence-memory-390w.webp',
    poster640: '/assets/posters/sequence-memory-640w.webp',
    h1aKey: 'md2.cr_h1a', h1a: 'Colors flash.',
    h1bKey: 'md2.cr_h1b', h1b: 'Replay color + cell.',
    subKey: 'md2.cr_sub',
    sub: 'Colored squares light up one by one on a 3×3 grid. After the lights go out, pick each color and tap its cell in the exact order.',
    chipKeys: ['md2.cr_chip', 'md2.chip_1v1_ai', 'md2.chip_free'],
    chips: ['Color–position binding', 'Solo · Friend · Ranked · AI', 'No login to play'],
    stepKeys: [['md2.cr_s1t', 'md2.cr_s1b'], ['md2.cr_s2t', 'md2.cr_s2b'], ['md2.cr_s3t', 'md2.cr_s3b'], ['md2.step4t']],
    steps: [
      ['Watch the flash', 'Each lit square shows one color from the palette at one grid position.'],
      ['Pick color, then cell', 'Choose the swatch, then tap the cell where it appeared. Repeat in order.'],
      ['One miss stops the run', 'Score is the number of correct color–cell pairs in order; speed breaks ties.'],
    ],
  },
  'word-recall': {
    slug: 'word-recall', launch: true,
    title: 'Word Recall', short: 'Words',
    titleKey: 'md2.game_word_name',
    cover: '/games/word-recall/cover.svg',
    poster390: '/assets/posters/number-recall-390w.webp',
    poster640: '/assets/posters/number-recall-640w.webp',
    h1aKey: 'md2.wr_h1a', h1a: 'Words appear once.',
    h1bKey: 'md2.wr_h1b', h1b: 'Tap them back in order.',
    subKey: 'md2.wr_sub',
    sub: 'A list of words flashes on screen. Recall them in order from a shuffled pool with decoys — chunk meaning, not just first letters.',
    chipKeys: ['md2.wr_chip', 'md2.chip_1v1_ai', 'md2.chip_free'],
    chips: ['Verbal working memory', 'Solo · Friend · Ranked · AI', 'No login to play'],
    stepKeys: [['md2.wr_s1t', 'md2.wr_s1b'], ['md2.wr_s2t', 'md2.wr_s2b'], ['md2.wr_s3t', 'md2.wr_s3b'], ['md2.step4t']],
    steps: [
      ['Read the list', 'Six words start the run and the list grows by two each level.'],
      ['Tap in order', 'Pick the words from a mixed pool that also contains plausible decoys.'],
      ['Score the prefix', 'One wrong word stops the run; your score is the correct prefix length.'],
    ],
  },
  'card-match': {
    slug: 'card-match', launch: true,
    title: 'Card Match', short: 'Cards',
    titleKey: 'md2.game_card_name',
    cover: '/games/card-match/cover.svg',
    poster390: '/assets/posters/emoji-ghost-390w.webp',
    poster640: '/assets/posters/emoji-ghost-640w.webp',
    h1aKey: 'md2.cm_h1a', h1a: 'Flip two cards.',
    h1bKey: 'md2.cm_h1b', h1b: 'Find every pair.',
    subKey: 'md2.cm_sub',
    sub: 'Face-down emoji cards hide matching pairs. Flip, remember, and clear the board — extra mismatches cost points, not seconds.',
    chipKeys: ['md2.cm_chip', 'md2.chip_1v1_ai', 'md2.chip_free'],
    chips: ['Pair matching · 4×4 → 6×6', 'Solo · Friend · Ranked · AI', 'No login to play'],
    stepKeys: [['md2.cm_s1t', 'md2.cm_s1b'], ['md2.cm_s2t', 'md2.cm_s2b'], ['md2.cm_s3t', 'md2.cm_s3b'], ['md2.step4t']],
    steps: [
      ['Scan the deck', 'Cards start face down; each symbol appears exactly twice.'],
      ['Flip and match', 'Matched pairs stay open. Mismatches flip back so you can remember them.'],
      ['Reward memory, not speed', 'Base score minus a penalty for every mismatched flip — clear all pairs to score.'],
    ],
  },
});

export const LAUNCH_SLUGS = Object.freeze([
  'sequence-memory', 'number-recall', 'chimp-test', 'emoji-ghost',
  'color-recall', 'word-recall', 'card-match',
]);

export const MD_TIERS = Object.freeze([
  { id: 'bronze', name: 'Bronze', min: 0, max: 1200, color: '#B45309' },
  { id: 'silver', name: 'Silver', min: 1200, max: 1400, color: '#94A3B8' },
  { id: 'gold', name: 'Gold', min: 1400, max: 1600, color: '#F59E0B' },
  { id: 'platinum', name: 'Platinum', min: 1600, max: 1800, color: '#06B6D4' },
  { id: 'diamond', name: 'Diamond', min: 1800, max: 2000, color: '#8B5CF6' },
  { id: 'master', name: 'Master', min: 2000, max: null, color: '#E11D48' },
]);
export const TIER_BAR_HEIGHTS = Object.freeze([16, 22, 28, 34, 40, 48]);

export function tierForRating(rating) {
  const r = Number(rating) || 0;
  let cur = MD_TIERS[0];
  for (const t of MD_TIERS) if (r >= t.min) cur = t;
  return cur;
}

export const MODE_ICONS = Object.freeze({
  engine: '<svg class="mi-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="7" width="16" height="12" rx="3"/><path d="M12 3v4M8 12h.01M16 12h.01M9 16h6"/></svg>',
  friend: '<svg class="mi-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="8.5" cy="8" r="3.2"/><path d="M2.8 19.5a5.7 5.7 0 0 1 11.4 0"/><circle cx="16.5" cy="9" r="2.5"/><path d="M15.5 15.2a4.8 4.8 0 0 1 5.7 4.3"/></svg>',
  ranked: '<svg class="mi-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12z"/></svg>',
  pass: '<svg class="mi-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z"/><path d="M9 12h6m-2-2 2 2-2 2"/></svg>',
  master: '<svg class="mi-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m3 8 4.5 4L12 5l4.5 7L21 8l-2 11H5z"/><path d="M8 16h8"/></svg>',
  daily: '<svg class="mi-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5.5" width="16" height="15" rx="2.5"/><path d="M8 3.5v4M16 3.5v4M4 10.5h16"/><path d="M12 13v4m-2-2h4"/></svg>',
});

export const NAV_ICONS = Object.freeze({
  home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/></svg>',
  trophy: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 21h8m-4-4v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 5M17 6h3a3 3 0 0 1-3 5"/></svg>',
  bolt: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 5.5 13H12l-1 9 8.5-12H13z"/></svg>',
  chart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V10m5 10V4m5 16v-7m5 7V8"/></svg>',
  calc: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9h16M9 9v11"/></svg>',
  book: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19a2 2 0 0 1 2-2h13"/></svg>',
  info: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5m0-8h.01"/></svg>',
  grid: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/></svg>',
});

export const MOON_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 13A8 8 0 1 1 11 4a6.5 6.5 0 0 0 9 9z"/></svg>';
export const SUN_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
/* P2-T066（制作人裁定）：音效可见开关。开关持久化沿用共享命名空间 localStorage['md-sfx']
   （'0' = 关，缺省/其它 = 开），与 src/shared/sfx.ts 的 sfxOn()/setSfx() 同一真相源。 */
export const SFX_LS_KEY = 'md-sfx';
export const SFX_ON_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>';
export const SFX_OFF_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M17 9l4 6m0-6-4 6"/></svg>';
function sfxPrefOn() {
  try {
    if (typeof localStorage !== 'undefined') return localStorage.getItem(SFX_LS_KEY) !== '0';
  } catch (_) { /* 隐私模式：按默认开渲染 */ }
  return true;
}

const BURGER_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';

export function tOr(key, fallback) {
  try {
    if (typeof window !== 'undefined' && window.i18n && typeof window.i18n.t === 'function') {
      const v = window.i18n.t(key);
      if (typeof v === 'string' && v && v !== key) return v;
    }
  } catch (_) { /* fallback */ }
  return fallback;
}

export function shellTopHtml({ active = 'home', playHref = '/#games' } = {}) {
  const navItem = (key, href, iconHtml, labelKey, label, stageAttr = '') =>
    `<a class="nav-item${active === key ? ' active' : ''}" href="${href}"${stageAttr ? ` ${stageAttr}` : ''}>${iconHtml}<span data-i18n="${labelKey}">${label}</span></a>`;

  const gameLinks = LAUNCH_SLUGS.map((slug) => {
    const g = SITE_GAMES[slug];
    const isAct = active === `game:${slug}`;
    return `<a class="nav-item${isAct ? ' active' : ''}" href="/games/${slug}/lobby/" data-stage="live"><img class="mini" src="${g.cover}" alt="" width="22" height="22" aria-hidden="true"><span data-i18n="${g.titleKey}">${g.title}</span></a>`;
  }).join('\n    ');

  const themeDark = typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark';
  /* P2-T066：页头可见音效开关（读 localStorage['md-sfx']，默认开） */
  const sfxEnabled = sfxPrefOn();

  return `<div class="topbar">
  <button class="burger" id="burger" type="button" aria-label="Open navigation" aria-expanded="false">${BURGER_SVG}</button>
  <a class="logo" href="/" aria-label="MemoryDuel"><svg class="mk md-wordmark" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" data-mark="/shared/icons.svg#duel-brain" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="/shared/icons.svg#duel-brain"/></svg><span class="brand-word">MemoryDuel</span></a>
  <a class="btn-login" href="${playHref}"><span data-i18n="md2.play_now">Play now</span></a>
  <div id="lang-switcher" class="topbar-lsw"></div>
</div>
<div class="overlay" id="overlay"></div>

<aside class="sidebar" id="sidebar" aria-label="Site navigation">
  <div class="sb-top">
    <a class="logo" href="/" aria-label="MemoryDuel"><svg class="mk md-wordmark" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" data-mark="/shared/icons.svg#duel-brain" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="/shared/icons.svg#duel-brain"/></svg><span class="brand-word">MemoryDuel</span></a>
    <button class="sb-collapse" id="collapse" type="button" title="Collapse navigation" aria-label="Collapse navigation">&laquo;</button>
  </div>
  <div class="sb-login">
    <a class="btn-login" href="${playHref}"><span data-i18n="md2.play_now">Play now</span></a>
    <button class="sb-theme" type="button" title="Toggle theme" aria-label="Toggle theme" aria-pressed="${themeDark ? 'true' : 'false'}">${themeDark ? SUN_SVG : MOON_SVG}</button>
    <button class="sb-sfx" type="button" title="${sfxEnabled ? 'Sound on' : 'Sound off'}" aria-label="${sfxEnabled ? 'Sound on' : 'Sound off'}" aria-pressed="${sfxEnabled ? 'true' : 'false'}" data-i18n-title="md2.${sfxEnabled ? 'sfx_on' : 'sfx_off'}">${sfxEnabled ? SFX_ON_SVG : SFX_OFF_SVG}</button>
    <div data-lang-switcher></div>
  </div>
  <div class="sb-me" id="sb-me"><span data-i18n="md2.sb_ready">Ready to duel</span></div>
  <nav class="sb-nav" aria-label="Primary">
    ${navItem('home', '/', NAV_ICONS.home, 'md2.nav_home', 'Home')}
    ${navItem('rank', '/rank/', NAV_ICONS.trophy, 'md2.nav_leaderboard', 'Leaderboard')}
    ${navItem('daily', '/daily-mix/', NAV_ICONS.bolt, 'md2.nav_daily', 'Daily Mix')}
    ${navItem('stats', '/stats/', NAV_ICONS.chart, 'md2.nav_stats', 'Stats')}

    <div class="nav-group" data-i18n="md2.group_play">Play</div>
    ${gameLinks}

    <div class="nav-group" data-i18n="md2.explore_more">Explore More</div>
    <a class="nav-item" href="https://www.boardduel.com/?${UTM_TAIL}" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2"/><circle cx="9" cy="9" r="1"/><circle cx="15" cy="15" r="1"/></svg><span>BoardDuel</span></a>
    <a class="nav-item" href="https://www.numeriduel.com/?${UTM_TAIL}" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9h16M9 9v11"/></svg><span>NumeriDuel</span></a>
    <a class="nav-item" href="https://www.recallduel.com/?${UTM_TAIL}" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4z"/></svg><span>RecallDuel</span></a>

    <div class="nav-group" data-i18n="md2.group_help">Help</div>
    ${navItem('howto', '/how-to-play/', NAV_ICONS.book, 'md2.how_to_play', 'How to play')}
    ${navItem('about', '/about/', NAV_ICONS.info, 'md2.nav_about', 'About')}
  </nav>
  <div class="nav-foot">
    <span class="lang-pill"><b id="sb-lang-code">EN</b></span>
    <span class="sb-copy">&copy; 2026</span>
  </div>
</aside>`;
}

export function shellFooterHtml() {
  return `<footer class="site-footer">
  <div class="wrap">
    <div class="sf-title" data-i18n="md2.footer_explore">Explore the Duel family</div>
    <div class="sf-matrix">
      <a class="sf-item" href="https://www.boardduel.com/?${UTM_TAIL}" rel="noopener"><span class="pip" style="background:#2FC4C9"></span>BoardDuel</a>
      <a class="sf-item" href="https://www.numeriduel.com/?${UTM_TAIL}" rel="noopener"><span class="pip" style="background:#F59E0B"></span>NumeriDuel</a>
      <a class="sf-item current" href="/" aria-current="page"><span class="pip" style="background:#4F46E5"></span>MemoryDuel</a>
      <a class="sf-item" href="https://www.recallduel.com/?${UTM_TAIL}" rel="noopener"><span class="pip" style="background:#EC4899"></span>RecallDuel</a>
    </div>
    <div class="sf-links">
      <a href="/about/" data-i18n="md2.nav_about">About</a>
      <a href="/contact/" data-i18n="md2.footer_contact">Contact</a>
      <a href="/privacy/" data-i18n="md2.footer_privacy">Privacy</a>
      <a href="/terms/" data-i18n="md2.footer_terms">Terms</a>
      <a href="/how-to-play/" data-i18n="md2.how_to_play">How to play</a>
    </div>
    <div class="sf-copy" data-i18n="md2.footer_copy">© 2026 MemoryDuel · Memory games, 1v1 rooms and daily mix · Free to play in your browser</div>
  </div>
</footer>`;
}

export function tierBarsHtml() {
  const labelKeys = ['md2.tier_bronze', 'md2.tier_silver', 'md2.tier_gold', 'md2.tier_platinum', 'md2.tier_diamond', 'md2.tier_master'];
  return MD_TIERS.map((t, i) => {
    const maxTxt = t.max ? `${t.min}–${t.max - 1}` : `${t.min}+`;
    return `<div class="tier${i === 5 ? ' master' : ''}"><i style="height:${TIER_BAR_HEIGHTS[i]}px"></i><span data-i18n="${labelKeys[i]}">${t.name}</span><small>${maxTxt}</small></div>`;
  }).join('');
}

function applyThemeMeta(theme) {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#12131F' : '#F4F5F9');
  document.querySelectorAll('.sb-theme').forEach((btn) => {
    btn.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
    btn.innerHTML = theme === 'dark' ? SUN_SVG : MOON_SVG;
  });
}

function updateLangPill() {
  const lang = (window.i18n && typeof window.i18n.getLang === 'function' && window.i18n.getLang()) || document.documentElement.lang || 'en';
  const code = String(lang).slice(0, 2).toUpperCase();
  const el = document.getElementById('sb-lang-code');
  if (el) el.textContent = code;
}

function updateCrossLang(lang) {
  const l = String(lang || 'en').slice(0, 2);
  document.querySelectorAll('a[href*="boardduel.com"], a[href*="numeriduel.com"], a[href*="recallduel.com"]').forEach((a) => {
    try {
      const u = new URL(a.href);
      if (!/(?:boardduel|numeriduel|recallduel)\.com$/.test(u.hostname)) return;
      if (l !== 'en') u.searchParams.set('lang', l);
      else u.searchParams.delete('lang');
      a.setAttribute('href', u.toString());
    } catch (_) { /* ignore */ }
  });
}

async function updateIdentityBadge() {
  const host = document.getElementById('sb-me');
  if (!host) return;
  let hasSession = false;
  try { hasSession = !!localStorage.getItem('md_session'); } catch (_) { /* ignore */ }
  if (!hasSession) return;
  try {
    const s = JSON.parse(localStorage.getItem('md_session') || 'null');
    if (!s || !s.pid || !s.token) return;
    /* T-031：与 play.js 共用同一 arena/me 请求（_mePromise 去重），消除重复配额消耗 */
    if (!global.__mdArenaMePromise) {
      global.__mdArenaMePromise = fetch('/api/md/mem/arena/me?game=all', {
        credentials: 'same-origin',
        headers: { Accept: 'application/json', 'X-Player-ID': s.pid, 'X-Player-Token': s.token },
      }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    }
    const j = await global.__mdArenaMePromise;
    const d = j && j.ok ? j.data : null;
    if (d && typeof d.rating === 'number') {
      const tier = tierForRating(d.rating);
      host.textContent = '';
      const b = document.createElement('b');
      b.textContent = `${d.rating} Elo`;
      host.append(b, ` · ${d.tierName || tier.name}`);
    }
  } catch (_) { /* offline / pre-deploy graceful */ }
}

export function initShell({ active = '', playHref = '/#games' } = {}) {
  if (typeof document === 'undefined') return;
  document.body.classList.add('home-v2');
  document.body.setAttribute('data-shell', 'arcade');

  if (!document.getElementById('sidebar')) {
    document.body.insertAdjacentHTML('afterbegin', shellTopHtml({ active, playHref }));
  }

  /* 真构建冒烟修复（2026-12-31）：静态壳页自带 #sidebar，其 .sb-login 里没有 .sb-sfx（模板只在“无 sidebar”分支注入），
     结果音效开关不可见、md-sfx 无法从 UI 切换。这里给已有 .sb-login 补同一枚按钮（就地标记 mdSfxInjected），
     后续 .sb-sfx 统一绑定与 applySfxMeta 自动接管。 */
  if (!document.querySelector('.sb-sfx')) {
    const loginBox = document.querySelector('.sb-login');
    if (loginBox) {
      const sfxEnabled0 = sfxPrefOn();
      const sfxBtn = document.createElement('button');
      sfxBtn.className = 'sb-sfx';
      sfxBtn.type = 'button';
      sfxBtn.setAttribute('title', sfxEnabled0 ? 'Sound on' : 'Sound off');
      sfxBtn.setAttribute('aria-label', sfxEnabled0 ? 'Sound on' : 'Sound off');
      sfxBtn.setAttribute('aria-pressed', sfxEnabled0 ? 'true' : 'false');
      sfxBtn.setAttribute('data-i18n-title', 'md2.' + (sfxEnabled0 ? 'sfx_on' : 'sfx_off'));
      sfxBtn.innerHTML = sfxEnabled0 ? SFX_ON_SVG : SFX_OFF_SVG;
      sfxBtn.dataset.mdSfxInjected = '1';
      loginBox.insertBefore(sfxBtn, loginBox.querySelector('[data-lang-switcher]'));
    }
  }
  if (!document.querySelector('.site-footer')) {
    document.body.insertAdjacentHTML('beforeend', shellFooterHtml());
  }

  const closeDrawer = () => {
    document.body.classList.remove('nav-open');
    const burger = document.getElementById('burger');
    if (burger) burger.setAttribute('aria-expanded', 'false');
  };

  const burger = document.getElementById('burger');
  if (burger && burger.dataset.mdBound !== '1') {
    burger.dataset.mdBound = '1';
    burger.addEventListener('click', () => {
      const open = document.body.classList.toggle('nav-open');
      burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }
  const overlay = document.getElementById('overlay');
  if (overlay && overlay.dataset.mdBound !== '1') {
    overlay.dataset.mdBound = '1';
    overlay.addEventListener('click', closeDrawer);
  }
  document.querySelectorAll('#sidebar .nav-item').forEach((a) => {
    if (a.dataset.mdBound === '1') return;
    a.dataset.mdBound = '1';
    a.addEventListener('click', closeDrawer);
  });
  if (document.documentElement.dataset.mdShellKeys !== '1') {
    document.documentElement.dataset.mdShellKeys = '1';
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });
  }

  let railPref = false;
  try { railPref = localStorage.getItem('md-sb-rail') === '1'; } catch (_) { /* ignore */ }
  document.body.classList.toggle('rail', railPref);
  const collapseBtn = document.getElementById('collapse');
  const syncRailBtn = () => {
    if (!collapseBtn) return;
    const rail = document.body.classList.contains('rail');
    collapseBtn.innerHTML = rail ? '&raquo;' : '&laquo;';
    collapseBtn.setAttribute('title', rail ? 'Expand navigation' : 'Collapse navigation');
  };
  syncRailBtn();
  if (collapseBtn && collapseBtn.dataset.mdBound !== '1') {
    collapseBtn.dataset.mdBound = '1';
    collapseBtn.addEventListener('click', () => {
      const rail = document.body.classList.toggle('rail');
      try { localStorage.setItem('md-sb-rail', rail ? '1' : '0'); } catch (_) { /* ignore */ }
      syncRailBtn();
    });
  }

  document.querySelectorAll('.sb-theme').forEach((btn) => {
    if (btn.dataset.mdBound === '1') return;
    btn.dataset.mdBound = '1';
    btn.addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      if (next === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
      else document.documentElement.removeAttribute('data-theme');
      try { localStorage.setItem('md-theme2', next); } catch (_) { /* ignore */ }
      applyThemeMeta(next);
    });
  });
  applyThemeMeta(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');

  /* P2-T066：音效开关绑定 —— 点击切换 setSfx()（写 localStorage['md-sfx'] = '1'/'0'）并同步图标/aria-pressed */
  const applySfxMeta = (on) => {
    document.querySelectorAll('.sb-sfx').forEach((btn) => {
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.setAttribute('title', on ? 'Sound on' : 'Sound off');
      /* 真构建冒烟修复（2026-12-31）：i18n 观察者按 data-i18n-title 回写 title，不同步会滞后一态 */
      btn.setAttribute('data-i18n-title', 'md2.' + (on ? 'sfx_on' : 'sfx_off'));
      btn.setAttribute('aria-label', on ? 'Sound on' : 'Sound off');
      btn.innerHTML = on ? SFX_ON_SVG : SFX_OFF_SVG;
    });
  };
  document.querySelectorAll('.sb-sfx').forEach((btn) => {
    if (btn.dataset.mdBound === '1') return;
    btn.dataset.mdBound = '1';
    btn.addEventListener('click', () => {
      let cur = true;
      try { cur = localStorage.getItem(SFX_LS_KEY) !== '0'; } catch (_) { /* ignore */ }
      const next = !cur;
      try { setSfx(next); } catch (_) { try { localStorage.setItem(SFX_LS_KEY, next ? '1' : '0'); } catch (__) { /* ignore */ } }
      applySfxMeta(next);
    });
  });
  applySfxMeta(sfxPrefOn());

  updateLangPill();
  window.addEventListener('i18n:ready', (e) => {
    updateLangPill();
    updateCrossLang(e && e.detail && e.detail.lang);
    if (window.i18n && typeof window.i18n.applyToDOM === 'function') window.i18n.applyToDOM();
  });
  window.addEventListener('i18n:change', (e) => {
    updateLangPill();
    updateCrossLang(e && e.detail && e.detail.lang);
  });
  updateCrossLang((window.i18n && window.i18n.getLang && window.i18n.getLang()) || document.documentElement.lang);

  void updateIdentityBadge();
}

export function renderRankRows(container, entries, { mePid = null, emptyText = 'No rated duels yet — be the first to climb.' } = {}) {
  if (!container) return;
  container.textContent = '';
  if (!Array.isArray(entries) || !entries.length) {
    const p = document.createElement('div');
    p.className = 'rank-empty';
    p.textContent = emptyText;
    container.appendChild(p);
    return;
  }
  entries.forEach((e, i) => {
    const row = document.createElement('div');
    row.className = 'rank-row' + ((mePid && e.pid === mePid) ? ' me' : '');
    const rank = document.createElement('span');
    rank.className = 'rank';
    rank.textContent = String(Number(e.rank) || i + 1);
    const nm = document.createElement('span');
    nm.className = 'nm';
    nm.textContent = String(e.name || 'Player');
    nm.title = String(e.name || 'Player');
    const pt = document.createElement('span');
    pt.className = 'pt';
    pt.textContent = String(Math.round(Number(e.rating) || 1200));
    row.append(rank, nm, pt);
    container.appendChild(row);
  });
}
