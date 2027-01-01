(function() {
/* ═══════════════════════════════════════════════════════════════
   分享卡引擎 (Share Card Engine)
   ────────────────────────────────────────────────────────────────
   用途: 在 1200×630 OG 标准画布上渲染战绩分享卡
   算法: Canvas 2D API,无依赖,纯客户端
   输入: canvas 元素 + card JSON
   输出: PNG dataURL / Blob / 文件下载

   🔴 三站共用 (memoryduel P0-4, 2026-10-12)
   ────────────────────────────────────────────────────────────────
   改造前本文件硬编码 numeriduel 品牌（页脚文案 / 默认 URL / 靛色配色），
   直接给 memoryduel 用会显示错品牌。现改为按 site 取站点配置。

   用法（site 默认 'math'，向后兼容，存量调用方零改动）:
     ShareCard.renderCard(canvas, card)              // = math
     ShareCard.renderCard(canvas, card, 'memory')

   也可从 <html data-site="..."> 自动推断（见 resolveSite）。
   ═══════════════════════════════════════════════════════════════ */

'use strict';

/* ─── 站点品牌配置 ───
   🔴 primary 必须与各站 tokens.css 的 --brand-600 保持一致：
     math  : public/shared/tokens.css  --brand-600 #4F46E5
     board : public/shared/tokens.css  --brand-600 #7F77DD
     memory: src/styles/home.css --orange #4F46E5（三站统一靛蓝，2026-10-26 定稿）
   改这里前先核对 tokens.css，不要凭印象填色。

   🔴 2026-10-26 memory 主色由旧橙 #EA580C 改为靛蓝 #4F46E5 ——
     站点主色早已统一为靛蓝（home.css 的 --orange 变量名保留、值已换靛蓝），
     只有这张分享卡还停在旧橙，导出的 PNG 发到站外一眼就是两个品牌。

   🔴 2026-10-26 name 一律用**英文品牌名**（NumeriDuel / BoardDuel /
     MemoryDuel），不再用「数学对决 / 棋盘对决 / 记忆对决」中文名：
     · 与各站 header 的 logo 文案一致（BoardDuel / MemoryDuel / NumeriDuel）
     · 卡片是要分享到站外的，英文品牌名对 6 种语言的用户都成立；
       中文名会让德语/日语用户看到一张写着「棋盘对决」却署名 boardduel.com 的卡
     · 中文站点的品牌名本来就是英文——三站 logo 都没用中文名。 */
const SITES = {
  math: {
    name: 'NumeriDuel',
    host: 'numeriduel.com',
    url: 'https://numeriduel.com',
    primary: '#4F46E5',
    primaryDark: '#3730A3',
    primaryLight: '#818CF8',
    accent: '#FBBF24',
  },
  board: {
    name: 'BoardDuel',
    host: 'boardduel.com',
    url: 'https://boardduel.com',
    primary: '#7F77DD',
    primaryDark: '#5B54B0',
    primaryLight: '#AFA9EC',
    accent: '#F59E0B',
  },
  memory: {
    name: 'MemoryDuel',
    host: 'memoryduel.com',
    url: 'https://memoryduel.com',
    primary: '#4F46E5',
    primaryDark: '#4338CA',
    primaryLight: '#6366F1',
    accent: '#FBBF24',
  },
};

/* ─── 字体栈 ───────────────────────────────────────────────────
   🔴 2026-10-26：原先只有 "PingFang SC", "Microsoft YaHei" 两个**中文**
     字体，而且排在最前面。Canvas 的字体回退是**逐字符**的 ——
     拉丁字符（含英文撇号 '、连字符）在中文优先的栈里拿不到合适字形，
     会落到系统兜底字体，结果是同一张卡里英文和中文不是一个字重/风格。
     修法（与站点 --ui 变量同款）：**拉丁字体在前、中文字体在后**——
     拉丁字符由 Sora 接管，CJK 字符仍由 PingFang SC / 微软雅黑接管。
     字体都是站点自托管的（/fonts/sora-latin.woff2 等），不外载。 */
const FONT_UI = '"Sora", "Space Grotesk", Inter, system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
/* emoji 单独一套（系统彩色 emoji 字体），不要混进正文栈 */
const FONT_EMOJI = '"Apple Color Emoji", "Segoe UI Emoji", sans-serif';

/* 解析站点：显式参数 > <html data-site> > 默认 math */
function resolveSite(site) {
  if (site && SITES[site]) return site;
  if (typeof document !== 'undefined') {
    const el = document.documentElement;
    const attr = el && el.getAttribute && el.getAttribute('data-site');
    if (attr && SITES[attr]) return attr;
  }
  return 'math';
}

/* 取站点配色（未在 SITES 覆盖的字段回落到 numeri 原值） */
const BASE_COLORS = {
  bg:          '#F9FAFB',
  bgDark:      '#1F2937',
  text:        '#111827',
  textLight:   '#6B7280',
  border:      '#E5E7EB',
  white:       '#FFFFFF',
};

/* ─── 配色(对齐 /assets/css/style.css)───
   🔴 COLORS 是可变单例：renderCard/toSVG 每次调用会按 site 重设它，
   这样下方所有 drawXxx 辅助函数无需逐个改签名即可自动跟随站点品牌。 */
const COLORS = Object.assign({}, BASE_COLORS);

/* 取站点配色（未在 SITES 覆盖的字段回落到 BASE_COLORS） */
function colorsFor(site) {
  const s = SITES[resolveSite(site)];
  return Object.assign({}, BASE_COLORS, s);
}

/* 就地把 COLORS 重设为指定站点的品牌色（可变单例，供下游辅助函数读取） */
function applyColors(siteKey) {
  const c = colorsFor(siteKey);
  for (const k of Object.keys(c)) COLORS[k] = c[k];
  return COLORS;
}

const W = 1200, H = 630;

/* ─── 游戏图标 / 名称映射 ───────────────────────────────────────
   🔴 提到模块作用域是刻意的：原先 canvas 的 renderCard 与 toSVG 各自
      内联了一份同名字面量对象，两张表会各自漂移（改一张忘另一张，
      导出 PNG 和导出 SVG 就显示不同游戏名）。
   🔴 不再为每个新游戏往这两张表里塞条目：调用方传 card.icon /
      card.gameName 即可覆盖（P1-4 memoryduel 每日挑战就是这么接的）。
      理由：表里的口味是 numeri 的（24点/金字塔/数独），把三站的游戏
      都塞进来只会让这张表变成谁都不敢改的共享状态。引擎只管排版，
      「显示什么」由调用方决定。 */
const GAME_ICONS = { '24-game': '🃏', pyramid: '🔺', sudoku: '🔢' };
/* 🔴 2026-10-26：游戏名兜底由中文改英文 ——
   引擎名义上三站共用、站点支持 6 种语言，写死「24 点 / 金字塔 / 数独」
   会让非中文用户看到一张写着中文游戏名的卡。品牌/游戏名用英文是三站通例。 */
const GAME_NAMES = { '24-game': '24 Game', pyramid: 'Pyramid', sudoku: 'Sudoku' };

/* ─── 引擎内置文案（可被 card.labels 覆盖）─────────────────────
   🔴 2026-10-26：原先这套 meta 字段的标签是**写死中文**的
      （💡 x 解 / 🔥 x 连 / ⭐ x 分 / 🎯 x 次），时长也是「x分y秒」。
      但本引擎名义上三站共用、6 种语言，写死中文 = 切到英/德/法/日时
      这几行直接露中文。
      现在默认值改成**英文中性兜底**，并允许调用方用 card.labels 传本地化文案。
      注：生产上没人走这条路径（memoryduel 传的是 metaLines），
      但留着一份中文写死的分支迟早会被用上。 */
const DEFAULT_LABELS = {
  sec: 's',
  min: 'm',
  solved: 'solved',
  streak: 'streak',
  score: 'score',
  attempts: 'attempts',
};

/** 合并调用方传入的文案覆盖。 */
function labelsOf(card) {
  return Object.assign({}, DEFAULT_LABELS, (card && card.labels) || {});
}

/**
 * 大数字千分位。
 * 各语言分隔符不同（de 用点、fr 用窄空格），交给运行时最省事。
 */
function fmtNum(n) {
  try { return Number(n).toLocaleString(); } catch { return String(n); }
}

/* ─── 工具:文字自动换行(支持中文按字拆,英文按词拆)─── */
function wrapText(ctx, text, maxWidth) {
  if (!text) return [];
  const str = String(text);
  // 中文按字拆 + 英文按词拆 + 保留空格
  const tokens = [];
  let i = 0;
  while (i < str.length) {
    const ch = str[i];
    if (/[\u4e00-\u9fa5\u3000-\u303f\uff00-\uffef]/.test(ch)) {
      // 单个汉字或中日韩符号
      tokens.push(ch);
      i++;
    } else if (/\s/.test(ch)) {
      // 空白字符,合并到下一个 token
      let j = i;
      while (j < str.length && /\s/.test(str[j])) j++;
      tokens.push(str.slice(i, j));
      i = j;
    } else {
      // 英文/标点,按词或连续字符
      let j = i;
      while (j < str.length && !/[\s\u4e00-\u9fa5]/.test(str[j])) j++;
      tokens.push(str.slice(i, j));
      i = j;
    }
  }

  const lines = [];
  let line = '';
  for (const tok of tokens) {
    const test = line + tok;
    if (ctx.measureText(test).width > maxWidth && line.length > 0) {
      lines.push(line.trim());
      line = tok.trimStart();
    } else {
      line = test;
    }
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}

/* ─── 工具:单行省略截断 ───────────────────────────────────────
   🔴 2026-12-31（卡片 ⑤）：原先所有文字「要么整串画、要么干脆丢掉多余行」。
      现在超宽时先缩字、仍超宽才截断，并且把省略号画出来 —— 用户能看出
      「后面还有」，而不是一句被安静砍掉的残句。二分找最长可容纳前缀。 */
function ellipsize(ctx, text, maxWidth) {
  const str = String(text == null ? '' : text);
  if (!str) return '';
  if (ctx.measureText(str).width <= maxWidth) return str;
  const ell = '…';
  if (ctx.measureText(ell).width > maxWidth) return '';
  let lo = 0, hi = str.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(str.slice(0, mid).trimEnd() + ell).width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return str.slice(0, lo).trimEnd() + ell;
}

/* ─── 工具:均衡折行 ───────────────────────────────────────────
   🔴 2026-12-31（卡片 ⑤）：CTA / 副标题折行时，普通贪心会把末行剩成
      一两个词（「…— pouvez-vous / faire mieux ?」）。做法：先贪心拿到
      最少行数 n，再二分「仍能保持 n 行的最小宽度」，让各行长度接近。
      无空格超长词按字符硬切，任何一行都不许超过 maxWidth。 */
function wrapBalanced(ctx, text, maxWidth) {
  const str = String(text == null ? '' : text);
  if (!str.trim()) return [];
  const full = wrapText(ctx, str, maxWidth);
  let best = full;
  if (full.length > 1) {
    let lo = maxWidth / full.length, hi = maxWidth;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      const t = wrapText(ctx, str, mid);
      if (t.length <= full.length) { best = t; hi = mid; } else { lo = mid; }
    }
  }
  const out = [];
  for (const line of best) {
    if (ctx.measureText(line).width <= maxWidth + 0.5) { out.push(line); continue; }
    let piece = '';
    for (const ch of Array.from(line)) {
      if (piece && ctx.measureText(piece + ch).width > maxWidth) { out.push(piece); piece = ''; }
      piece += ch;
    }
    if (piece) out.push(piece);
  }
  return out;
}

/* ─── 工具:绘制圆角矩形 ─── */
function roundRect(ctx, x, y, w, h, r) {
  if (r > w/2) r = w/2;
  if (r > h/2) r = h/2;
  ctx.beginPath();
  ctx.moveTo(x+r, y);
  ctx.lineTo(x+w-r, y);
  ctx.arcTo(x+w, y, x+w, y+r, r);
  ctx.lineTo(x+w, y+h-r);
  ctx.arcTo(x+w, y+h, x+w-r, y+h, r);
  ctx.lineTo(x+r, y+h);
  ctx.arcTo(x, y+h, x, y+h-r, r);
  ctx.lineTo(x, y+r);
  ctx.arcTo(x, y, x+r, y, r);
  ctx.closePath();
}

/* ─── 工具:归一化徽章输入 ───────────────────────────────
   🔴 2026-10-26：原实现对 badge 的结构零防御，踩过两个坑：
      ① 传字符串（'NEW RECORD'）时 badge.icon / badge.text 都是 undefined
         → textW=0 → 只画出一个 36px 宽的空药丸，文字完全不见
         （「有药丸没字」的观感就是从这来的，不是绘制顺序问题）
      ② 无 icon 且无文字时仍会画出空药丸，白白占一块视觉
   现在统一归一化：字符串当纯文字、对象取 icon/text，两者都空 → 不画。 */
function normalizeBadge(badge) {
  if (!badge) return null;
  if (typeof badge === 'string') {
    const text = badge.trim();
    return text ? { icon: '', text } : null;
  }
  if (typeof badge !== 'object') return null;
  const icon = typeof badge.icon === 'string' ? badge.icon.trim() : '';
  const text = typeof badge.text === 'string' ? badge.text.trim() : '';
  if (!icon && !text) return null;
  return { icon, text };
}

/* ─── 工具:徽章量宽（绘制与版式计算共用同一份）───
   🔴 2026-12-31（卡片 ⑤）：版式需要知道徽章实际占地（标题要与它避让），
      所以把量宽抽出来给 layoutCard 与 drawBadge 共用，避免两处算两份。 */
function badgeMetrics(ctx, badge) {
  const b = normalizeBadge(badge);
  if (!b) return null;
  const padX = 18, padY = 10, h = 56;
  ctx.font = `700 24px ${FONT_UI}`;
  const textW = b.text ? ctx.measureText(b.text).width : 0;
  // 🔴 42 而不是 36：emoji 在 28px 字号下的实际推进宽度接近 28px，
  //    按 36 排会让文字紧贴图标（实测「💯PERFECT」连在一起）。
  const iconW = b.icon ? 42 : 0;
  return { b, padX, padY, h, iconW, textW, w: textW + iconW + padX * 2 };
}

/* ─── 工具:绘制带文字徽章 ───────────────────────────────
   🔴 opts.right：给定右边界则**先量宽再右对齐**。原先调用处写死
      「右边 - 220px」的偏移量，徽章实际宽度随文字长短变化，窄徽章会
      离右边缘留下空档，宽徽章则会越出卡片内边距。现在按实际宽度定位。 */
function drawBadge(ctx, x, y, badge, opts) {
  const m = badgeMetrics(ctx, badge);
  if (!m) return 0;
  const icon = m.b.icon, text = m.b.text;
  const padX = m.padX, h = m.h, iconW = m.iconW;
  const w = m.w;
  let bx = x;
  if (opts && typeof opts.right === 'number') bx = Math.max(0, opts.right - w);
  ctx.fillStyle = COLORS.accent;
  roundRect(ctx, bx, y, w, h, 28);
  ctx.fill();
  if (icon) {
    ctx.font = `28px ${FONT_EMOJI}`;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = COLORS.text;
    ctx.fillText(icon, bx + padX, y + h/2 + 2);
  }
  if (text) {
    ctx.font = `700 24px ${FONT_UI}`;
    ctx.fillStyle = COLORS.text;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + padX + iconW, y + h/2 + 2);
  }
  return w;
}

/* ─── 工具:归一化 10 格成绩卡（W3-3 异步战书）───
   card.grid = [true,false,...]（逐题对错），card.gridText = '8/10'。
   仅在传入 grid 时启用，存量调用方零改动。 */
function normalizeGrid(card) {
  if (!card || !Array.isArray(card.grid) || !card.grid.length) return null;
  const cells = card.grid.slice(0, 10).map((v) => !!v);
  while (cells.length < 10) cells.push(false);
  const text = typeof card.gridText === 'string' ? card.gridText.trim() : '';
  return { cells, text };
}

/* ─── 工具:绘制游戏图标(简易,左侧 logo 区)─── */
function drawGameIcon(ctx, x, y, game, iconOverride) {
  const size = 80;
  ctx.save();
  // 圆角方形背景
  const grad = ctx.createLinearGradient(x, y, x+size, y+size);
  grad.addColorStop(0, COLORS.primary);
  grad.addColorStop(1, COLORS.primaryLight);
  ctx.fillStyle = grad;
  roundRect(ctx, x, y, size, size, 18);
  ctx.fill();
  ctx.font = `900 44px ${FONT_EMOJI}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = COLORS.white;
  const icon = iconOverride || GAME_ICONS[game] || '🎮';
  ctx.fillText(icon, x + size/2, y + size/2 + 4);
  ctx.restore();
}

/* ─── meta 行 ───────────────────────────────────────────────────
   card.metaLines 优先（调用方自定的展示行），否则按 card.meta 的字段
   自动生成 —— 后者是 numeri 的老路径，逐字保持不变。
   🔴 为什么允许自定义行：字段集是 numeri 的（解/连/分/次），
      memoryduel 每日挑战要展示的是「连胜 / 三关满分 / 最佳单轮」这类
      完全不同的维度。硬把两边口味塞进同一组字段只会互相踩，
      不如让调用方给行，引擎只负责排版与对齐。 */
function metaLinesOf(card) {
  if (Array.isArray(card.metaLines) && card.metaLines.length) {
    return card.metaLines.filter((s) => typeof s === 'string' && s.length).slice(0, 4);
  }
  const m = (card && card.meta) || {};
  const L = labelsOf(card);
  const items = [];
  if (typeof m.duration === 'number') items.push(`⏱ ${formatDuration(m.duration, L)}`);
  if (typeof m.solutions_count === 'number') items.push(`💡 ${fmtNum(m.solutions_count)} ${L.solved}`);
  if (typeof m.streak === 'number') items.push(`🔥 ${fmtNum(m.streak)} ${L.streak}`);
  if (typeof m.score === 'number') items.push(`⭐ ${fmtNum(m.score)} ${L.score}`);
  if (typeof m.attempts === 'number') items.push(`🎯 ${fmtNum(m.attempts)} ${L.attempts}`);
  return items;
}

/* ─── 工具:绘制 meta 信息 ───
   🔴 align 显式参数：原先依赖调用处残留的 ctx.textAlign（恰好是 center），
   结果 meta 以 x=920 为中心排版 —— 视觉上偏右，与居中的标题/按钮对不齐。 */
function drawMeta(ctx, x, y, lines, align) {
  if (!Array.isArray(lines) || lines.length === 0) return;
  ctx.font = `500 24px ${FONT_UI}`;
  ctx.fillStyle = COLORS.textLight;
  ctx.textBaseline = 'top';
  ctx.textAlign = align === 'center' ? 'center' : 'left';

  const lineHeight = 32;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], x, y + i * lineHeight);
  }
  ctx.textAlign = 'left';
}

/* ─── 工具:绘制 10 格成绩条（W3-3）─── */
function drawGrid(ctx, card, topY) {
  const g = normalizeGrid(card);
  if (!g) return;
  const cell = 34, gap = 8, n = g.cells.length;
  const totalW = n * cell + (n - 1) * gap;
  const x0 = (W - totalW) / 2;
  for (let i = 0; i < n; i++) {
    const x = x0 + i * (cell + gap);
    ctx.fillStyle = g.cells[i] ? '#10B981' : '#EF4444';
    roundRect(ctx, x, topY, cell, cell, 8);
    ctx.fill();
    ctx.font = `800 18px ${FONT_UI}`;
    ctx.fillStyle = COLORS.white;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(g.cells[i] ? '✓' : '✕', x + cell / 2, topY + cell / 2 + 1);
  }
  ctx.textAlign = 'left';
  if (g.text) {
    ctx.font = `700 20px ${FONT_UI}`;
    ctx.fillStyle = COLORS.textLight;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(g.text, W / 2, topY + cell + 8);
  }
}

function formatDuration(s, labels) {
  const L = labels || DEFAULT_LABELS;
  if (s < 60) return `${fmtNum(s)}${L.sec}`;
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return sec > 0 ? `${fmtNum(m)}${L.min}${fmtNum(sec)}${L.sec}` : `${fmtNum(m)}${L.min}`;
}

/* ─── 版式计算（renderCard 与测试/夹具共用同一份几何）────────────
   🔴 2026-12-31（卡片 ⑤ 避让与折行）：1200×630 卡的全部文字排布先在这里
      算完，renderCard 只负责按结果画。这样「引擎实际怎么排」和「测试量到
      什么」是同一份数据，不会再出现两套估算互相漂移。
      规则：
        · 页头：左侧品牌行（图标 + MemoryDuel · memoryduel.com）与右侧游戏名
          互相量宽避让。游戏名从 22px 起缩字，仍超宽才截断加 …，绝不压字。
        · 标题：64px 起；折行超过 3 行就按 2px 步进缩字（下限 40px），
          缩到 40 仍超 3 行才把第 3 行截断加 …（不再静默丢弃第 4 行起的内容）。
        · 副标题：30px 均衡折行，超过 2 行缩字（下限 22px），所有行都画。
        · CTA 药丸：700 28px 起均衡折行（内容区 960，左右各留 40），
          最多 2 行（必要时缩字，下限 20px）；两行时药丸向上长，底边不动。
        · meta / 10 格成绩条：按剩余空间自动收敛，与 CTA 药丸保持间距。
        · 标题首行墨迹若会碰到页头（品牌行/图标/徽章），整块下移避让。 */
function layoutCard(ctx, card, site) {
  const siteKey = resolveSite(site);
  const S = SITES[siteKey];
  const cardX = 80, cardY = 70, cardW = W - 160, cardH = H - 140;
  const padX = 40;
  const contentL = cardX + padX;              // 120
  const contentR = cardX + cardW - padX;      // 1080
  const contentW = contentR - contentL;       // 960
  const textMaxW = contentW - 40;             // 920：标题/副标题版心
  const L = { cardX, cardY, cardW, cardH, padX, contentL, contentR, contentW, textMaxW };

  /* ── 1) 页头：品牌行 + 游戏名（量宽避让）──
     品牌行实测宽度随语言变化（es「Duelo de conocimiento completado」等长游戏名
     曾以 407px 压到品牌行 5px），所以游戏名可用宽度 = 右内边界 − 品牌行右端 − 24。 */
  const brandText = S.name + ' · ' + S.host;
  ctx.font = `800 28px ${FONT_UI}`;
  const brandW = ctx.measureText(brandText).width;
  const brandX = cardX + 140;                 // 220
  const brandTop = cardY + 56;                // 126
  const brandBottom = brandTop + 28;          // 154
  const brandRight = brandX + brandW;
  const rawName = String(card.gameName || GAME_NAMES[card.game] || card.game || '');
  const gGap = 24;
  const gMaxW = Math.max(0, contentR - brandRight - gGap);
  let gSize = 22;
  ctx.font = `600 ${gSize}px ${FONT_UI}`;
  while (gSize > 13 && rawName && ctx.measureText(rawName).width > gMaxW) {
    gSize = Math.round((gSize - 0.5) * 10) / 10;
    ctx.font = `600 ${gSize}px ${FONT_UI}`;
  }
  const gText = ellipsize(ctx, rawName, gMaxW);
  const gW = gText ? ctx.measureText(gText).width : 0;
  L.brand = { text: brandText, x0: brandX, y0: brandTop, width: brandW, right: brandRight };
  L.gameName = {
    raw: rawName, text: gText, size: gSize, width: gW, maxW: gMaxW,
    x0: contentR - gW, gap: gMaxW > 0 ? (gMaxW - gW) : 0, trimmed: gText !== rawName,
  };

  /* ── 2) 徽章几何（与 drawBadge 同一份量宽；标题要跟它避让）── */
  const bm = badgeMetrics(ctx, card.badge);
  L.badge = bm ? { w: bm.w, h: bm.h, x0: contentR - bm.w, y0: cardY + 80, y1: cardY + 80 + bm.h } : null;

  /* ── 3) CTA 药丸（底边固定 512，两行时向上长）
     旧实现按单行算宽（fr 1065.8 > 内容区），且右端会越出白卡内边距。
     现在先均衡折行、必要时逐级缩字（28→20），药丸宽 = 最长行 + 80，封顶 960。 */
  const ctaText = card.cta == null ? '' : String(card.cta).trim();
  if (ctaText) {
    const cMaxTextW = contentW - 80;          // 880
    const cSizes = [28, 26, 24, 22, 20];
    let cSize = cSizes[0], cLines = [];
    for (const s of cSizes) {
      ctx.font = `700 ${s}px ${FONT_UI}`;
      cLines = wrapBalanced(ctx, ctaText, cMaxTextW);
      cSize = s;
      if (cLines.length <= 2) break;
    }
    ctx.font = `700 ${cSize}px ${FONT_UI}`;
    cLines = wrapBalanced(ctx, ctaText, cMaxTextW);
    let cTrimmed = false;
    if (cLines.length > 2) {
      // 缩到 20px 仍超 2 行（极端长文）：第 2 行并入余下内容截断加 …，不静默丢字
      cLines = [cLines[0], ellipsize(ctx, cLines.slice(1).join(' '), cMaxTextW)];
      cTrimmed = true;
    }
    const cWidths = cLines.map((s) => ctx.measureText(s).width);
    const maxLineW = Math.max.apply(null, cWidths);
    const single = cLines.length <= 1;
    const cLh = Math.round(cSize * 1.2);
    const pillW = Math.min(contentW, maxLineW + 80);
    const pillH = single ? 60 : cLines.length * cLh + 28;
    const bottom = cardY + cardH - 108 + 60;  // 512：旧单行药丸底边，保持不变
    const top = bottom - pillH;
    const centers = single
      ? [top + 32]
      : cLines.map((_, i) => top + pillH / 2 + (i - (cLines.length - 1) / 2) * cLh + 2);
    L.cta = { text: ctaText, size: cSize, lines: cLines, widths: cWidths, lh: cLh, pillW, pillH, top, bottom, radius: single ? 30 : 26, centers, trimmed: cTrimmed };
  }
  const ctaTop = L.cta ? L.cta.top : (cardY + cardH - 108);

  /* ── 4) 10 格成绩条（W3-3）：放在 CTA 上方 20px ── */
  const grid = normalizeGrid(card);
  const gridH = grid ? 34 + (grid.text ? 32 : 0) : 0;
  const gridY = grid ? ctaTop - 20 - gridH : null;
  L.grid = grid ? { y: gridY, h: gridH } : null;
  /* 下半区上限：副标题 / meta 都不得越过这条线（否则会撞 grid 或 CTA） */
  const lowerLimit = gridY != null ? gridY - 8 : ctaTop - 6;

  /* ── 5) 副标题：均衡折行，全部行都画；>2 行缩字（30→22），再超才第 2 行省略 ── */
  let sub = null;
  if (card.subtitle && String(card.subtitle).trim()) {
    let sSize = 30, sLines = [];
    for (; sSize >= 22; sSize -= 1) {
      ctx.font = `500 ${sSize}px ${FONT_UI}`;
      sLines = wrapBalanced(ctx, String(card.subtitle), textMaxW);
      if (sLines.length <= 2) break;
    }
    if (sSize < 22) sSize = 22;
    ctx.font = `500 ${sSize}px ${FONT_UI}`;
    sLines = wrapBalanced(ctx, String(card.subtitle), textMaxW);
    let sTrimmed = false;
    if (sLines.length > 2) {
      sLines = [sLines[0], ellipsize(ctx, sLines.slice(1).join(' '), textMaxW)];
      sTrimmed = true;
    }
    const sLh = Math.round(sSize * 1.27);
    sub = {
      size: sSize, lines: sLines, widths: sLines.map((s) => ctx.measureText(s).width),
      lh: sLh, height: sLines.length * sLh, trimmed: sTrimmed,
    };
  }

  /* ── 6) 标题：64→40 里挑「≤3 行，且不压到下半区」的最大字号 ──
     只有缩到 40 仍超 3 行才把第 4 行起并入第 3 行截断加 …：用户能看出还有内容，
     而不是像旧版那样把 titleLines[3+] 直接丢掉。首行墨迹若会碰页头（品牌行/图标/徽章），
     整块下移避让；下移后放不下则继续缩字，保住副标题。 */
  const titleStr = String(card.title == null ? '' : card.title);
  const subNeed = sub ? 6 + sub.height : 0;
  const tY0 = cardY + cardH * 0.33;           // 231.7：与 2026-10-26 版一致
  const tSizes = [64, 62, 60, 58, 56, 54, 52, 50, 48, 46, 44, 42, 40];
  let title = null;
  for (const s of tSizes) {
    ctx.font = `900 ${s}px ${FONT_UI}`;
    let lines = wrapText(ctx, titleStr, textMaxW);
    let trimmed = false;
    if (lines.length > 3) {
      if (s > 40) continue;                   // 先靠缩字把行数收进 3 行
      lines = [lines[0], lines[1], ellipsize(ctx, lines.slice(2).join(' '), textMaxW)];
      trimmed = true;
    }
    const widths = lines.map((x) => ctx.measureText(x).width);
    const lh = Math.round(s * 1.125);
    const half = s * 0.62;
    let centers = lines.map((_, i) => tY0 + (i - (lines.length - 1) / 2) * lh);
    if (lines.length) {
      const inkTop = centers[0] - half;
      const w0 = widths[0];
      const left = W / 2 - w0 / 2, right = W / 2 + w0 / 2;
      let need = -Infinity;
      if (right > 112 && left < Math.max(brandRight, 204) + 8) need = Math.max(need, brandBottom + 6);
      if (bm && right > (contentR - bm.w) - 8 && left < contentR) need = Math.max(need, L.badge.y1 + 4);
      const dy = need > inkTop ? need - inkTop : 0;
      if (dy > 0) centers = centers.map((y) => y + dy);
    }
    const bottom = centers.length ? centers[centers.length - 1] + lh / 2 : tY0;
    title = {
      size: s, lines, widths, lh, centers, trimmed,
      top: centers.length ? centers[0] - half : tY0,
      bottom,
    };
    if (bottom + subNeed <= lowerLimit) break; // 放得下：不再缩
  }
  L.title = title;
  let flow = title.bottom;

  /* ── 7) 副标题落位（标题之下）── */
  if (sub) {
    sub.top = flow + 6;
    sub.centers = sub.lines.map((_, i) => sub.top + sub.lh / 2 + i * sub.lh);
    sub.bottom = sub.top + sub.height;
    flow = sub.bottom;
    L.subtitle = sub;
  }

  /* ── 8) meta：副标题下方，按剩余空间收敛行数（不与 grid / CTA 相撞）── */
  const metaAll = (card.meta || card.metaLines) ? metaLinesOf(card) : [];
  const metaTop = flow + 8;
  const metaBottomAt = (n) => metaTop + (n - 1) * 32 + 24;
  let metaN = Math.min(metaAll.length, grid ? 1 : 4);
  while (metaN > 1 && metaBottomAt(metaN) > lowerLimit) metaN--;
  if (metaN >= 1 && metaBottomAt(metaN) > lowerLimit) metaN = 0;
  L.meta = { top: metaTop, n: metaN, total: metaAll.length, lines: metaAll.slice(0, metaN), bottom: metaN ? metaBottomAt(metaN) : metaTop };

  L.url = { text: card.url || S.host, y: cardY + cardH - 20 };
  return L;
}

/* ─── 主函数: 在 canvas 上渲染卡 ─── */
function renderCard(canvas, card, site) {
  if (!canvas || !card) throw new Error('canvas and card are required');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2d context not available');

  const siteKey = resolveSite(site);
  const C = applyColors(siteKey);

  canvas.width = W;
  canvas.height = H;

  /* ─── 背景: 渐变 + 装饰圆 ─── */
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, C.primary);
  bg.addColorStop(1, C.primaryDark);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // 装饰圆(右下 + 左上)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.beginPath();
  ctx.arc(W + 100, H + 100, 360, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-100, -100, 280, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.beginPath();
  ctx.arc(W - 200, 100, 140, 0, Math.PI * 2);
  ctx.fill();

  /* ─── 白色卡板(主内容)─── */
  const cardX = 80, cardY = 70, cardW = W - 160, cardH = H - 140;
  ctx.fillStyle = C.white;
  roundRect(ctx, cardX, cardY, cardW, cardH, 32);
  ctx.fill();

  /* 版式先算完：所有避让/折行/缩字都在 layoutCard 里 */
  const L = layoutCard(ctx, card, siteKey);

  /* ─── 左上:游戏图标 + 站名 ─── */
  drawGameIcon(ctx, cardX + 40, cardY + 40, card.game, card.icon);
  ctx.fillStyle = C.text;
  ctx.font = `800 28px ${FONT_UI}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(L.brand.text, L.brand.x0, L.brand.y0);

  /* ─── 右上:游戏名（已按品牌行避让，垂直居中于品牌行）───
     🔴 2026-12-31：旧实现右对齐 1080 却未与品牌行量宽（es 的 long gameName
        407px 压到品牌行 5px）；且 alphabetic 基线比品牌行高 10px。现在按
        layoutCard 的 x0/size 画，textBaseline=middle 与品牌行同轴。 */
  if (L.gameName.text) {
    ctx.font = `600 ${L.gameName.size}px ${FONT_UI}`;
    ctx.fillStyle = COLORS.primary;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(L.gameName.text, L.contentR, cardY + 70);
  }
  ctx.textAlign = 'left';

  /* ─── 徽章(右上,游戏名下方)─── */
  if (card.badge) {
    // 🔴 右对齐到内容右边界：宽度随文字长短变化，写死偏移会窄的贴不住边、
    //    宽的越出内边距。drawBadge 内部先量宽再定位。
    drawBadge(ctx, cardX + 40, cardY + 80, card.badge, { right: L.contentR });
  }

  /* ─── 主标题（缩字/最多 3 行，全部行按 layout 坐标居中绘制）─── */
  ctx.fillStyle = COLORS.text;
  ctx.font = `900 ${L.title.size}px ${FONT_UI}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  L.title.lines.forEach((ln, i) => ctx.fillText(ln, W / 2, L.title.centers[i]));

  /* ─── 副文案（多行全部绘制）─── */
  if (L.subtitle) {
    ctx.font = `500 ${L.subtitle.size}px ${FONT_UI}`;
    ctx.fillStyle = COLORS.textLight;
    ctx.textBaseline = 'middle';
    L.subtitle.lines.forEach((ln, i) => ctx.fillText(ln, W / 2, L.subtitle.centers[i]));
  }

  /* ─── CTA 药丸（可 2 行，底边固定）─── */
  if (L.cta) {
    const c = L.cta;
    const btnX = (W - c.pillW) / 2;
    const grad = ctx.createLinearGradient(btnX, c.top, btnX + c.pillW, c.top + c.pillH);
    grad.addColorStop(0, COLORS.primary);
    grad.addColorStop(1, COLORS.primaryLight);
    ctx.fillStyle = grad;
    roundRect(ctx, btnX, c.top, c.pillW, c.pillH, c.radius);
    ctx.fill();
    ctx.fillStyle = COLORS.white;
    ctx.font = `700 ${c.size}px ${FONT_UI}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    c.lines.forEach((ln, i) => ctx.fillText(ln, W / 2, c.centers[i]));
  }

  /* ─── meta 信息(副标题与 CTA 之间,居中；行数已按剩余空间收敛) ─── */
  if (L.meta.n >= 1) drawMeta(ctx, W / 2, L.meta.top, L.meta.lines, 'center');

  /* ─── 10 格成绩条（W3-3 异步战书，仅 card.grid 时绘制）─── */
  if (card.grid && L.grid) drawGrid(ctx, card, L.grid.y);

  /* ─── 网址(白卡底部内) ───
     🔴 原先画在 H-32=598，落在白卡底边(560)之外，视觉上像「溢出」。 */
  ctx.font = `500 20px ${FONT_UI}`;
  ctx.fillStyle = COLORS.textLight;
  ctx.textBaseline = 'bottom';
  ctx.textAlign = 'center';
  ctx.fillText(L.url.text, W / 2, L.url.y);

  return canvas;
}

/* ─── 工具: 下载 canvas 为 PNG 文件 ───
   filename 不传时按站点生成（如 memoryduel-share.png），
   保持向后兼容：显式传 filename 的存量调用方不受影响。 */
function downloadCard(canvas, filename, site) {
  if (!canvas) throw new Error('canvas required');
  const siteKey = resolveSite(site);
  const name = filename || `${siteKey}duel-share.png`;
  // toBlob 是异步,但旧浏览器支持 toDataURL
  if (canvas.toBlob) {
    canvas.toBlob((blob) => {
      const url = URL.createObjectURL(blob);
      triggerDownload(url, name);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  } else {
    const url = canvas.toDataURL('image/png');
    triggerDownload(url, name);
  }
}

function triggerDownload(url, filename) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/* ─── 工具: 同步导出 dataURL(便于复制到剪贴板)─── */
function toDataURL(canvas, type = 'image/png', quality = 0.92) {
  if (!canvas) throw new Error('canvas required');
  return canvas.toDataURL(type, quality);
}

/* ─── 工具: 复制到剪贴板(需要 Clipboard API + user gesture)─── */
async function copyToClipboard(canvas) {
  if (!canvas) throw new Error('canvas required');
  if (!canvas.toBlob) throw new Error('toBlob not supported');
  return new Promise((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      try {
        if (navigator.clipboard && window.ClipboardItem) {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          resolve(true);
        } else {
          reject(new Error('Clipboard API not supported'));
        }
      } catch (e) { reject(e); }
    }, 'image/png');
  });
}

/* ─── 通用方法: 创建卡 + 渲染 + 返回 dataURL(单函数调用)─── */
function buildCardDataURL(card) {
  if (typeof document === 'undefined') throw new Error('document required (browser only)');
  const canvas = document.createElement('canvas');
  renderCard(canvas, card);
  return toDataURL(canvas);
}

/* ─── 浏览器全局导出 + CommonJS 兼容 ───
   🔴 所有函数签名末尾追加 site（默认 'math'），存量调用方零改动。
   site 省略时会自动读 <html data-site="...">，三站页面通常已带该属性。 */
if (typeof window !== 'undefined') {
  window.ShareCard = {
    renderCard, downloadCard, toDataURL, copyToClipboard, buildCardDataURL, toSVG,
    /* 2026-12-31（⑤）：版式计算与文字工具，测试/夹具直接量引擎真实几何 */
    layoutCard, badgeMetrics, wrapBalanced, ellipsize,
    /* 调试/测试用：查看当前生效的站点配置与配色 */
    SITES, resolveSite, colorsFor,
    /* 调试/测试用：数值格式化与文案标签覆盖（Node 侧走 module.exports） */
    fmtNum, labelsOf, DEFAULT_LABELS, FONT_UI,
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    renderCard, downloadCard, toDataURL, copyToClipboard, buildCardDataURL, toSVG,
    // 暴露给 Node 测试用的纯函数
    wrapText, formatDuration, drawBadge, normalizeBadge, drawGameIcon, drawMeta, roundRect,
    normalizeGrid, drawGrid,
    layoutCard, badgeMetrics, wrapBalanced, ellipsize,
    labelsOf, fmtNum, DEFAULT_LABELS, FONT_UI,
    SITES, resolveSite, colorsFor, applyColors,
    COLORS, W, H,
  };
}

/* ─── 调试用: SVG 预览(便于无 Canvas 环境下人眼审)─── */
function toSVG(card, site) {
  if (!card) return null;
  const siteKey = resolveSite(site);
  const S = SITES[siteKey];
  applyColors(siteKey);
  // 🔴 与 canvas 的 renderCard 共用同一批映射/同一套 meta 行规则，
  //     避免两条渲染路径各写一份然后漂移（PNG 与 SVG 显示不同游戏名）。
  const icon = card.icon || GAME_ICONS[card.game] || '🎮';
  const name = card.gameName || GAME_NAMES[card.game] || card.game;

  const metaText = metaLinesOf(card).join('  ·  ');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="315" viewBox="0 0 1200 630" font-family="Sora, Space Grotesk, Inter, system-ui, -apple-system, PingFang SC, Microsoft YaHei, sans-serif">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${COLORS.primary}"/>
      <stop offset="1" stop-color="${COLORS.primaryDark}"/>
    </linearGradient>
    <linearGradient id="card" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${COLORS.primary}"/>
      <stop offset="1" stop-color="${COLORS.primaryLight}"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <circle cx="1300" cy="730" r="360" fill="rgba(255,255,255,0.06)"/>
  <circle cx="-100" cy="-100" r="280" fill="rgba(255,255,255,0.06)"/>
  <circle cx="1000" cy="100" r="140" fill="rgba(255,255,255,0.04)"/>
  <rect x="80" y="70" width="1040" height="490" rx="32" fill="#FFFFFF"/>
  <rect x="120" y="110" width="80" height="80" rx="18" fill="url(#card)"/>
  <text x="160" y="160" font-size="44" text-anchor="middle" fill="white">${icon}</text>
  <text x="220" y="158" font-size="28" font-weight="800" fill="${COLORS.text}">${escapeXml(S.name + ' · ' + S.host)}</text>
  <text x="1080" y="156" font-size="22" font-weight="600" fill="${COLORS.primary}" text-anchor="end">${name}</text>
  ${card.cta ? (() => {
    // 中英文混合宽度估算: 中文 32px/字, 英文/标点 16px/字
    const cjk = (card.cta.match(/[\u4e00-\u9fa5]/g) || []).length;
    const ascii = card.cta.length - cjk;
    const tw = cjk * 32 + ascii * 18 + 80;
    return `<rect x="${(1200 - tw) / 2}" y="452" width="${tw}" height="60" rx="30" fill="${COLORS.primary}"/>
    <text x="600" y="491" font-size="30" font-weight="700" fill="white" text-anchor="middle">${escapeXml(card.cta)}</text>`;
  })() : ''}
  ${(() => {
    // 🔴 与 canvas 路径共用同一个归一化：字符串/对象都吃，
    //    空徽章不画空药丸（原先这里只认 {icon,text} 对象）。
    const b = normalizeBadge(card.badge);
    if (!b) return '';
    const cjk = (b.text.match(/[\u4e00-\u9fa5]/g) || []).length;
    const ascii = b.text.length - cjk;
    const tw = (b.icon ? 42 : 0) + cjk * 28 + ascii * 16 + 36;
    return `<rect x="${1080 - tw}" y="190" width="${tw}" height="56" rx="28" fill="${COLORS.accent}"/>
    ${b.icon ? `<text x="${1080 - tw + 18}" y="226" font-size="28">${b.icon}</text>` : ''}
    ${b.text ? `<text x="${1080 - tw + 18 + (b.icon ? 42 : 0)}" y="226" font-size="24" font-weight="700" fill="${COLORS.text}">${escapeXml(b.text)}</text>` : ''}`;
  })()}
  <text x="600" y="300" font-size="56" font-weight="900" fill="${COLORS.text}" text-anchor="middle">${escapeXml(card.title || '')}</text>
  <text x="600" y="352" font-size="28" font-weight="500" fill="${COLORS.textLight}" text-anchor="middle">${escapeXml(card.subtitle || '')}</text>
  ${(() => {
    // W3-3：10 格成绩条（与 canvas 路径共用 normalizeGrid，PNG/SVG 一致）
    const g = normalizeGrid(card);
    if (!g) return `<text x="600" y="420" font-size="24" font-weight="500" fill="${COLORS.textLight}" text-anchor="middle">${escapeXml(metaText)}</text>`;
    const cell = 34, gap = 8, n = g.cells.length, totalW = n * cell + (n - 1) * gap, x0 = (1200 - totalW) / 2;
    const y = 372;
    const rects = g.cells.map((ok, i) => `<rect x="${x0 + i * (cell + gap)}" y="${y}" width="${cell}" height="${cell}" rx="8" fill="${ok ? '#10B981' : '#EF4444'}"/>` +
      `<text x="${x0 + i * (cell + gap) + cell / 2}" y="${y + cell / 2 + 7}" font-size="18" font-weight="800" fill="#fff" text-anchor="middle">${ok ? '✓' : '✕'}</text>`).join('');
    return rects + (g.text ? `<text x="600" y="${y + cell + 28}" font-size="20" font-weight="700" fill="${COLORS.textLight}" text-anchor="middle">${escapeXml(g.text)}</text>` : '');
  })()}
  <text x="600" y="540" font-size="20" font-weight="500" fill="${COLORS.textLight}" text-anchor="middle">${escapeXml(card.url || S.host)}</text>
</svg>`;
}

function escapeXml(s) {
  return String(s).replace(/[<>&"']/g, c => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;'
  })[c]);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports.toSVG = toSVG;
}
})();
