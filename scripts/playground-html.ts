import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
const PG_EN: Record<string, string> = {
  "nav_play": "Play now",
  "home_h1_a": "Sharp memory.",
  "home_h1_b": "Sweet victories.",
  "home_sub": "Seven bright memory games with real-time friend rooms, rated 1v1 duels and a shared 9-stage Daily Mix. Train recall, spot patterns and climb the ladder.",
  "hero_badge": "7 memory games · Free in your browser",
  "play_featured": "Play Sequence Memory",
  "daily_cta": "Start Daily Mix",
  "trust_1": "Free forever",
  "trust_2": "No download or sign-up",
  "trust_3": "Phone, tablet & desktop",
  "point_1": "7 distinct memory challenges",
  "point_2": "6-character friend room codes",
  "point_3": "One shared 9-stage Daily Mix",
  "free_noreg": "Free · No signup",
  "rail_h2": "Seven ways to stretch your memory",
  "rail_sub": "Open a lobby to choose solo practice, friend rooms, ranked duels, Pass & Play or AI Master.",
  "open_lobby": "Open lobby →",
  "step1_t": "Pick a memory game",
  "step1_b": "Sequences, digit spans, hidden numbers, emojis, colors, words or card pairs.",
  "step2_t": "Memorize, then recall",
  "step2_b": "Study the flash, hold it in working memory and answer before the clock runs out.",
  "step3_t": "Duel & climb Elo",
  "step3_b": "Play solo at your pace, invite friends with a code, or climb six tiers to Master.",
  "hub_h2": "Daily rituals & your record",
  "hub_sub": "Three real Memory hubs — shared daily board, live Elo leaderboard and personal stats.",
  "hub_daily_t": "Daily Mix",
  "hub_daily_b": "Three memory games, three stages each. Nine rounds on one shared daily board.",
  "hub_rank_t": "Leaderboard",
  "hub_rank_b": "See who tops the memory ladder. Live ratings from rated 1v1 duels.",
  "hub_stats_t": "Your Stats",
  "hub_stats_b": "Track your rating, win rate and performance across the memory games.",
  "open_hub": "Open →",
  "daily_tiles_h": "Today’s queue lights up here",
  "daily_tiles_sub": "The three games in today’s Daily Mix glow in yellow. Tap any game to practice freely.",
  "hub_lb_h": "Memory ladder",
  "dir_title": "Find your memory game",
  "dir_sub": "Every cover opens that game’s mode lobby — all seven games are live and free.",
  "filter_all": "All games",
  "filter_grids": "Grids & positions",
  "filter_words": "Digits & words",
  "filter_match": "Recognition & pairs",
  "search_ph": "Search memory games… (e.g. chimp, color, 记忆)",
  "empty_t": "No memory games matched",
  "empty_p": "Try another keyword or reset the filters to see all 7 games.",
  "reset_filters": "Reset filters",
  "other_cat_t": "In the mood for something else?",
  "games_unit": "games",
  "lobby_eyebrow": "Memory Playground · Free to play",
  "quick_play": "Quick play",
  "all_modes": "All modes below",
  "lobby_float_a": "Solo, friend & 1v1 modes",
  "choose_duel": "Choose your mode",
  "choose_duel_sub": "Tap a card to select a mode, then launch from the bar below.",
  "start_cta": "Start game",
  "chip_solo": "Endless levels · Your pace",
  "chip_friend": "Invite code · Friendly 5 rounds",
  "chip_ranked": "Rated 1v1 · Elo on the line",
  "chip_pass": "One device · Two players",
  "chip_master": "AI room · Easy to hard",
  "chip_daily": "9 stages · Shared daily board",
  "search_aria": "Search memory games",
  "random_aria": "Open a random memory game",
  "tile_sub": "Memory Playground",
};
function tPgEn(k: string): string { return PG_EN[k] || k; }

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link',
  'meta', 'param', 'source', 'track', 'wbr',
]);

interface NodeInfo {
  start: number;
  openEnd: number;
  closeStart: number;
  end: number;
  openTag: string;
  closeTag: string;
  outer: string;
  inner: string;
  tag: string;
}

interface ChildPart {
  kind: 'element' | 'raw';
  start: number;
  end: number;
  node?: NodeInfo;
  raw: string;
}

function createDoc(html: string) {
  const low = html.toLowerCase();

  function readOpen(pos: number) {
    let i = pos + 1;
    if (html[i] === '/') i++;
    const nameStart = i;
    while (i < html.length && /[a-zA-Z0-9:-]/.test(html[i])) i++;
    const name = html.slice(nameStart, i).toLowerCase();
    let quote = '';
    while (i < html.length) {
      const c = html[i];
      if (quote) {
        if (c === quote) quote = '';
      } else if (c === '"' || c === "'") {
        quote = c;
      } else if (c === '>') {
        i++;
        break;
      }
      i++;
    }
    const openTag = html.slice(pos, i);
    return {
      name,
      openEnd: i,
      openTag,
      selfClosing: /\/\s*>$/.test(openTag) || VOID_TAGS.has(name),
    };
  }

  function extractAt(pos: number): NodeInfo {
    const o = readOpen(pos);
    if (o.selfClosing) {
      return {
        start: pos, openEnd: o.openEnd, closeStart: o.openEnd, end: o.openEnd,
        openTag: o.openTag, closeTag: '', outer: o.openTag, inner: '', tag: o.name,
      };
    }
    let depth = 1;
    let i = o.openEnd;
    while (i < html.length) {
      const lt = html.indexOf('<', i);
      if (lt === -1) break;
      if (html.startsWith('<!--', lt)) {
        const ec = html.indexOf('-->', lt + 4);
        i = ec === -1 ? html.length : ec + 3;
        continue;
      }
      if (html[lt + 1] === '!' || html[lt + 1] === '?') {
        const gt = html.indexOf('>', lt + 2);
        i = gt === -1 ? html.length : gt + 1;
        continue;
      }
      if (html[lt + 1] === '/') {
        const op = readOpen(lt);
        if (op.name === o.name) {
          depth--;
          if (depth === 0) {
            return {
              start: pos, openEnd: o.openEnd, closeStart: lt, end: op.openEnd,
              openTag: o.openTag, closeTag: html.slice(lt, op.openEnd),
              outer: html.slice(pos, op.openEnd), inner: html.slice(o.openEnd, lt), tag: o.name,
            };
          }
        }
        i = op.openEnd;
        continue;
      }
      if (!/[a-zA-Z]/.test(html[lt + 1] || '')) {
        i = lt + 1;
        continue;
      }
      const op = readOpen(lt);
      if (op.name === 'script' || op.name === 'style') {
        const cl = low.indexOf('</' + op.name, op.openEnd);
        const gt = cl === -1 ? html.length : html.indexOf('>', cl + 2 + op.name.length);
        i = gt === -1 ? html.length : gt + 1;
        continue;
      }
      if (op.name === o.name && !op.selfClosing) depth++;
      i = op.openEnd;
    }
    return {
      start: pos, openEnd: o.openEnd, closeStart: html.length, end: html.length,
      openTag: o.openTag, closeTag: '', outer: html.slice(pos), inner: html.slice(o.openEnd), tag: o.name,
    };
  }

  function topLevel(start: number, end: number): ChildPart[] {
    const out: ChildPart[] = [];
    let pos = start;
    while (pos < end) {
      if (html[pos] !== '<') {
        const lt = html.indexOf('<', pos);
        const stop = lt === -1 || lt > end ? end : lt;
        out.push({ kind: 'raw', start: pos, end: stop, raw: html.slice(pos, stop) });
        pos = stop;
        continue;
      }
      if (html.startsWith('<!--', pos)) {
        const ec = html.indexOf('-->', pos + 4);
        const stop = ec === -1 ? end : Math.min(end, ec + 3);
        out.push({ kind: 'raw', start: pos, end: stop, raw: html.slice(pos, stop) });
        pos = stop;
        continue;
      }
      if (html[pos + 1] === '!' || html[pos + 1] === '?' || !/[a-zA-Z]/.test(html[pos + 1] || '')) {
        const gt = html.indexOf('>', pos + 1);
        const stop = gt === -1 ? end : Math.min(end, gt + 1);
        out.push({ kind: 'raw', start: pos, end: stop, raw: html.slice(pos, stop) });
        pos = stop;
        continue;
      }
      const node = extractAt(pos);
      out.push({ kind: 'element', start: pos, end: node.end, node, raw: node.outer });
      pos = node.end;
    }
    return out;
  }

  function findAll(pred: (n: NodeInfo) => boolean): NodeInfo[] {
    const out: NodeInfo[] = [];
    function walk(s: number, e: number) {
      for (const part of topLevel(s, e)) {
        if (part.kind !== 'element' || !part.node) continue;
        const n = part.node;
        if (pred(n)) out.push(n);
        if (!n.closeTag) continue;
        walk(n.openEnd, n.closeStart);
      }
    }
    walk(0, html.length);
    return out;
  }

  function findById(id: string): NodeInfo | null {
    const arr = findAll((n) => getAttr(n.openTag, 'id') === id);
    return arr.length ? arr[0] : null;
  }

  return { html, topLevel, findAll, findById, extractAt };
}

function getAttr(openTag: string, name: string): string | null {
  const re = new RegExp('(?:^|\\s)' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i');
  const m = re.exec(openTag);
  if (!m) return null;
  return m[1] !== undefined ? m[1] : m[2] !== undefined ? m[2] : (m[3] || '');
}

function hasClass(openTag: string, cls: string): boolean {
  const c = getAttr(openTag, 'class') || '';
  return c.split(/\s+/).includes(cls);
}

function setClass(openTag: string, value: string): string {
  if (/\sclass\s*=/.test(openTag)) {
    return openTag.replace(/\sclass\s*=\s*("[^"]*"|'[^']*')/i, ` class="${value}"`);
  }
  return openTag.replace(/^<([a-zA-Z0-9:-]+)/, `<$1 class="${value}"`);
}

function addClass(openTag: string, ...classes: string[]): string {
  const list = (getAttr(openTag, 'class') || '').split(/\s+/).filter(Boolean);
  for (const c of classes) if (!list.includes(c)) list.push(c);
  return setClass(openTag, list.join(' '));
}

function setOpenTag(outer: string, newOpenTag: string): string {
  const doc = createDoc(outer);
  const n = doc.extractAt(0);
  return n.closeTag ? newOpenTag + n.inner + n.closeTag : newOpenTag;
}

function cleanMainClass(outer: string): string {
  const n = createDoc(outer).extractAt(0);
  const list = (getAttr(n.openTag, 'class') || '').split(/\s+/).filter((c) => c && c !== 'main');
  return setOpenTag(outer, setClass(n.openTag, list.join(' ')));
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function removeAttr(openTag: string, name: string): string {
  return openTag.replace(new RegExp('\\s+' + name + '(?:\\s*=\\s*(?:"[^"]*"|\'[^\']*\'|[^\\s>]+))?', 'gi'), '');
}


const ICO_PLAY = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.8c0-1.2 1.3-1.9 2.3-1.3l11 7.2c1 .6 1 2 0 2.6l-11 7.2c-1 .6-2.3-.1-2.3-1.3V4.8z"/></svg>`;
const ICO_BOLT = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2L4.5 13.5H11L10 22l8.5-11.5H12L13 2z"/></svg>`;
const ICO_GRID = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M3.5 9h17M3.5 15h17M9 3.5v17M15 3.5v17"/></svg>`;
const ICO_CHECK_CIRCLE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
const ICO_CAL_LG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="4"/><path d="M8 3v4M16 3v4M3 10h18"/><path d="M8 15l3 3 5-5"/></svg>`;
const BADGE_BOLT = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2L4.5 13.5H11L10 22l8.5-11.5H12L13 2z"/></svg>`;
const BADGE_CAL = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="16" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/></svg>`;
const BADGE_GRID = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M3.5 9h17M3.5 15h17M9 3.5v17M15 3.5v17"/></svg>`;
const BADGE_SWORDS = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.8a3.2 3.2 0 0 1 1.9 5.8L15.2 14H8.8l1.3-5.4A3.2 3.2 0 0 1 12 2.8z"/><path d="M7 17.5h10M8.8 14l-1.5 3.5h9.4L15.2 14"/></svg>`;

const ICO_PLAY_LG = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.8c0-1.2 1.3-1.9 2.3-1.3l11 7.2c1 .6 1 2 0 2.6l-11 7.2c-1 .6-2.3-.1-2.3-1.3V4.8z"/></svg>`;
const ICO_TROPHY = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8m-4-4v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 5M17 6h3a3 3 0 0 1-3 5"/></svg>`;
const ICO_CHART = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 20V10m5 10V4m5 16v-7m5 7V8"/></svg>`;
const ART_RANKED = `<svg viewBox="0 0 96 96" fill="none" aria-hidden="true"><path d="M48 14l9 19 21 3-15 15 3.6 21L48 62l-18.6 10L33 51 18 36l21-3z" fill="#ffe169" stroke="#002b50" stroke-width="4" stroke-linejoin="round"/></svg>`;
const ART_PASS = `<svg viewBox="0 0 96 96" fill="none" aria-hidden="true"><rect x="20" y="26" width="56" height="44" rx="12" fill="#ffe169" stroke="#002b50" stroke-width="4"/><path d="M34 48h28m-8-8l8 8-8 8" stroke="#002b50" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="30" cy="24" r="8" fill="#7ef5d8" stroke="#002b50" stroke-width="3.5"/><circle cx="66" cy="72" r="8" fill="#ffc7d9" stroke="#002b50" stroke-width="3.5"/></svg>`;
const ART_MASTER = `<svg viewBox="0 0 96 96" fill="none" aria-hidden="true"><path d="M22 64l-6-28 18 13 14-24 14 24 18-13-6 28z" fill="#ddd0ff" stroke="#002b50" stroke-width="4" stroke-linejoin="round"/><rect x="22" y="66" width="52" height="10" rx="5" fill="#ffe169" stroke="#002b50" stroke-width="4"/></svg>`;
const ART_CAL = `<svg viewBox="0 0 96 96" fill="none" aria-hidden="true"><rect x="20" y="24" width="56" height="52" rx="12" fill="#ffffff" stroke="#002b50" stroke-width="4"/><path d="M20 40h56M34 18v12M62 18v12" stroke="#002b50" stroke-width="4" stroke-linecap="round"/><rect x="30" y="48" width="12" height="10" rx="3" fill="#7ef5d8"/><rect x="48" y="48" width="16" height="10" rx="3" fill="#ffe169"/><path d="M33 65l6 5 16-12" stroke="#0074e0" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ART_SOLO = `<svg viewBox="0 0 120 120" aria-hidden="true">
  <rect x="18" y="22" width="84" height="80" rx="20" fill="#ffffff" stroke="#002b50" stroke-width="4"/>
  <rect x="30" y="34" width="26" height="24" rx="7" fill="#7cc8ff"/>
  <rect x="64" y="34" width="26" height="24" rx="7" fill="#ffe169"/>
  <rect x="30" y="66" width="26" height="24" rx="7" fill="#7ef5d8"/>
  <rect x="64" y="66" width="26" height="24" rx="7" fill="#ffc7d9"/>
  <path d="M60 34v56M30 62h60" stroke="#002b50" stroke-width="3.4"/>
  <circle cx="94" cy="26" r="15" fill="#ffe169" stroke="#002b50" stroke-width="3.6"/>
  <path d="M94 19v14M87 26h14" stroke="#002b50" stroke-width="3.4" stroke-linecap="round"/>
</svg>`;
const ART_FRIEND = `<svg viewBox="0 0 120 120" aria-hidden="true">
  <g transform="rotate(-12 43 62)">
    <rect x="17" y="31" width="52" height="66" rx="14" fill="#7ef5d8" stroke="#002b50" stroke-width="3.8"/>
    <circle cx="43" cy="54" r="11" fill="#ffffff" stroke="#002b50" stroke-width="3.4"/>
    <path d="M27 86c3-11 10-14 16-14s13 3 16 14" fill="#ffffff" stroke="#002b50" stroke-width="3.4" stroke-linecap="round"/>
  </g>
  <g transform="rotate(11 79 62)">
    <rect x="53" y="27" width="52" height="66" rx="14" fill="#ffdc00" stroke="#002b50" stroke-width="3.8"/>
    <circle cx="79" cy="50" r="11" fill="#ffffff" stroke="#002b50" stroke-width="3.4"/>
    <path d="M63 82c3-11 10-14 16-14s13 3 16 14" fill="#ffffff" stroke="#002b50" stroke-width="3.4" stroke-linecap="round"/>
  </g>
  <circle cx="61" cy="72" r="15" fill="#ec4899" stroke="#002b50" stroke-width="3.5"/>
  <path d="M53 72l5.5 5.5L70 66" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

function findOpenTagsRaw(src: string, tag: string, pred: (openTag: string) => boolean): NodeInfo[] {
  const doc = createDoc(src);
  const out: NodeInfo[] = [];
  const re = tag === '*'
    ? /<([a-zA-Z][a-zA-Z0-9:-]*)\b[^>]*>/gi
    : new RegExp('<' + tag + '\\b[^>]*>', 'gi');
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (m[0].endsWith('/>')) continue;
    if (pred(m[0])) out.push(doc.extractAt(m.index));
  }
  return out;
}

function rawById(src: string, id: string): NodeInfo | null {
  const arr = findOpenTagsRaw(src, '*', (ot) => getAttr(ot, 'id') === id);
  return arr.length ? arr[0] : null;
}

function rawByClass(src: string, cls: string, tag = '*'): NodeInfo[] {
  return findOpenTagsRaw(src, tag, (ot) => hasClass(ot, cls));
}

function closeOuter(node: NodeInfo, newOpenTag: string): string {
  return newOpenTag + node.inner + (node.closeTag || '</' + node.tag + '>');
}

function firstChildWithAttr(src: string, attr: string): NodeInfo | null {
  const arr = findOpenTagsRaw(src, '*', (ot) => getAttr(ot, attr) !== null);
  return arr.length ? arr[0] : null;
}



type Slug = 'sequence-memory' | 'number-recall' | 'chimp-test' | 'emoji-ghost' | 'color-recall' | 'word-recall' | 'card-match';
const SLUGS: Slug[] = ['sequence-memory', 'number-recall', 'chimp-test', 'emoji-ghost', 'color-recall', 'word-recall', 'card-match'];
const NAV_KEY: Record<Slug, string> = {
  'sequence-memory': 'md2.game_sequence_name',
  'number-recall': 'md2.game_number_name',
  'chimp-test': 'md2.game_chimp_name',
  'emoji-ghost': 'md2.game_emoji_name',
  'color-recall': 'md2.game_color_name',
  'word-recall': 'md2.game_word_name',
  'card-match': 'md2.game_card_name',
};
const TAGS: Record<Slug, string> = {
  'sequence-memory': 'grids', 'number-recall': 'words', 'chimp-test': 'grids',
  'emoji-ghost': 'match', 'color-recall': 'grids', 'word-recall': 'words', 'card-match': 'match',
};
const PILL: Record<Slug, string> = {
  'sequence-memory': 'Sequence', 'number-recall': 'Digits', 'chimp-test': '5×5 Grid',
  'emoji-ghost': 'Emoji', 'color-recall': 'Color', 'word-recall': 'Words', 'card-match': 'Pairs',
};
const KW: Record<Slug, string> = {
  'sequence-memory': 'sequence memory order grid flash 顺序 记忆',
  'number-recall': 'number recall digits span 数字 广度',
  'chimp-test': 'chimp test chimpanzee 5x5 numbers 黑猩猩 位置',
  'emoji-ghost': 'emoji ghost missing recognition 表情 辨识',
  'color-recall': 'color recall swatch grid 颜色 记忆',
  'word-recall': 'word recall list vocabulary 单词 词语',
  'card-match': 'card match pairs flip 翻牌 配对',
};

let enDictCache: Record<string, unknown> | null = null;
function enDict(): Record<string, unknown> {
  if (enDictCache) return enDictCache;
  try {
    enDictCache = JSON.parse(readFileSync(resolve(process.cwd(), 'public/i18n/en.json'), 'utf8'));
  } catch (_) { enDictCache = {}; }
  return enDictCache!;
}
function tEn(key: string): string {
  const parts = key.split('.');
  let cur: unknown = enDict();
  for (const p of parts) {
    if (!cur || typeof cur !== 'object') return key;
    cur = (cur as Record<string, unknown>)[p];
  }
  return typeof cur === 'string' ? cur : key;
}

function bi(key: string): string {
  return `<span data-i18n="${key}">${esc(tEn(key))}</span>`;
}
function pgSpan(key: string): string {
  return `<span data-pg-text="${key}" data-i18n-skip>${esc(tPgEn(key))}</span>`;
}
function pgLeafTag(tag: string, cls: string, key: string, attrs = ''): string {
  return `<${tag} class="${cls}"${attrs ? ' ' + attrs : ''} data-pg-text="${key}" data-i18n-skip>${esc(tPgEn(key))}</${tag}>`;
}

function zoneHead(badgeCls: string, badgeSvg: string, titleHtml: string, subHtml: string, rightHtml = ''): string {
  return `<div class="zone-head">
    <div class="zh-left">
      <span class="zh-badge ${badgeCls}" aria-hidden="true">${badgeSvg}</span>
      <div><h2 class="zone-title">${titleHtml}</h2><p class="zone-sub">${subHtml}</p></div>
    </div>
    ${rightHtml ? `<div class="zone-head-right">${rightHtml}</div>` : ''}
  </div>`;
}

const RAIL_PREV = `<button type="button" class="rail-btn" data-rail-target="partyRail" data-dir="prev" aria-label="Scroll left"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>`;
const RAIL_NEXT = `<button type="button" class="rail-btn" data-rail-target="partyRail" data-dir="next" aria-label="Scroll right"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>`;

function pgNav(isHome: boolean, playHref: string): string {
  const searchBtn = isHome
    ? `<button type="button" class="icon-btn js-focus-search" aria-label="Search memory games" title="Search memory games"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg></button>`
    : '';
  return `<header class="nav-dock">
    <nav class="top-pill" aria-label="Main navigation">
      <div style="display:flex;align-items:center;gap:8px;flex-shrink:0">
        <a class="brand" href="https://duelfolk.com/" aria-label="DuelFolk home">
          <img class="brand-mark" src="/playground-assets/duelfolk-mark.svg" alt="" width="34" height="34" />
          <span class="brand-word">duelf<span class="bw-blue">o</span>lk</span>
        </a>
        <a class="brand-cat" href="/">Memory</a>
      </div>
      <div class="nav-links cat-nav">
        <a href="https://duelfolk.com/board/"><span class="cat-nav-dot" style="background:#14b8a6"></span>Board</a><a href="https://duelfolk.com/math/"><span class="cat-nav-dot" style="background:#f59e0b"></span>Math</a><a class="is-active" aria-current="page" href="/"><span class="cat-nav-dot" style="background:#8b5cf6"></span>Memory</a><a href="https://duelfolk.com/"><span class="cat-nav-dot" style="background:#ec4899"></span>Quiz</a>
      </div>
      <div class="nav-actions">
        ${searchBtn}
        <button type="button" class="icon-btn js-random" aria-label="Open a random memory game" title="Open a random memory game"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><circle cx="8.5" cy="8.5" r="1" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="15.5" cy="8.5" r="1" fill="currentColor"/><circle cx="8.5" cy="15.5" r="1" fill="currentColor"/></svg></button>
        <div id="lang-switcher"></div>
        <a class="pg-play-cta" href="${playHref}">${bi('md2.play_now')}</a>
      </div>
    </nav>
  </header>`;
}

function pgFooter(): string {
  return `<footer class="site-footer">
  <div class="wrap">
    <div class="sf-title" data-i18n="md2.footer_explore">${esc(tEn('md2.footer_explore'))}</div>
    <div class="sf-matrix">
      <a class="sf-item" href="https://duelfolk.com/board/" rel="noopener"><span class="pip" style="background:#2FC4C9"></span>BoardDuel</a>
      <a class="sf-item" href="https://duelfolk.com/math/" rel="noopener"><span class="pip" style="background:#F59E0B"></span>NumeriDuel</a>
      <a class="sf-item current" href="/" aria-current="page"><span class="pip" style="background:#4F46E5"></span>MemoryDuel</a>
      <a class="sf-item" href="https://duelfolk.com/" rel="noopener"><span class="pip" style="background:#EC4899"></span>RecallDuel</a>
    </div>
    <div class="sf-links">
      <a href="/about/" data-i18n="md2.nav_about">${esc(tEn('md2.nav_about'))}</a>
      <a href="/contact/" data-i18n="md2.footer_contact">${esc(tEn('md2.footer_contact'))}</a>
      <a href="/privacy/" data-i18n="md2.footer_privacy">${esc(tEn('md2.footer_privacy'))}</a>
      <a href="/terms/" data-i18n="md2.footer_terms">${esc(tEn('md2.footer_terms'))}</a>
      <a href="/how-to-play/" data-i18n="md2.how_to_play">${esc(tEn('md2.how_to_play'))}</a>
    </div>
    <div class="sf-copy" data-i18n="md2.footer_copy">${esc(tEn('md2.footer_copy'))}</div>
  </div>
</footer>`;
}

function stripOldLangSwitcher(s: string): string {
  let out = s.replace(/id="lang-switcher"/g, 'data-pg-old-lsw="1"');
  out = out.replace(/\sdata-lang-switcher(?:="[^"]*")?/gi, '');
  out = out.replace(/\sdata-lsw-ready="[^"]*"/gi, '');
  return out;
}

interface ModeStyle {
  stage: string;
  color: string;
  dot: string;
  chip: string;
  art: string;
}
const MODE_STYLES: Record<string, ModeStyle> = {
  solo: { stage: 'stage-blue', color: '#bfe3ff', dot: '#0074e0', chip: 'chip_solo', art: ART_SOLO },
  friend: { stage: 'stage-mint', color: '#7ef5d8', dot: '#0d9488', chip: 'chip_friend', art: ART_FRIEND },
  ranked: { stage: 'stage-pink', color: '#ffc7d9', dot: '#db2777', chip: 'chip_ranked', art: ART_RANKED },
  pass: { stage: 'stage-yellow', color: '#ffe169', dot: '#d97706', chip: 'chip_pass', art: ART_PASS },
  master: { stage: 'stage-violet', color: '#ddd0ff', dot: '#6d28d9', chip: 'chip_master', art: ART_MASTER },
  daily: { stage: 'stage-yellow', color: '#ffd39b', dot: '#d97706', chip: 'chip_daily', art: ART_CAL },
};

function cleanRoomBtn(outer: string, extraClass = 'btn-toy'): string {
  const n = createDoc(outer).extractAt(0);
  let ot = n.openTag;
  if (/\sclass\s*=/.test(ot)) ot = ot.replace(/\sclass\s*=\s*("[^"]*"|'[^']*')/i, ` class="${extraClass}"`);
  else ot = ot.replace(/^<([a-zA-Z0-9:-]+)/, `<$1 class="${extraClass}"`);
  return setOpenTag(outer, ot);
}

function setClassKeepData(outer: string, cls: string): string {
  const n = createDoc(outer).extractAt(0);
  return setOpenTag(outer, setClass(n.openTag, cls));
}

function buildHomeMain(): string {
  const mosaicSlugs: Slug[] = ['sequence-memory', 'chimp-test', 'card-match', 'color-recall'];
  const mosaic = mosaicSlugs.map((s) => `<a class="mm-card" href="/games/${s}/lobby/">
    <img src="/playground-assets/games/${s}.svg" alt="${esc(tEn(NAV_KEY[s]))}" />
    <span class="mm-cap"><span data-i18n="${NAV_KEY[s]}">${esc(tEn(NAV_KEY[s]))}</span></span>
    <span class="mm-play">${ICO_PLAY}</span>
  </a>`).join('');

  const railCards = SLUGS.map((s) => `<a class="rail-card" href="/games/${s}/lobby/">
    <img src="/playground-assets/games/${s}.svg" alt="${esc(tEn(NAV_KEY[s]))}" loading="lazy" />
    <span class="tile-pill pill-1v1">${PILL[s]}</span>
    <span class="card-cap"><span data-i18n="${NAV_KEY[s]}">${esc(tEn(NAV_KEY[s]))}</span><small data-pg-text="open_lobby" data-i18n-skip>${esc(tPgEn('open_lobby'))}</small></span>
  </a>`).join('');

  const tiles = SLUGS.map((s) => `<a class="game-tile" href="/games/${s}/lobby/" data-tags="${TAGS[s]}" data-kw="${esc(KW[s])}">
      <img src="/playground-assets/games/${s}.svg" alt="${esc(tEn(NAV_KEY[s]))}" width="220" height="220" loading="lazy" />
      <span class="tile-pill pill-1v1">${PILL[s]}</span>
      <span class="card-cap"><span data-i18n="${NAV_KEY[s]}">${esc(tEn(NAV_KEY[s]))}</span><small data-pg-text="tile_sub" data-i18n-skip>${esc(tPgEn('tile_sub'))}</small></span>
    </a>`).join('');

  const stepPairs: [string, string][] = [['step1_t', 'step1_b'], ['step2_t', 'step2_b'], ['step3_t', 'step3_b']];
  const stepsHtml = stepPairs.map(([t, b], i) => `<div class="step-card"><span class="step-num">${i + 1}</span><div><h3 data-pg-text="${t}" data-i18n-skip>${esc(tPgEn(t))}</h3><p data-pg-text="${b}" data-i18n-skip>${esc(tPgEn(b))}</p></div></div>`).join('');

  const hubs: [string, string, string, string, string][] = [
    ['/daily-mix/', 'hub-card-sun', ICO_CAL_LG, 'hub_daily_t', 'hub_daily_b'],
    ['/rank/', 'hub-card-mint', ICO_TROPHY, 'hub_rank_t', 'hub_rank_b'],
    ['/stats/', 'hub-card-violet', ICO_CHART, 'hub_stats_t', 'hub_stats_b'],
  ];
  const hubHtml = hubs.map(([href, cls, icon, tk, bk]) => `<a class="pg-hub-tile ${cls}" href="${href}">
    <span class="pg-hub-ico" aria-hidden="true">${icon}</span>
    <h3 data-pg-text="${tk}" data-i18n-skip>${esc(tPgEn(tk))}</h3>
    <p data-pg-text="${bk}" data-i18n-skip>${esc(tPgEn(bk))}</p>
    <span class="pg-hub-go" data-pg-text="open_hub" data-i18n-skip>${esc(tPgEn('open_hub'))}</span>
  </a>`).join('');

  // 7 dtile hooks: src/mem/home.js highlights today's 3 queue slugs with .is-today
  const dtiles = SLUGS.map((s) => `<a class="dtile" data-game="${s}" href="/games/${s}/">
    <img src="/playground-assets/games/${s}.svg" alt="" width="44" height="44" loading="lazy" />
    <span data-i18n="${NAV_KEY[s]}">${esc(tEn(NAV_KEY[s]))}</span>
  </a>`).join('');

  const pointKeys = ['point_1', 'point_2', 'point_3'];

  return `<main class="pg-main">
    <section class="zone zone-mint">
      <div class="zone-inner">
        <nav class="crumbs" aria-label="Breadcrumb"><a href="https://duelfolk.com/">DuelFolk</a><span class="crumb-sep">/</span><span>Memory</span></nav>
        <div class="hero-split">
          <div>
            <div class="live-row"><span class="live-pill"><span class="live-dot"></span>${pgSpan('hero_badge')}</span></div>
            <h1 class="hero-title"><span data-pg-text="home_h1_a" data-i18n-skip>${esc(tPgEn('home_h1_a'))}</span><br /><span class="hl" data-pg-text="home_h1_b" data-i18n-skip>${esc(tPgEn('home_h1_b'))}</span></h1>
            <p class="hero-sub" data-pg-text="home_sub" data-i18n-skip>${esc(tPgEn('home_sub'))}</p>
            <div class="btn-row" style="margin-top:24px">
              <a class="btn-toy btn-sky" href="/games/sequence-memory/lobby/">${ICO_PLAY}${pgSpan('play_featured')}</a>
              <a class="btn-toy btn-white" href="/daily-mix/">${ICO_CAL_LG}${pgSpan('daily_cta')}</a>
            </div>
            <div class="trust-line" style="margin-top:20px">${pgSpan('trust_1')}${pgSpan('trust_2')}${pgSpan('trust_3')}</div>
          </div>
          <div class="mini-mosaic" aria-label="Featured memory games">${mosaic}</div>
        </div>
        <div class="cat-points">
          ${pointKeys.map((k) => `<div class="cat-point"><span class="cat-point-check" aria-hidden="true">✓</span>${pgSpan(k)}</div>`).join('')}
        </div>
      </div>
    </section>

    <section class="zone zone-pink slant-top-r">
      <div class="zone-inner">
        ${zoneHead('badge-pink', BADGE_BOLT, pgSpan('rail_h2'), pgSpan('rail_sub'), `<span class="count-chip">7 ${pgSpan('games_unit')}</span>${RAIL_PREV}${RAIL_NEXT}`)}
        <div class="rail-wrap"><div class="rail" id="partyRail">${railCards}</div></div>
        <div class="steps-grid" style="margin-top:26px">${stepsHtml}</div>
      </div>
    </section>

    <section class="zone zone-yellow slant-top-l">
      <div class="zone-inner">
        ${zoneHead('', BADGE_CAL, pgSpan('hub_h2'), pgSpan('hub_sub'))}
        <div class="pg-hub-grid pg-hub-grid-3">${hubHtml}</div>
        <div class="mem-live-grid">
          <div class="lb-card pg-daily-card">
            <div class="card-h"><span class="ch-title" data-pg-text="daily_tiles_h" data-i18n-skip>${esc(tPgEn('daily_tiles_h'))}</span><a class="pg-mini-link" href="/daily-mix/" data-i18n="md2.nav_daily">${esc(tEn('md2.nav_daily'))}</a></div>
            <p class="pg-note" data-pg-text="daily_tiles_sub" data-i18n-skip>${esc(tPgEn('daily_tiles_sub'))}</p>
            <div class="pg-dtiles">${dtiles}</div>
            <div class="progress pg-daily-progress"><i id="daily-bar" style="width:0%"></i></div>
            <p class="daily-msg" id="daily-msg">Checking today’s board…</p>
            <p class="daily-msg pg-pb-line" id="home-pb-line">3 games × 3 stages = 9 rounds. First finish counts on today’s board; free practice never affects your rank.</p>
          </div>
          <div class="lb-card pg-home-lb-card">
            <div class="card-h"><span class="ch-title" data-pg-text="hub_lb_h" data-i18n-skip>${esc(tPgEn('hub_lb_h'))}</span><a class="pg-mini-link" href="/rank/" data-i18n="md2.view_full_lb">${esc(tEn('md2.view_full_lb'))}</a></div>
            <div id="home-lb-rows" class="pg-rank-host" aria-live="polite"></div>
            <a class="btn-toy btn-sun pg-board-cta" href="/daily-mix/">${ICO_CAL_LG}${bi('md2.nav_daily')}</a>
          </div>
        </div>
      </div>
    </section>

    <section class="zone zone-ice slant-top-r" id="all-games">
      <div class="zone-inner">
        ${zoneHead('badge-blue', BADGE_GRID, pgSpan('dir_title'), pgSpan('dir_sub'), `<span class="count-chip"><b>7</b> ${pgSpan('games_unit')}</span>`)}
        <div class="dir-toolbar">
          <div class="filter-tabs" role="tablist" aria-label="Memory games">
            <button type="button" role="tab" class="ftab" data-filter="all" aria-selected="true">${pgSpan('filter_all')}<span class="ft-num">7</span></button>
            <button type="button" role="tab" class="ftab" data-filter="grids" aria-selected="false">${pgSpan('filter_grids')}<span class="ft-num">3</span></button>
            <button type="button" role="tab" class="ftab" data-filter="words" aria-selected="false">${pgSpan('filter_words')}<span class="ft-num">2</span></button>
            <button type="button" role="tab" class="ftab" data-filter="match" aria-selected="false">${pgSpan('filter_match')}<span class="ft-num">2</span></button>
          </div>
          <label class="search-pill">
            <span class="sr-only" data-pg-text="search_aria" data-i18n-skip>${esc(tPgEn('search_aria'))}</span>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>
            <input id="pgSearchInput" type="search" data-pg-ph="search_ph" data-i18n-skip placeholder="${esc(tPgEn('search_ph'))}" autocomplete="off" />
          </label>
        </div>
        <div class="all-grid" id="pgAllGamesGrid">${tiles}</div>
        <div class="empty-state" id="pgEmptyState" style="display:none">
          <h3 data-pg-text="empty_t" data-i18n-skip>${esc(tPgEn('empty_t'))}</h3>
          <p data-pg-text="empty_p" data-i18n-skip>${esc(tPgEn('empty_p'))}</p>
          ${pgLeafTag('button', 'btn-toy btn-sun', 'reset_filters', 'type="button" id="pgResetFilters"')}
        </div>
        <div class="other-cats-bar">
          <b data-pg-text="other_cat_t" data-i18n-skip>${esc(tPgEn('other_cat_t'))}</b>
          <div class="arena-links">
            <a class="arena-chip" href="https://duelfolk.com/board/"><span class="dot" style="background:#14b8a6"></span>Board</a>
            <a class="arena-chip" href="https://duelfolk.com/math/"><span class="dot" style="background:#f59e0b"></span>Math</a>
            <a class="arena-chip" href="https://duelfolk.com/"><span class="dot" style="background:#ec4899"></span>Quiz</a>
          </div>
        </div>
      </div>
    </section>
  </main>`;
}

function buildLobbyMain(slug: Slug, origMain: string): string {
  const h1Node = findOpenTagsRaw(origMain, 'h1', () => true)[0];
  const h1Html = h1Node
    ? setOpenTag(h1Node.outer, setClass(h1Node.openTag, 'hero-title'))
    : `<h1 class="hero-title">${esc(tEn(NAV_KEY[slug]))}</h1>`;
  const subNode = findOpenTagsRaw(origMain, 'p', (ot) => hasClass(ot, 'sub'))[0];
  const subHtml = subNode
    ? setOpenTag(subNode.outer, setClass(subNode.openTag, 'hero-sub'))
    : '';

  const chipsWrap = rawByClass(origMain, 'chips')[0];
  const chipTags: string[] = [];
  if (chipsWrap) {
    const chipNodes = rawByClass(chipsWrap.inner, 'chip');
    for (const ch of chipNodes.slice(0, 4)) {
      const k = getAttr(ch.openTag, 'data-i18n');
      const label = firstChildWithAttr(ch.inner, 'data-i18n');
      const key = k || (label ? getAttr(label.openTag, 'data-i18n') : null);
      if (key) chipTags.push(`<span class="pg-tag"><i></i><span data-i18n="${key}">${esc(tEn(key))}</span></span>`);
    }
  }
  const tagRow = chipTags.length ? `<div class="pg-tag-row">${chipTags.join('')}</div>` : '';

  const modeLinks = findOpenTagsRaw(origMain, 'a', (ot) => getAttr(ot, 'data-mode') !== null && hasClass(ot, 'mode'));
  const cards: { mode: string; href: string; st: ModeStyle; titleHtml: string }[] = [];
  const seenModes = new Set<string>();
  modeLinks.forEach((a) => {
    const mode = getAttr(a.openTag, 'data-mode') || 'solo';
    if (seenModes.has(mode)) return;
    seenModes.add(mode);
    const href = getAttr(a.openTag, 'href') || `/games/${slug}/?mode=${encodeURIComponent(mode)}`;
    const st = MODE_STYLES[mode] || MODE_STYLES.solo;
    const mt = rawByClass(a.inner, 'mt')[0];
    let k: string | null = null;
    let inner = '';
    if (mt && getAttr(mt.openTag, 'data-i18n') !== null) {
      k = getAttr(mt.openTag, 'data-i18n');
      inner = mt.inner.trim();
    } else {
      const label = mt ? firstChildWithAttr(mt.inner, 'data-i18n') : null;
      if (label) { k = getAttr(label.openTag, 'data-i18n'); inner = label.inner.trim(); }
    }
    const titleSpan = k
      ? `<span class="mc-name" data-i18n="${k}">${inner || esc(tEn(k))}</span>`
      : `<span class="mc-name">${esc(mt ? mt.inner.replace(/<[^>]+>/g, '').trim() : mode)}</span>`;
    cards.push({ mode, href, st, titleHtml: titleSpan });
  });

  let selIdx = cards.findIndex((c) => c.mode === 'solo');
  if (selIdx < 0) selIdx = 0;
  const sel = cards[selIdx] || { mode: 'solo', href: `/games/${slug}/?mode=solo`, st: MODE_STYLES.solo, titleHtml: esc(tEn(NAV_KEY[slug])) };

  const cardsHtml = cards.map((c, i) => `<a class="mode-card mode${i === selIdx ? ' is-selected' : ''}" href="${esc(c.href)}" data-mode="${esc(c.mode)}" data-color="${c.st.color}">
    <span class="mc-check">${ICO_CHECK_CIRCLE}</span>
    <span class="mc-stage ${c.st.stage}">${c.st.art}</span>
    <span class="mc-body">
      <span class="mc-title-row">${c.titleHtml}</span>
      <span class="mc-chip"><i style="background:${c.st.dot}"></i><span data-pg-text="${c.st.chip}" data-i18n-skip>${esc(tPgEn(c.st.chip))}</span></span>
    </span>
  </a>`).join('');

  const quickPlayHref = (cards.find((c) => c.mode === 'solo') || sel).href;

  // Leaderboard container (#rankRows filled by lobby.js renderRankRows -> .rank-row / .rank-empty)
  const rankRowsHtml = `<div id="rankRows" class="pg-rank-host" aria-live="polite"></div>`;

  // Friend room card: keep exact IDs + data-i18n hooks used by wireRoomPanel()
  const inputNode = rawById(origMain, 'roomInput');
  let roomInputHtml = `<input id="roomInput" type="text" maxlength="6" autocomplete="off" placeholder="6-character code" data-i18n-placeholder="md2.room_placeholder" class="code-input" />`;
  if (inputNode) {
    roomInputHtml = setOpenTag(inputNode.outer, setClass(inputNode.openTag, 'code-input'));
  }
  const createNode = rawById(origMain, 'createRoom');
  const joinNode = rawById(origMain, 'joinRoom');
  const createBtnHtml = createNode ? cleanRoomBtn(createNode.outer, 'btn-toy btn-sky') : '';
  const joinBtnHtml = joinNode ? cleanRoomBtn(joinNode.outer, 'btn-toy btn-white') : '';
  const errNode = rawById(origMain, 'roomErr');
  const errHtml = errNode ? setOpenTag(errNode.outer, setClass(errNode.openTag, 'pg-err')) : `<p class="pg-err" id="roomErr" aria-live="polite"></p>`;

  const rightCard = `<div class="join-card">
      <div class="card-h"><span class="ch-title" data-i18n="md2.room_panel_t">${esc(tEn('md2.room_panel_t'))}</span></div>
      <p class="pg-note" data-i18n="md2.room_panel_n">${esc(tEn('md2.room_panel_n'))}</p>
      <label class="pg-room-label" for="roomInput"><span data-i18n="md2.room_code_label">${esc(tEn('md2.room_code_label'))}</span></label>
      ${roomInputHtml}
      <div class="pg-room-btns">${createBtnHtml}${joinBtnHtml}</div>
      ${errHtml}
      <div class="pg-explore-links pg-explore-row">
        <a class="btn-toy btn-sun" href="/daily-mix/">${ICO_CAL_LG}${bi('md2.nav_daily')}</a>
        <a class="btn-toy btn-white" href="/stats/">${ICO_CHART}${bi('md2.nav_stats')}</a>
      </div>
    </div>`;

  const stepNodes = rawByClass(origMain, 'step', 'div');
  const stepsHtml = stepNodes.length ? `<div class="pg-subblock">
    <div class="pg-subblock-head"><h3 data-i18n="md2.how_title">${esc(tEn('md2.how_title'))}</h3></div>
    <div class="pg-steps-grid">
      ${stepNodes.slice(0, 4).map((sn, i) => {
        const tn = findOpenTagsRaw(sn.inner, 'b', () => true)[0];
        const bn = findOpenTagsRaw(sn.inner, 'span', (ot) => !hasClass(ot, 'sn'))[0] || tn;
        if (!tn || !bn) return '';
        const kt = getAttr(tn.openTag, 'data-i18n');
        const kb = getAttr(bn.openTag, 'data-i18n');
        const ta = kt ? ` data-i18n="${kt}"` : '';
        const ba = kb ? ` data-i18n="${kb}"` : '';
        return `<div class="pg-step"><span class="step-num">${i + 1}</span><h4${ta}>${tn.inner}</h4><p${ba}>${bn.inner}</p></div>`;
      }).join('')}
    </div>
  </div>` : '';

  const ladderTitle = rawByClass(origMain, 'ladder-title')[0];
  const tiersNode = rawByClass(origMain, 'tiers')[0];
  const ladderHtml = tiersNode ? `<div class="pg-ladder-card">
    <div class="pg-ladder-head">
      ${ladderTitle ? setClassKeepData(ladderTitle.outer, 'pg-lt') : `<b data-pg-text="hub_lb_h">${esc(tPgEn('hub_lb_h'))}</b>`}
    </div>
    <div class="tiers">${tiersNode.inner}</div>
  </div>` : '';

  const quickLinks = `<div class="pg-quick-links">
    <a href="/daily-mix/"><span class="ql-dot" style="background:#f59e0b"></span>${bi('md2.nav_daily')}</a>
    <a href="/rank/"><span class="ql-dot" style="background:#0074e0"></span>${bi('md2.nav_leaderboard')}</a>
    <a href="/stats/"><span class="ql-dot" style="background:#6d28d9"></span>${bi('md2.nav_stats')}</a>
  </div>`;

  return `<main class="pg-main" id="lobby-root" data-game="${slug}">
    <section class="zone zone-mint">
      <div class="zone-inner">
        <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Memory</a><span class="crumb-sep">/</span>${bi(NAV_KEY[slug])}</nav>
        <div class="hero-split">
          <div>
            <div class="eyebrow-pill"><span class="eyebrow-dot" style="background:#6d28d9"></span>${pgSpan('lobby_eyebrow')}</div>
            ${h1Html}
            ${subHtml}
            ${tagRow}
            <div class="btn-row" style="margin-top:24px">
              <a class="btn-toy btn-sky" href="${esc(quickPlayHref)}">${ICO_BOLT}${pgSpan('quick_play')}</a>
              <a class="btn-toy btn-white" href="#modes">${ICO_GRID}${pgSpan('all_modes')}</a>
            </div>
            ${quickLinks}
          </div>
          <div class="lobby-showcase">
            <div class="ls-float-a"><span class="live-dot"></span>${pgSpan('lobby_float_a')}</div>
            <div class="ls-main"><img src="/playground-assets/games/${slug}.svg" alt="${esc(tEn(NAV_KEY[slug]))}" /></div>
            <div class="ls-float-b" data-pg-text="free_noreg" data-i18n-skip>${esc(tPgEn('free_noreg'))}</div>
          </div>
        </div>
      </div>
    </section>

    <section class="zone zone-pink slant-top-r" id="modes">
      <div class="zone-inner">
        ${zoneHead('badge-pink', BADGE_SWORDS, pgSpan('choose_duel'), pgSpan('choose_duel_sub'), `<span class="count-chip">${pgSpan('all_modes')}</span>`)}
        <div class="mode-grid" id="modeGrid" style="--mc-cols:3">${cardsHtml}</div>
        <div class="start-bar">
          <div class="sb-left">
            <span class="sb-swatch" id="pgStartSwatch" style="background:${sel.st.color}"></span>
            <div><b id="pgStartName">${sel.titleHtml.replace(/^<span class="mc-name"[^>]*>|<\/span>$/g, '')}</b><span id="pgStartChip" data-pg-text="${sel.st.chip}" data-i18n-skip>${esc(tPgEn(sel.st.chip))}</span></div>
          </div>
          <a class="btn-toy btn-sky" id="pgLobbyStartBtn" href="${esc(sel.href)}" data-mode="${esc(sel.mode)}">${ICO_PLAY}${pgSpan('start_cta')}</a>
        </div>
      </div>
    </section>

    <section class="zone zone-ice slant-top-l">
      <div class="zone-inner">
        <div class="lobby-bottom-grid">
          <div class="lb-card">
            <div class="card-h"><span class="ch-title" data-i18n="md2.ladder_side_t">${esc(tEn('md2.ladder_side_t'))}</span></div>
            <p class="pg-note" data-i18n="md2.ladder_side_n">${esc(tEn('md2.ladder_side_n'))}</p>
            ${rankRowsHtml}
            <a class="btn-toy btn-white pg-board-cta" href="/rank/"><span data-i18n="md2.view_full_lb">${esc(tEn('md2.view_full_lb'))}</span></a>
          </div>
          ${rightCard}
        </div>
        ${stepsHtml}
        ${ladderHtml}
      </div>
    </section>
  </main>`;
}

function injectHead(out: string, includePortalCss: boolean): string {
  let headAdd = '<meta name="theme-color" content="#7ef5d8">';
  if (includePortalCss) headAdd += '<link rel="stylesheet" href="/css/playground-portal.css?v=pg1">';
  return out.replace('</head>', headAdd + '\n</head>');
}

function buildWrappedBody(html: string, bodyClass: string, mainHtml: string, legacyNodes: string[], playHref: string, isHome: boolean): string {
  let out = html;
  out = out.replace(/<body\b[^>]*>/i, `<body class="${bodyClass}">`);
  const bm = /<body\b[^>]*>/i.exec(out)!;
  const mainM = /<main\b[^>]*>/i.exec(out);
  if (!mainM) throw new Error('main not found in portal page');
  const doc = createDoc(out);
  const mainNode = doc.extractAt(mainM.index);

  let tailRaw = '';
  const afterMain = out.slice(mainNode.end, out.indexOf('</body>'));
  // Preserve original footer if present so initShell does not inject another one
  const fm = /<footer\b[^>]*class="[^"]*\bsite-footer\b[^"]*"[^>]*>/i.exec(afterMain);
  let footerHtml = pgFooter();
  if (fm) {
    const fNode = doc.extractAt(mainNode.end + fm.index);
    footerHtml = setOpenTag(fNode.outer, setClass(fNode.openTag, 'site-footer'));
    tailRaw = afterMain.slice(0, fm.index) + afterMain.slice(fNode.end - mainNode.end);
  } else {
    tailRaw = afterMain;
  }
  // Strip any stray lang-switcher containers from tailRaw scripts/markup (scripts don't carry markup)
  const legacyHtml = `<div class="pg-legacy-chrome" aria-hidden="true">${legacyNodes.map(stripOldLangSwitcher).join('\n')}</div>`;
  const insertHtml = pgNav(isHome, playHref) + '\n' + mainHtml + '\n' + footerHtml + '\n' + legacyHtml + '\n' + tailRaw;
  const bodyOpenEnd = out.indexOf('>', out.toLowerCase().indexOf('<body')) + 1;
  const bodyCloseStart = out.toLowerCase().lastIndexOf('</body>');
  out = out.slice(0, bodyOpenEnd) + '\n' + insertHtml + '\n' + out.slice(bodyCloseStart);

  let scripts = '<script src="/js/playground-shell.js?v=1" defer></script>';
  if (out.indexOf('lang-switcher.js') === -1) {
    scripts = '<script src="/i18n/lang-switcher.js?v=99" defer></script>\n' + scripts;
  }
  out = out.replace('</body>', scripts + '\n</body>');
  return injectHead(out, true);
}

function transformPortalBody(html: string, mode: 'home' | 'lobby' | 'hub', slug: Slug | null): string {
  const doc = createDoc(html);
  const bodyM = /<body\b[^>]*>/i.exec(html);
  if (!bodyM) throw new Error('body tag missing');
  const bodyOpen = doc.extractAt(bodyM.index);
  const parts = doc.topLevel(bodyOpen.openEnd, bodyOpen.closeStart);
  const legacy: string[] = [];
  for (const p of parts) {
    if (p.kind !== 'element' || !p.node) continue;
    const n = p.node;
    if (n.tag === 'aside' && getAttr(n.openTag, 'id') === 'sidebar') legacy.push(n.outer);
    else if (n.tag === 'div' && (hasClass(n.openTag, 'topbar') || getAttr(n.openTag, 'id') === 'overlay')) legacy.push(n.outer);
  }
  const origMainMatch = /<main\b[^>]*>/i.exec(html);
  let origMain = '';
  if (origMainMatch) origMain = doc.extractAt(origMainMatch.index).outer;

  if (mode === 'home') return buildWrappedBody(html, 'home-v2 pg-shell pg-home', buildHomeMain(), legacy, '/games/sequence-memory/lobby/', true);
  if (mode === 'lobby' && slug) return buildWrappedBody(html, 'home-v2 pg-shell pg-lobby', buildLobbyMain(slug, origMain), legacy, `/games/${slug}/lobby/`, false);

  // Hub (rank / stats): keep entire original <main> DOM and IDs, only add pg-hub-main class
  if (!origMainMatch) throw new Error('hub main missing');
  const mainNode = doc.extractAt(origMainMatch.index);
  const hubMain = setOpenTag(mainNode.outer, addClass(mainNode.openTag, 'pg-hub-main'));
  return buildWrappedBody(html, 'pg-shell pg-content pg-hub-page', hubMain, legacy, '/games/sequence-memory/lobby/', false);
}

function transformDailyMixHtml(html: string): string {
  if (html.includes('pg-dmix-page')) return html;
  const mainM = /<main\b[^>]*>/i.exec(html);
  if (!mainM) throw new Error('daily-mix main missing');
  const doc = createDoc(html);
  const mainNode = doc.extractAt(mainM.index);
  // Find header.top before main
  let replaceStart = mainM.index;
  const hRe = /<header\b[^>]*>/gi;
  let hm: RegExpExecArray | null;
  while ((hm = hRe.exec(html))) {
    if (hm.index >= mainM.index) break;
    if (hasClass(hm[0], 'top')) {
      const hn = doc.extractAt(hm.index);
      replaceStart = hn.start;
      break;
    }
  }
  const newMain = setOpenTag(mainNode.outer, addClass(mainNode.openTag, 'pg-hub-main', 'pg-dmix-main'));
  // Wrap inner in candy hero container? Style .pg-dmix-main directly as one hero card via CSS.
  const navHtml = pgNav(false, '/games/sequence-memory/lobby/');
  const between = html.slice(mainNode.end, html.indexOf('</body>'));
  // Keep only scripts from original tail (drop anything else; original tail is two <script> blocks)
  const scriptChunks: string[] = [];
  const sRe = /<script\b[^>]*>[\s\S]*?<\/script>/gi;
  let sm: RegExpExecArray | null;
  while ((sm = sRe.exec(between))) scriptChunks.push(sm[0]);

  const insertHtml = navHtml + '\n' + newMain + '\n' + pgFooter();
  let out = html.slice(0, replaceStart) + insertHtml + '\n' + scriptChunks.join('\n') + '\n' + html.slice(html.toLowerCase().lastIndexOf('</body>'));
  out = out.replace(/<body\b[^>]*>/i, '<body class="pg-shell pg-content pg-hub-page pg-dmix-page">');
  if (out.indexOf('playground-shell.js') === -1) {
    out = out.replace('</body>', '<script src="/js/playground-shell.js?v=1" defer></script>\n</body>');
  }
  return injectHead(out, true);
}

function transformGamePage(html: string): string {
  if (html.includes('pg-game-page')) return html;
  // Move the single original #lang-switcher out of hidden .topbar into a fixed candy header so lsw mounts once
  let out = html.replace(/<div id="lang-switcher"[^>]*>\s*<\/div>/gi, '');
  out = out.replace(/(<body\b[^>]*>)/i, (m) => m + '\n<header class="pg-lsw-hdr"><div id="lang-switcher"></div></header>');
  out = out.replace(/<body\b([^>]*)\bclass="([^"]*)"([^>]*)>/i, (full, a, cls, b) => `<body${a}class="${(cls + ' pg-game-page').trim()}"${b}>`);
  if (!/body\b[^>]*class="[^"]*pg-game-page/.test(out)) {
    out = out.replace(/<body\b([^>]*)>/i, '<body$1 class="pg-game-page">');
  }
  out = out.replace('</head>', '<link rel="stylesheet" href="/css/playground-game.css?v=pg1">\n</head>');
  return out;
}

interface HtmlCtxLike { filename?: string }

export function playgroundHtmlTransform(html: string, relFilename: string, _ctx?: HtmlCtxLike): string {
  const clean = '/' + relFilename.replace(/\\/g, '/').replace(/^\/+/, '');
  const slugRe = '(sequence-memory|number-recall|chimp-test|emoji-ghost|color-recall|word-recall|card-match)';
  const mLobby = clean.match(new RegExp('^/games/' + slugRe + '/lobby/index\\.html$'));
  if (mLobby) return transformPortalBody(html, 'lobby', mLobby[1] as Slug);
  const mGame = clean.match(new RegExp('^/games/' + slugRe + '/index\\.html$'));
  if (mGame) return transformGamePage(html);
  if (clean === '/index.html') return transformPortalBody(html, 'home', null);
  if (clean === '/rank/index.html' || clean === '/stats/index.html') return transformPortalBody(html, 'hub', null);
  return html;
}

export function playgroundShell() {
  return {
    name: 'playground-shell',
    transformIndexHtml: {
      order: 'post' as const,
      handler(html: string, ctx: { filename: string }) {
        const clean = (ctx?.filename || '').replace(/\\/g, '/');
        const rootIdx = clean.lastIndexOf('/pg-memory/');
        let rel: string;
        if (rootIdx >= 0) rel = '/' + clean.slice(rootIdx + '/pg-memory/'.length);
        else if (clean.endsWith('/index.html')) {
          if (clean.endsWith('/rank/index.html')) rel = '/rank/index.html';
          else if (clean.endsWith('/stats/index.html')) rel = '/stats/index.html';
          else rel = '/index.html';
        } else return html;
        return playgroundHtmlTransform(html, rel, { filename: clean });
      },
    },
    closeBundle() {
      const p = resolve(process.cwd(), 'dist/daily-mix/index.html');
      if (existsSync(p)) {
        const src = readFileSync(p, 'utf8');
        writeFileSync(p, transformDailyMixHtml(src), 'utf8');
        console.log('[playground-shell] transformed dist/daily-mix/index.html');
      }
    },
  };
}
