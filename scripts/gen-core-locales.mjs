#!/usr/bin/env node
/**
 * gen-core-locales.mjs — 核心页多语言化生成器（2026-12-19，第二步）
 * ════════════════════════════════════════════════════════════════════════
 * 目标：把 14 个核心页从「?lang=xx + 英文 canonical」升级为真正的
 *       /<lang>/… 路径本地化页（zh / ja / de / es / fr），并把英文源页的
 *       hreflang 环统一改成路径互链。
 *
 * 输入（必须已构建）：
 *   dist/index.html, dist/battle.html, dist/games/knowledge-duel/lobby/index.html
 *     —— Vite 产物，asset 路径已带 hash，绝不能在 public/ 里手抄
 *   dist/{train.html, daily/, me/, about/, contact/, privacy/, terms/,
 *         how-to-play/, blog/memory-training-games/}
 *     —— public/ 原样复制产物（MEM-REBOOT Wave 3：quiz/index.html 已移除）
 *   public/i18n/<lang>.json（6 语言字典，含 seo.* / daily.* / howto.* / quizidx.* 等新键）
 *   data/quiz-topic-l10n.json（172 个题库主题的六语短标题，供 data-quiz-label 节点用）
 *
 * 输出：
 *   dist/<lang>/<同名路径>（5 语言 × 14 页 = 70 个本地化页面）
 *
 * 每个本地化页做这些事：
 *   1. <html lang> 换成本地语言（zh → zh-CN）
 *   2. <title> / meta description / og:* / twitter:* 用对应语言字典预渲染
 *   3. canonical + og:url 指向自身 /<lang>/…；og:locale 补齐
 *   4. hreflang 七行环：en / de / es / fr / zh-CN / ja / x-default（路径互链）
 *   5. manifest.<lang>.webmanifest
 *   6. JSON-LD（首页 VideoGame / 会员页 WebPage）本地化 + inLanguage
 *   7. 所有 [data-i18n] / [data-i18n-html] / [data-i18n-static] /
 *      [data-i18n-placeholder] / [data-i18n-title] / [data-i18n-aria-label] /
 *      [data-i18n-alt] / [data-i18n-content] / meta[data-i18n] 用字典预渲染
 *      （运行时 i18n.js 仍会再套一遍同样的字典，结果一致；静态 HTML 直出
 *       让搜索引擎不执行 JS 也能看到本地语言内容）
 *   8. 站内链接改写成 /<lang>/…（只改已有本地化产物的路径；其余保持英文）
 *   9. [data-quiz-label="slug"] 的题库 chip 文案用 quiz-topic-l10n.json 预渲染
 *      （历史兼容；Wave 3 核心页不再含题库 chip）；缺翻译直接报错。
 *
 * 幂等：每次构建重算覆盖 dist/<lang>/…；源码页只读不改。
 * 英文源页自己的 hreflang 环由 scripts 外部一次性维护（已在本仓库改好）。
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const distDir = join(root, 'dist');
const i18nDir = join(root, 'public', 'i18n');
const topicL10nPath = join(root, 'data', 'quiz-topic-l10n.json');

const ORIGIN = 'https://memory.duelfolk.com';

/** 语言槽：code = 路径前缀 / 字典文件名；htmlLang = <html lang>；ogLocale */
const LOCALES = [
  { code: 'zh', htmlLang: 'zh-CN', ogLocale: 'zh_CN' },
  { code: 'ja', htmlLang: 'ja', ogLocale: 'ja_JP' },
  { code: 'de', htmlLang: 'de', ogLocale: 'de_DE' },
  { code: 'es', htmlLang: 'es', ogLocale: 'es_ES' },
  { code: 'fr', htmlLang: 'fr', ogLocale: 'fr_FR' },
];

/** hreflang 环顺序（与 quiz 本地化页一致：en, de, es, fr, zh-CN, ja, x-default） */
const HL_RING = [
  ['en', ''],
  ['de', '/de'],
  ['es', '/es'],
  ['fr', '/fr'],
  ['zh-CN', '/zh'],
  ['ja', '/ja'],
];

/**
 * 12 个核心页配置（MEM-REBOOT Wave 3：移除 quiz 索引页 /quiz/）。
 * out   = dist 内相对路径（英文源）
 * path  = 英文 URL 路径（canonical / hreflang 用）
 * head  = 各 head 文案对应的字典键（必须 6 语言都存在）
 */
const PAGES = [
  {
    out: 'index.html', path: '/',
    head: { title: 'seo.home.title', desc: 'seo.home.desc', ogTitle: 'seo.home.title', ogDesc: 'seo.home.desc', twTitle: 'seo.home.title', twDesc: 'seo.home.desc' },
    jsonld: 'videoGame',
  },
  {
    out: 'battle.html', path: '/battle',
    head: { title: 'seo.battle.title', desc: 'seo.battle.desc', ogTitle: 'seo.battle.title', ogDesc: 'seo.battle.desc', twTitle: 'seo.battle.title', twDesc: 'seo.battle.desc' },
  },
  {
    out: 'daily/index.html', path: '/daily/',
    head: { title: 'seo.daily.title', desc: 'seo.daily.desc', ogTitle: 'seo.daily.title', ogDesc: 'seo.daily.og_desc', twTitle: 'seo.daily.title', twDesc: 'seo.daily.tw_desc' },
  },
  {
    out: 'me/index.html', path: '/me/',
    head: { title: 'me.title', desc: 'me.meta_desc', ogTitle: 'me.title', ogDesc: 'me.meta_desc', twTitle: 'me.title', twDesc: 'me.meta_desc' },
    jsonld: 'me',
  },
  {
    out: 'about/index.html', path: '/about/',
    head: { title: 'about.title', desc: 'about.meta_desc', ogTitle: 'about.title', ogDesc: 'about.meta_desc', twTitle: 'about.title', twDesc: 'about.meta_desc' },
  },
  {
    out: 'contact/index.html', path: '/contact/',
    head: { title: 'contact.title', desc: 'contact.meta_desc', ogTitle: 'contact.title', ogDesc: 'contact.meta_desc', twTitle: 'contact.title', twDesc: 'contact.meta_desc' },
  },
  {
    out: 'privacy/index.html', path: '/privacy/',
    head: {
      title: 'title.auto.hc_隐私政策MemoryDuel_88576',
      desc: 'meta.auto.hc_MemoryDuel隐私政策了解我_81684',
      ogTitle: 'title.auto.hc_隐私政策MemoryDuel_88576',
      ogDesc: 'meta.auto.hc_MemoryDuel隐私政策了解我_81684',
      twTitle: 'title.auto.hc_隐私政策MemoryDuel_88576',
      twDesc: 'meta.auto.hc_MemoryDuel隐私政策了解我_81684',
    },
  },
  {
    out: 'terms/index.html', path: '/terms/',
    head: {
      title: 'title.auto.hc_服务条款MemoryDuel知识对_34002',
      desc: 'meta.auto.hc_MemoryDuel知识对战的服务条_46680',
      ogTitle: 'title.auto.hc_服务条款MemoryDuel知识对_34002',
      ogDesc: 'meta.auto.hc_MemoryDuel知识对战的服务条_46680',
      twTitle: 'title.auto.hc_服务条款MemoryDuel知识对_34002',
      twDesc: 'meta.auto.hc_MemoryDuel知识对战的服务条_46680',
    },
  },
  {
    out: 'how-to-play/index.html', path: '/how-to-play/',
    head: { title: 'seo.howto.title', desc: 'seo.howto.desc', ogTitle: 'seo.howto.title', ogDesc: 'seo.howto.desc', twTitle: 'seo.howto.title', twDesc: 'seo.howto.desc' },
  },
  {
    out: 'rank/index.html', path: '/rank/',
    head: { title: 'md2.rank_page_title', desc: 'md2.rank_page_sub', ogTitle: 'md2.rank_page_title', ogDesc: 'md2.rank_page_sub', twTitle: 'md2.rank_page_title', twDesc: 'md2.rank_page_sub' },
  },
  {
    out: 'stats/index.html', path: '/stats/',
    head: { title: 'md2.stats_title', desc: 'md2.stats_sub', ogTitle: 'md2.stats_title', ogDesc: 'md2.stats_sub', twTitle: 'md2.stats_title', twDesc: 'md2.stats_sub' },
  },
  {
    out: 'blog/memory-training-games/index.html', path: '/blog/memory-training-games/',
    head: { title: 'seo.blog.title', desc: 'seo.blog.desc', ogTitle: 'seo.blog.title', ogDesc: 'seo.blog.desc', twTitle: 'seo.blog.title', twDesc: 'seo.blog.desc' },
  },
  {
    out: 'games/sequence-memory/index.html', path: '/games/sequence-memory/',
    head: { title: 'md2.game_sequence_name', desc: 'md2.sm_sub', ogTitle: 'md2.game_sequence_name', ogDesc: 'md2.sm_sub', twTitle: 'md2.game_sequence_name', twDesc: 'md2.sm_sub' },
  },
  {
    out: 'games/sequence-memory/lobby/index.html', path: '/games/sequence-memory/lobby/',
    head: { title: 'md2.sm_lobby_title', desc: 'md2.sm_sub', ogTitle: 'md2.sm_lobby_title', ogDesc: 'md2.sm_sub', twTitle: 'md2.sm_lobby_title', twDesc: 'md2.sm_sub' },
  },
  {
    out: 'games/number-recall/index.html', path: '/games/number-recall/',
    head: { title: 'md2.game_number_name', desc: 'md2.nr_sub', ogTitle: 'md2.game_number_name', ogDesc: 'md2.nr_sub', twTitle: 'md2.game_number_name', twDesc: 'md2.nr_sub' },
  },
  {
    out: 'games/number-recall/lobby/index.html', path: '/games/number-recall/lobby/',
    head: { title: 'md2.nr_lobby_title', desc: 'md2.nr_sub', ogTitle: 'md2.nr_lobby_title', ogDesc: 'md2.nr_sub', twTitle: 'md2.nr_lobby_title', twDesc: 'md2.nr_sub' },
  },
  {
    out: 'games/chimp-test/index.html', path: '/games/chimp-test/',
    head: { title: 'md2.game_chimp_name', desc: 'md2.ct_sub', ogTitle: 'md2.game_chimp_name', ogDesc: 'md2.ct_sub', twTitle: 'md2.game_chimp_name', twDesc: 'md2.ct_sub' },
  },
  {
    out: 'games/chimp-test/lobby/index.html', path: '/games/chimp-test/lobby/',
    head: { title: 'md2.ct_lobby_title', desc: 'md2.ct_sub', ogTitle: 'md2.ct_lobby_title', ogDesc: 'md2.ct_sub', twTitle: 'md2.ct_lobby_title', twDesc: 'md2.ct_sub' },
  },
  {
    out: 'games/emoji-ghost/index.html', path: '/games/emoji-ghost/',
    head: { title: 'md2.game_emoji_name', desc: 'md2.eg_sub', ogTitle: 'md2.game_emoji_name', ogDesc: 'md2.eg_sub', twTitle: 'md2.game_emoji_name', twDesc: 'md2.eg_sub' },
  },
  {
    out: 'games/emoji-ghost/lobby/index.html', path: '/games/emoji-ghost/lobby/',
    head: { title: 'md2.eg_lobby_title', desc: 'md2.eg_sub', ogTitle: 'md2.eg_lobby_title', ogDesc: 'md2.eg_sub', twTitle: 'md2.eg_lobby_title', twDesc: 'md2.eg_sub' },
  },
  {
    out: 'games/color-recall/index.html', path: '/games/color-recall/',
    head: { title: 'md2.game_color_name', desc: 'md2.cr_sub', ogTitle: 'md2.game_color_name', ogDesc: 'md2.cr_sub', twTitle: 'md2.game_color_name', twDesc: 'md2.cr_sub' },
  },
  {
    out: 'games/color-recall/lobby/index.html', path: '/games/color-recall/lobby/',
    head: { title: 'md2.cr_lobby_title', desc: 'md2.cr_sub', ogTitle: 'md2.cr_lobby_title', ogDesc: 'md2.cr_sub', twTitle: 'md2.cr_lobby_title', twDesc: 'md2.cr_sub' },
  },
  {
    out: 'games/word-recall/index.html', path: '/games/word-recall/',
    head: { title: 'md2.game_word_name', desc: 'md2.wr_sub', ogTitle: 'md2.game_word_name', ogDesc: 'md2.wr_sub', twTitle: 'md2.game_word_name', twDesc: 'md2.wr_sub' },
  },
  {
    out: 'games/word-recall/lobby/index.html', path: '/games/word-recall/lobby/',
    head: { title: 'md2.wr_lobby_title', desc: 'md2.wr_sub', ogTitle: 'md2.wr_lobby_title', ogDesc: 'md2.wr_sub', twTitle: 'md2.wr_lobby_title', twDesc: 'md2.wr_sub' },
  },
  {
    out: 'games/card-match/index.html', path: '/games/card-match/',
    head: { title: 'md2.game_card_name', desc: 'md2.cm_sub', ogTitle: 'md2.game_card_name', ogDesc: 'md2.cm_sub', twTitle: 'md2.game_card_name', twDesc: 'md2.cm_sub' },
  },
  {
    out: 'games/card-match/lobby/index.html', path: '/games/card-match/lobby/',
    head: { title: 'md2.cm_lobby_title', desc: 'md2.cm_sub', ogTitle: 'md2.cm_lobby_title', ogDesc: 'md2.cm_sub', twTitle: 'md2.cm_lobby_title', twDesc: 'md2.cm_sub' },
  },
  {
    out: 'play/index.html', path: '/play/',
    head: { title: 'playpage.h1', desc: 'playpage.lead', ogTitle: 'playpage.h1', ogDesc: 'playpage.lead', twTitle: 'playpage.h1', twDesc: 'playpage.lead' },
  },
  {
    out: 'daily-mix/index.html', path: '/daily-mix/',
    head: { title: 'md2.mode_daily_t', desc: 'md2.mode_daily_d', ogTitle: 'md2.mode_daily_t', ogDesc: 'md2.mode_daily_d', twTitle: 'md2.mode_daily_t', twDesc: 'md2.mode_daily_d' },
  },
  /* MD2-21：/leaderboard/ 此前没有本地化页，切语言在 ?lang= 热切换与路径间不一致；
     源码页已补 7 行 hreflang 环，这里生成 /<lang>/leaderboard/（仍保留源码的 noindex,follow）。 */
  {
    out: 'leaderboard/index.html', path: '/leaderboard/',
    head: { title: 'leaderboard.page_title', desc: 'leaderboard.meta_desc', ogTitle: 'leaderboard.page_title', ogDesc: 'leaderboard.meta_desc', twTitle: 'leaderboard.page_title', twDesc: 'leaderboard.meta_desc' },
    jsonld: 'webpage',
  },
  /* MD2-20：/games/ 此前是 404；新增 200 的七款游戏总目录页（站内零 301，不做跳转）。 */
  {
    out: 'games/index.html', path: '/games/',
    head: { title: 'gamespage.title', desc: 'gamespage.desc', ogTitle: 'gamespage.title', ogDesc: 'gamespage.desc', twTitle: 'gamespage.title', twDesc: 'gamespage.desc' },
    jsonld: 'webpage',
  },
];

/** 站内路径 → 本地化后的路径（不含语言前缀） */
const LINK_MAP = {
  '/': '/',
  '/battle': '/battle',
  '/battle.html': '/battle',
  '/daily': '/daily/',
  '/daily/': '/daily/',
  '/me': '/me/',
  '/me/': '/me/',
  '/about': '/about/',
  '/about/': '/about/',
  '/contact': '/contact/',
  '/contact/': '/contact/',
  '/privacy': '/privacy/',
  '/privacy/': '/privacy/',
  '/terms': '/terms/',
  '/terms/': '/terms/',
  '/how-to-play': '/how-to-play/',
  '/how-to-play/': '/how-to-play/',
  '/blog/memory-training-games': '/blog/memory-training-games/',
  '/rank': '/rank/',
  '/rank/': '/rank/',
  '/stats': '/stats/',
  '/stats/': '/stats/',
  '/play': '/play/',
  '/play/': '/play/',
  '/daily-mix': '/daily-mix/',
  '/daily-mix/': '/daily-mix/',
  /* MD2-20 / MD2-21：/games/ 总目录与 /leaderboard/ 也已有本地化页 */
  '/games': '/games/',
  '/games/': '/games/',
  '/leaderboard': '/leaderboard/',
  '/leaderboard/': '/leaderboard/',
  '/blog/memory-training-games/': '/blog/memory-training-games/',
  '/games/sequence-memory': '/games/sequence-memory/',
  '/games/sequence-memory/': '/games/sequence-memory/',
  '/games/sequence-memory/lobby': '/games/sequence-memory/lobby/',
  '/games/sequence-memory/lobby/': '/games/sequence-memory/lobby/',
  '/games/number-recall': '/games/number-recall/',
  '/games/number-recall/': '/games/number-recall/',
  '/games/number-recall/lobby': '/games/number-recall/lobby/',
  '/games/number-recall/lobby/': '/games/number-recall/lobby/',
  '/games/chimp-test': '/games/chimp-test/',
  '/games/chimp-test/': '/games/chimp-test/',
  '/games/chimp-test/lobby': '/games/chimp-test/lobby/',
  '/games/chimp-test/lobby/': '/games/chimp-test/lobby/',
  '/games/emoji-ghost': '/games/emoji-ghost/',
  '/games/emoji-ghost/': '/games/emoji-ghost/',
  '/games/emoji-ghost/lobby': '/games/emoji-ghost/lobby/',
  '/games/emoji-ghost/lobby/': '/games/emoji-ghost/lobby/',
  '/games/color-recall': '/games/color-recall/',
  '/games/color-recall/': '/games/color-recall/',
  '/games/color-recall/lobby': '/games/color-recall/lobby/',
  '/games/color-recall/lobby/': '/games/color-recall/lobby/',
  '/games/word-recall': '/games/word-recall/',
  '/games/word-recall/': '/games/word-recall/',
  '/games/word-recall/lobby': '/games/word-recall/lobby/',
  '/games/word-recall/lobby/': '/games/word-recall/lobby/',
  '/games/card-match': '/games/card-match/',
  '/games/card-match/': '/games/card-match/',
  '/games/card-match/lobby': '/games/card-match/lobby/',
  '/games/card-match/lobby/': '/games/card-match/lobby/',
};

/* ────────────────────────── 通用工具 ────────────────────────── */

function getPath(obj, key) {
  if (obj == null) return undefined;
  const parts = String(key).split('.');
  let cur = obj;
  for (const p of parts) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = cur[p];
  }
  return cur;
}

function interp(str, vars) {
  if (!vars) return String(str);
  return String(str).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

const escText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** 属性值里已转义的实体先还原，再交给 localizePath / escAttr（避免 &amp;amp; 双转义） */
const decodeEntities = (s) => String(s).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** 把值写进 tag 字符串中的某个属性（不存在/替换） */
function setAttrOnTag(rawTag, attrName, value, mode = 'replace') {
  const re = new RegExp('(\\b' + attrName + '\\s*=\\s*)("[^"]*"|\'[^\']*\'|[^\\s>]+)');
  if (re.test(rawTag)) {
    return rawTag.replace(re, (m, pre) => pre + '"' + escAttr(value) + '"');
  }
  if (mode === 'add') {
    return rawTag.replace(/\s*\/?\s*>$/, ' ' + attrName + '="' + escAttr(value) + '" />');
  }
  return rawTag;
}

/** 解析开标签的原始属性（保留 raw 便于原样重建未修改的属性） */
function parseOpenTag(raw) {
  const m = /^<([a-zA-Z][\w:-]*)([\s\S]*?)(\/?)>$/.exec(raw);
  if (!m) return null;
  const name = m[1].toLowerCase();
  const attrStr = m[2];
  const selfClose = m[3] === '/';
  const attrs = [];
  let i = 0;
  while (i < attrStr.length) {
    while (i < attrStr.length && /\s/.test(attrStr[i])) i++;
    if (i >= attrStr.length) break;
    const start = i;
    while (i < attrStr.length && !/[\s=]/.test(attrStr[i])) i++;
    const aname = attrStr.slice(start, i);
    let j = i;
    while (j < attrStr.length && /\s/.test(attrStr[j])) j++;
    let val = null;
    let rawAttr;
    if (attrStr[j] === '=') {
      j++;
      while (j < attrStr.length && /\s/.test(attrStr[j])) j++;
      if (attrStr[j] === '"' || attrStr[j] === "'") {
        const q = attrStr[j];
        const vstart = j + 1;
        let k = vstart;
        while (k < attrStr.length && attrStr[k] !== q) k++;
        val = attrStr.slice(vstart, k);
        i = k + 1;
      } else {
        const k0 = j;
        while (j < attrStr.length && !/\s/.test(attrStr[j])) j++;
        val = attrStr.slice(k0, j);
        i = j;
      }
      rawAttr = attrStr.slice(start, i);
    } else {
      rawAttr = attrStr.slice(start, i);
    }
    attrs.push({ name: aname.toLowerCase(), value: val, raw: rawAttr });
  }
  return { name, attrs, selfClose };
}

function attrOf(parsed, name) {
  const a = parsed.attrs.find((x) => x.name === name);
  return a ? a.value : null;
}

function serializeOpenTag(parsed) {
  return '<' + parsed.name + parsed.attrs.map((a) => ' ' + a.raw).join('') + (parsed.selfClose ? ' />' : '>') + '';
}

function setParsedAttr(parsed, name, value) {
  const a = parsed.attrs.find((x) => x.name === name);
  if (a) {
    a.value = value;
    a.raw = a.name + '="' + escAttr(value) + '"';
    return true;
  }
  parsed.attrs.push({ name, value, raw: name + '="' + escAttr(value) + '"' });
  return false;
}

/* ────────────────────────── HTML 轻量 tokenizer ────────────────────────── */

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);

function tokenize(html) {
  const toks = [];
  let i = 0;
  const n = html.length;
  while (i < n) {
    if (html.startsWith('<!--', i)) {
      const e = html.indexOf('-->', i + 4);
      const end = e < 0 ? n : e + 3;
      toks.push({ type: 'comment', start: i, end });
      i = end;
      continue;
    }
    if (html[i] === '<') {
      const nx = html[i + 1] || '';
      if (nx === '!' || nx === '?') {
        const e = html.indexOf('>', i);
        const end = e < 0 ? n : e + 1;
        toks.push({ type: 'decl', start: i, end });
        i = end;
        continue;
      }
      if (nx === '/') {
        const m = /^<\/([a-zA-Z][\w:-]*)[^>]*>/.exec(html.slice(i));
        if (m) {
          const raw = m[0];
          toks.push({ type: 'close', name: m[1].toLowerCase(), raw, start: i, end: i + raw.length });
          i += raw.length;
          continue;
        }
      } else if (/[a-zA-Z]/.test(nx)) {
        let j = i + 1;
        let q = null;
        while (j < n) {
          const c = html[j];
          if (q) {
            if (c === q) q = null;
          } else if (c === '"' || c === "'") {
            q = c;
          } else if (c === '>') {
            break;
          }
          j++;
        }
        const raw = html.slice(i, j + 1);
        const name = /^<([a-zA-Z][\w:-]*)/.exec(raw)[1].toLowerCase();
        const selfClose = /\/>$/.test(raw) || VOID.has(name);
        toks.push({ type: 'open', name, raw, start: i, end: j + 1, selfClose });
        i = j + 1;
        if (!selfClose && (name === 'script' || name === 'style')) {
          const re = new RegExp('</' + name + '\\s*>', 'i');
          const mm = re.exec(html.slice(i));
          const end = mm ? i + mm.index : n;
          if (end > i) toks.push({ type: 'raw', name, start: i, end });
          i = end;
          continue;
        }
        continue;
      }
    }
    let j = html.indexOf('<', i);
    if (j < 0) j = n;
    if (j === i) j = i + 1;
    toks.push({ type: 'text', start: i, end: j });
    i = j;
  }
  return toks;
}

/** open token 下标 → 对应 close token 下标（容错；找不到为 -1） */
function buildMatchMap(toks) {
  const map = new Map();
  const stack = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.type === 'open' && !t.selfClose) {
      stack.push(i);
    } else if (t.type === 'close') {
      let idx = -1;
      for (let u = stack.length - 1; u >= 0; u--) {
        if (toks[stack[u]].name === t.name) {
          idx = u;
          break;
        }
      }
      if (idx >= 0) {
        const openIdx = stack[idx];
        map.set(openIdx, i);
        stack.length = idx;
      }
    }
  }
  return map;
}

/* ────────────────────────── 链接本地化 ────────────────────────── */

function localizePath(href, code) {
  if (!href || href[0] !== '/' || href.startsWith('//')) return null;
  const m = /^([^?#]*)([?#].*)?$/.exec(href);
  const p = m[1] || '/';
  const rest = m[2] || '';
  // 已带语言前缀的链接不再动
  if (/^\/(zh|ja|de|es|fr|en)(\/|$)/.test(p)) return null;
  if (p === '/') return '/' + code + '/' + rest;
  if (Object.prototype.hasOwnProperty.call(LINK_MAP, p)) {
    return '/' + code + (LINK_MAP[p] === '/' ? '' : LINK_MAP[p]) + rest;
  }
  return null;
}

/* ────────────────────────── head 变换 ────────────────────────── */

function transformHead(html, page, locale, dict, missing) {
  const headEnd = html.indexOf('</head>');
  if (headEnd < 0) throw new Error('no </head> in ' + page.out);
  let head = html.slice(0, headEnd);
  const rest = html.slice(headEnd);

  const d = (key) => {
    if (!key) return null;
    const v = getPath(dict, key);
    if (v == null || typeof v !== 'string') {
      missing.add(page.out + ' :: ' + key);
      return null;
    }
    return v;
  };

  const locUrl = ORIGIN + '/' + locale.code + (page.path === '/' ? '/' : page.path);

  // 1. <html lang>
  head = head.replace(/(<html\b[^>]*?\blang=")([^"]*)(")/i, (m, a, b, c) => a + locale.htmlLang + c);

  // 2. <title>
  const titleVal = d(page.head.title);
  if (titleVal != null) {
    head = head.replace(/<title\b[^>]*>[\s\S]*?<\/title>/i, (m) => {
      const open = /^<title\b[^>]*>/i.exec(m)[0];
      return open + escText(titleVal) + '</title>';
    });
  }

  // 3. meta 标签（description / og:* / twitter:*）
  head = head.replace(/<meta\b[^>]*>/gi, (tag) => {
    const p = parseOpenTag(tag);
    if (!p) return tag;
    const name = (attrOf(p, 'name') || '').toLowerCase();
    const prop = (attrOf(p, 'property') || '').toLowerCase();
    let val = null;
    if (name === 'description') val = d(page.head.desc);
    else if (prop === 'og:title') val = d(page.head.ogTitle);
    else if (prop === 'og:description') val = d(page.head.ogDesc);
    else if (prop === 'og:url') val = locUrl;
    else if (name === 'twitter:title') val = d(page.head.twTitle || page.head.ogTitle);
    else if (name === 'twitter:description') val = d(page.head.twDesc || page.head.ogDesc);
    else if (prop === 'og:locale') val = locale.ogLocale;
    if (val == null) return tag;
    return setAttrOnTag(tag, 'content', val);
  });

  // 4. canonical + hreflang 环
  let canonicalTag = null;
  head = head.replace(/<link\b[^>]*\brel=["']canonical["'][^>]*>/i, (tag) => {
    canonicalTag = setAttrOnTag(tag, 'href', locUrl);
    return canonicalTag;
  });
  if (!canonicalTag) throw new Error('no canonical in ' + page.out);

  // 去掉旧 hreflang（含相关注释）
  head = head.replace(/[ \t]*<!--(?:(?!-->).)*hreflang(?:(?!-->).)*-->[ \t]*\r?\n?/gi, '');
  head = head.replace(/[ \t]*<link\b[^>]*\brel=["']alternate["'][^>]*\bhreflang=["'][^"']*["'][^>]*\/?>[ \t]*\r?\n?/gi, '');

  const ringLines = HL_RING.map(
    ([hl, prefix]) => '  <link rel="alternate" hreflang="' + hl + '" href="' + ORIGIN + prefix + (page.path === '/' ? '/' : page.path) + '">',
  );
  ringLines.push('  <link rel="alternate" hreflang="x-default" href="' + ORIGIN + page.path + '">');
  head = head.replace(canonicalTag, canonicalTag + '\n' + ringLines.join('\n'));

  // 5. manifest
  head = head.replace(/href="\/manifest\.(?:en|zh|ja|de|es|fr|web)?\.?webmanifest"/g, 'href="/manifest.' + locale.code + '.webmanifest"');

  // 6. og:locale（没有 og:url 的页面如 blog 也补一条，紧跟在 canonical 后不合适；放在</head>前）
  if (!/property=["']og:locale["']/i.test(head)) {
    const ogUrl = /<meta\b[^>]*\bproperty=["']og:url["'][^>]*>/.exec(head);
    if (ogUrl) {
      head = head.replace(ogUrl[0], ogUrl[0] + '\n  <meta property="og:locale" content="' + locale.ogLocale + '">');
    }
  }

  // 7. JSON-LD
  head = head.replace(/(<script\b[^>]*type=["']application\/ld\+json["'][^>]*>)([\s\S]*?)(<\/script>)/gi, (m, open, body, close) => {
    try {
      const obj = JSON.parse(body);
      if (page.jsonld === 'videoGame') {
        obj.url = locUrl;
        obj.inLanguage = locale.htmlLang;
        const desc = d('seo.home.desc');
        if (desc) obj.description = desc;
      } else if (page.jsonld === 'me') {
        obj.url = locUrl;
        obj.inLanguage = locale.htmlLang;
        const name = d('me.title');
        if (name) obj.name = name.split(' · ')[0];
        const desc = d('me.meta_desc');
        if (desc) obj.description = desc;
      } else if (page.jsonld === 'webpage') {
        /* MD2-20 / MD2-25：WebPage / CollectionPage 型 JSON-LD 的 name/description/url/inLanguage
           跟随页面 head 字典键（leaderboard、/games/ 目录页）。 */
        obj.url = locUrl;
        obj.inLanguage = locale.htmlLang;
        const name = d(page.head.title);
        if (name) obj.name = name;
        const desc = d(page.head.desc);
        if (desc) obj.description = desc;
      }
      return open + '\n' + JSON.stringify(obj, null, 2).replace(/\n/g, '\n  ') + '\n  ' + close;
    } catch (e) {
      return m;
    }
  });

  return head + rest;
}

/* ────────────────────────── 正文/属性 i18n 预渲染 ────────────────────────── */

function transformBody(html, page, locale, dict, missing, topicL10n) {
  const toks = tokenize(html);
  const matchMap = buildMatchMap(toks);

  const getVal = (key, vars) => {
    const v = getPath(dict, key);
    if (v == null || typeof v !== 'string') {
      missing.add(page.out + ' :: ' + key);
      return null;
    }
    return interp(v, vars);
  };

  const edits = [];
  for (let ti = 0; ti < toks.length; ti++) {
    const t = toks[ti];
    if (t.type !== 'open') continue;
    const p = parseOpenTag(t.raw);
    if (!p) continue;
    if (p.name === 'meta' || p.name === 'title') continue; // head 已处理

    let vars = null;
    const varsRaw = attrOf(p, 'data-i18n-vars');
    if (varsRaw) {
      try {
        vars = JSON.parse(varsRaw.replace(/&quot;/g, '"').replace(/&#39;/g, "'"));
      } catch (e) {
        vars = null;
      }
    }

    let changed = false;
    let innerText = null; // 最终替换 inner 的字符串
    let innerHtml = null; // 原始 HTML 片段（data-i18n-html）

    // 属性型
    const attrTargets = [
      ['data-i18n-placeholder', 'placeholder'],
      ['data-i18n-aria-label', 'aria-label'],
      ['data-i18n-alt', 'alt'],
      ['data-i18n-content', 'content'],
    ];
    for (const [attr, target] of attrTargets) {
      const k = attrOf(p, attr);
      if (!k) continue;
      const v = getVal(k, vars);
      if (v != null) {
        setParsedAttr(p, target, v);
        changed = true;
      }
    }

    // title 属性（非 <title> 元素）
    const kTitle = attrOf(p, 'data-i18n-title');
    if (kTitle) {
      const v = getVal(kTitle, vars);
      if (v != null) {
        setParsedAttr(p, 'title', v);
        changed = true;
      }
    }

    // inner 型
    const kI18n = attrOf(p, 'data-i18n');
    const kStatic = attrOf(p, 'data-i18n-static');
    const kHtml = attrOf(p, 'data-i18n-html');
    const kQuiz = attrOf(p, 'data-quiz-label');

    if (kStatic) {
      const v = getVal(kStatic, vars);
      if (v != null) innerText = escText(v);
    } else if (kI18n) {
      const v = getVal(kI18n, vars);
      if (v != null) innerText = escText(v);
    } else if (kHtml) {
      const v = getVal(kHtml, vars);
      if (v != null) innerHtml = v;
    } else if (kQuiz) {
      const rec = topicL10n && topicL10n[kQuiz];
      const v = rec && rec[locale.code];
      if (v == null || typeof v !== 'string') {
        missing.add('quiz-topic-l10n :: ' + kQuiz);
      } else {
        innerText = escText(v);
      }
    }

    // 站内链接本地化
    if (p.name === 'a') {
      const href = attrOf(p, 'href');
      if (href) {
        const np = localizePath(decodeEntities(href), locale.code);
        if (np) {
          setParsedAttr(p, 'href', np);
          changed = true;
        }
      }
    }

    if (changed) {
      edits.push({ start: t.start, end: t.end, text: serializeOpenTag(p) });
    }

    const replacement = innerHtml != null ? innerHtml : innerText;
    if (replacement != null) {
      const closeIdx = matchMap.get(ti);
      if (closeIdx != null && closeIdx > ti) {
        const closeTok = toks[closeIdx];
        if (closeTok.start > t.end) {
          edits.push({ start: t.end, end: closeTok.start, text: replacement });
        }
      }
    }
  }

  // 应用 edits（去掉重叠：外层优先）
  edits.sort((a, b) => a.start - b.start || b.end - a.end);
  const applied = [];
  let lastEnd = -1;
  for (const e of edits) {
    if (e.start < lastEnd) continue;
    applied.push(e);
    lastEnd = e.end;
  }
  let out = html;
  for (let i = applied.length - 1; i >= 0; i--) {
    const e = applied[i];
    out = out.slice(0, e.start) + e.text + out.slice(e.end);
  }
  return out;
}

/* ────────────────────────── 主流程 ────────────────────────── */

async function main() {
  const onlyArg = process.argv.find((a) => a.startsWith('--langs='));
  const langs = onlyArg ? onlyArg.slice(8).split(',').filter(Boolean) : LOCALES.map((l) => l.code);
  const locales = LOCALES.filter((l) => langs.includes(l.code));
  if (!locales.length) {
    console.error('[core-locales] 没有匹配的语言槽');
    process.exit(1);
  }

  if (!existsSync(join(distDir, 'index.html'))) {
    console.error('[core-locales] dist/index.html 不存在，请先执行 vite build');
    process.exit(1);
  }

  const dicts = {};
  for (const loc of locales) {
    const f = join(i18nDir, loc.code + '.json');
    dicts[loc.code] = JSON.parse(await readFile(f, 'utf8'));
  }
  let topicL10n = {};
  if (existsSync(topicL10nPath)) {
    topicL10n = JSON.parse(await readFile(topicL10nPath, 'utf8'));
  } else {
    console.error('[core-locales] 缺少 data/quiz-topic-l10n.json');
    process.exit(1);
  }

  const missing = new Set();
  let written = 0;

  for (const loc of locales) {
    const dict = dicts[loc.code];

    for (const page of PAGES) {
      const srcPath = join(distDir, page.out);
      if (!existsSync(srcPath)) {
        console.error('[core-locales] 源页面不存在: dist/' + page.out);
        process.exit(1);
      }
      let html = await readFile(srcPath, 'utf8');
      html = transformHead(html, page, loc, dict, missing);
      html = transformBody(html, page, loc, dict, missing, topicL10n);
      const outPath = join(distDir, loc.code, page.out);
      await mkdir(dirname(outPath), { recursive: true });
      await writeFile(outPath, html, 'utf8');
      written++;
    }
  }

  if (missing.size) {
    console.error('[core-locales] 字典缺键（' + missing.size + '）：');
    for (const m of [...missing].slice(0, 40)) console.error('  - ' + m);
    process.exit(1);
  }
  console.log('[core-locales] 已生成 ' + written + ' 个本地化核心页（' + locales.map((l) => l.code).join('/') + '）');
}

main().catch((e) => {
  console.error('[core-locales] 失败:', e);
  process.exit(1);
});
