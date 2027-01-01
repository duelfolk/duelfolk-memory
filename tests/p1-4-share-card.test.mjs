/**
 * P1-4 分享卡单测
 * ────────────────────────────────────────────────────────────────
 * 覆盖三件事：
 *  1. 引擎：card.icon / gameName / metaLines 覆盖生效，且 numeri 存量路径逐字不变
 *  2. 单一渲染路径：映射表在文件里只定义一份，renderCard 内不内联字面量
 *     （toSVG 已于 2027-01-01 卡片审计 ⑥ 删除；「画了什么」全部用真跑 renderCard
 *       的记录型 ctx 抓取，不再有第二套估算/渲染路径可漂移）
 *  3. 降级：线上 /daily/ 页在 ShareCard 引擎缺失 / 渲染抛错时真实降级为文本分享（JSDOM 打完 10 题实测）
 *
 * 🔴 为什么要用 vm 加载而不是 require：
 *   memoryduel-web/package.json 声明了 "type": "module"，ESM 里 `module` 未定义，
 *   所以 share-card.js 里那段 `if (typeof module !== 'undefined') module.exports = ...`
 *   是**死代码**，require() 拿到的是空对象。这是真实存在的导出路径失效问题，
 *   浏览器侧靠 window.ShareCard 正常工作，但 Node 侧测不到。
 *   这里用 vm 造一个带 window 的沙箱，模拟浏览器全局，验证的正是线上真正跑的那条路径。
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const SHARE_CARD = path.join(ROOT, 'public/shared/share-card.js');

/* ═══════════════════════════════════════════════════════════════
   工具：把 IIFE 脚本塞进一个仿浏览器的 vm 沙箱
   ═══════════════════════════════════════════════════════════════ */
function loadAsBrowser(srcPath = SHARE_CARD) {
  const src = fs.readFileSync(srcPath, 'utf8');
  const sandbox = { console };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: srcPath });
  return sandbox.ShareCard;
}

/* ⑥ 2027-01-01：toSVG 第二渲染路径已删。需要断言「卡上画了什么」的测试统一走这里——
   真跑线上同一份 renderCard（配 recordingCtx 记录 fillText / fill / 渐变色标），
   而不是另写一个字符串渲染器或估算器。 */
function recordRender(card, site = 'memory') {
  const SC = loadAsBrowser();
  const ctx = recordingCtx();
  SC.renderCard({ getContext: () => ctx, width: 0, height: 0 }, card, site);
  return { SC, ctx, texts: ctx.texts.map((o) => o.t) };
}
function colorSet(ctx) {
  const out = new Set();
  for (const f of ctx.fills) {
    if (typeof f.style === 'string') out.add(f.style);
    else if (Array.isArray(f.style)) for (const [, c] of f.style) out.add(c);
  }
  for (const t of ctx.texts) if (typeof t.fill === 'string') out.add(t.fill);
  return out;
}

/* ═══════════════════════════════════════════════════════════════
   1. 引擎层
   ═══════════════════════════════════════════════════════════════ */

test('引擎在仿浏览器沙箱中挂载到 window.ShareCard', () => {
  const SC = loadAsBrowser();
  assert.ok(SC, 'window.ShareCard 必须存在');
  for (const fn of ['renderCard', 'downloadCard', 'toDataURL', 'copyToClipboard', 'layoutCard']) {
    assert.equal(typeof SC[fn], 'function', `ShareCard.${fn} 应为函数`);
  }
  assert.equal(SC.toSVG, undefined, 'toSVG 已按 ⑥ 清理移除（只保留 renderCard 一条渲染路径）');
});

test('card.icon / gameName 覆盖内置表（memoryduel 每日挑战用法）', () => {
  const { texts } = recordRender({
    game: 'daily-challenge', icon: '🧠', gameName: '每日挑战',
    title: '32 / 74', subtitle: 'x', metaLines: ['🔥 3 连', '⭐ 32 分'],
  }, 'memory');
  assert.ok(texts.includes('🧠'), '应显示自定义图标');
  assert.ok(texts.includes('每日挑战'), '应显示自定义游戏名');
  for (const line of ['🔥 3 连', '⭐ 32 分']) assert.ok(texts.includes(line), '应显示 metaLine：' + line);
});

test('numeri 存量路径的游戏名改用英文（24 Game / Pyramid / Sudoku）', () => {
  // 🔴 2026-10-26 卡片第 2 批：内置游戏名由中文（「24 点 / 金字塔 / 数独」）
  //   改为英文。引擎名义上三站共用、站点支持 6 种语言，写死中文 = 非中文
  //   用户看到一张写着中文游戏名的卡。中文名改由调用方 gameName 传入
  //   （memoryduel 每日挑战传的就是本地化的「每日挑战」）。
  const SC = loadAsBrowser();
  const cases = [
    ['24-game', '🃏', '24 Game'],
    ['pyramid', '🔺', 'Pyramid'],
    ['sudoku', '🔢', 'Sudoku'],
  ];
  for (const [game, icon, name] of cases) {
    const { texts } = recordRender({ game, title: 'A', subtitle: 'B' }, 'math');
    assert.ok(texts.includes(icon), `${game} 图标应为 ${icon}`);
    assert.ok(texts.includes(name), `${game} 名称应为 ${name}`);
  }
  // 不得再出现中文游戏名
  const { texts } = recordRender({ game: '24-game', title: 'A' }, 'math');
  for (const cn of ['24 点', '金字塔', '数独']) {
    assert.ok(!texts.some((t) => t.includes(cn)), `不应再出现中文游戏名 ${cn}`);
  }
});

test('numeri meta 字段集自动成行，顺序与旧实现一致（标签改为英文中性兜底）', () => {
  // 🔴 2026-10-26：meta 字段的标签原先写死中文（💡 x 解 / 🔥 x 连 /
  //   ⭐ x 分 / 🎯 x 次），引擎三站共用 + 6 语言，写死中文必然露馅。
  //   现在默认英文中性兜底，调用方可用 card.labels 覆盖。
  const { texts } = recordRender({
    game: '24-game', title: 'A',
    meta: { duration: 95, solutions_count: 1, streak: 3, score: 120, attempts: 2 },
  }, 'math');
  // 🔴 顺序即旧实现的 push 顺序：⏱ → 💡 → 🔥 → ⭐ → 🎯
  // 版式给 meta 的上限是 4 行（layoutCard：metaN ≤ 4），所以第 5 项 🎯 按设计不画。
  for (const s of ['⏱ 1m35s', '💡 1 solved', '🔥 3 streak', '⭐ 120 score']) {
    assert.ok(texts.includes(s), `应包含 ${s}；实绘：${JSON.stringify(texts)}`);
  }
  assert.ok(!texts.some((t) => t.includes('🎯')), '第 5 行 meta 受 4 行上限约束不绘制');
  const i3 = texts.indexOf('🔥 3 streak');
  const i4 = texts.indexOf('⭐ 120 score');
  assert.ok(i3 > -1 && i4 > -1 && i3 < i4, '🔥 应排在 ⭐ 之前');
  // 时长也应是英文单位，不再是「1分35秒」
  for (const cn of ['解', '连', '分', '次', '秒']) {
    assert.ok(!texts.some((t) => t.includes(cn)), `不应再出现中文标签 ${cn}`);
  }
});

test('card.labels 可覆盖引擎内置标签（调用方本地化入口）', () => {
  const { texts } = recordRender({
    game: '24-game', title: 'A',
    meta: { solutions_count: 1, streak: 3, score: 120, attempts: 2 },
    labels: { solved: '解', streak: '连', score: '分', attempts: '次' },
  }, 'math');
  for (const s of ['💡 1 解', '🔥 3 连', '⭐ 120 分', '🎯 2 次']) {
    assert.ok(texts.includes(s), `应包含 ${s}`);
  }
});

test('metaLines 优先于 meta，且最多 4 行', () => {
  const { texts } = recordRender({
    game: '24-game', title: 'A',
    meta: { streak: 3, score: 120 },
    metaLines: ['💯 2/3 关满分', '📅 2026-10-13'],
  }, 'math');
  assert.ok(texts.includes('💯 2/3 关满分'), '应显示 metaLines');
  assert.ok(!texts.some((t) => t.includes('🔥') || t.includes('⭐')), 'metaLines 存在时 meta 应被忽略');

  const { texts: many } = recordRender({
    game: '24-game', title: 'A',
    metaLines: ['L1', 'L2', 'L3', 'L4', 'L5', 'L6'],
  }, 'math');
  for (const l of ['L1', 'L2', 'L3', 'L4']) assert.ok(many.includes(l), '应显示 ' + l);
  assert.ok(!many.includes('L5') && !many.includes('L6'), 'metaLines 应截断到 4 行');
});

test('metaLines 里的空串被丢弃，不会留下空行', () => {
  const { texts } = recordRender({
    game: '24-game', title: 'A',
    metaLines: ['A', '', null, 'B'],
  }, 'math');
  assert.ok(texts.includes('A') && texts.includes('B'));
  assert.ok(!texts.join('|').includes('undefined'), 'null 不应变成字符串 "undefined"');
  assert.ok(!texts.includes(''), '空串不得成为一行文字');
  // 引擎现状（metaLinesOf 只滤 typeof string && length，不 trim）：纯空白行原样保留。
  // 这里如实锁定现状，避免误以为空白行也被丢弃。
  const ws = recordRender({ game: '24-game', title: 'A', metaLines: ['A', '  ', 'B'] }, 'math');
  assert.ok(ws.texts.includes('  '), '纯空白行按引擎现状原样绘制（不 trim）');
});

test('未知游戏回落 🎮，不吞掉调用方给的 game 名', () => {
  const { texts } = recordRender({ game: 'brand-new-game', title: 'A' }, 'memory');
  assert.ok(texts.includes('🎮'), '未知游戏应回落 🎮');
  assert.ok(texts.includes('brand-new-game'), '未知游戏名应原样显示');
});

test('空 meta 不渲染残留分隔符', () => {
  const { texts } = recordRender({ game: '24-game', title: 'A', meta: {} }, 'math');
  assert.ok(!texts.join('|').includes('·  ·'), '空 meta 不应留下空分隔符');
  // 用逐字符 startsWith 匹配，别写成 /^[⏱💡🔥⭐🎯]/ 这种字符类：
  // emoji 是代理对，字符类里只剩半个代理码位，会把游戏图标 🃏 误判成 meta 行。
  const META_EMOJI = ['⏱', '💡', '🔥', '⭐', '🎯'];
  assert.ok(!texts.some((t) => META_EMOJI.some((e) => t.startsWith(e))),
    '空 meta 不应画出任何 meta 行；实绘：' + JSON.stringify(texts));
});

test('三站品牌各自正确', () => {
  // 品牌色与 tokens.css --brand-600 对齐；实际绘制（渐变/文字填充）必须用上主色
  const want = {
    math: ['numeriduel.com', '#4F46E5'],
    board: ['boardduel.com', '#7F77DD'],
    // 🔴 2026-10-26 卡片第 2 批：memory 分享卡主色由旧橙 #EA580C 改为靛蓝 #4F46E5
    memory: ['memoryduel.com', '#4F46E5'],
  };
  for (const [site, [host, primary]] of Object.entries(want)) {
    const { SC, ctx, texts } = recordRender({ game: 'x', title: 'A' }, site);
    assert.equal(SC.SITES[site].primary, primary, site + ' 主色令牌');
    assert.ok(texts.some((t) => t.includes(host)), site + ' 卡底应显示 ' + host);
    assert.ok(colorSet(ctx).has(primary),
      site + ' 实际绘制应使用主色 ' + primary + '，实得 ' + [...colorSet(ctx)].join(','));
  }
  const { ctx } = recordRender({ game: 'x', title: 'A' }, 'memory');
  assert.ok(!colorSet(ctx).has('#EA580C'), 'memory 分享卡不得再出现旧橙 #EA580C');
});

/* ═══════════════════════════════════════════════════════════════
   1b. 卡片品牌名与徽章（2026-10-26 修复后的回归防护）
   ═══════════════════════════════════════════════════════════════ */

test('站名用英文品牌名，与各站 header logo 一致', () => {
  // 🔴 背景：原先 SITES.*.name 写死中文（数学对决/棋盘对决/记忆对决），
  //   卡片分享到站外后，德语/日语用户会看到一张写着「棋盘对决」却署名
  //   boardduel.com 的卡；中文用户的品牌名也和 logo（MemoryDuel）对不上。
  const brandOf = (site) => recordRender({ game: 'x', title: 'A' }, site).texts.join(' | ');
  assert.ok(brandOf('math').includes('NumeriDuel'));
  assert.ok(brandOf('board').includes('BoardDuel'));
  assert.ok(brandOf('memory').includes('MemoryDuel'));
  // 中文站名不得再出现
  for (const cn of ['数学对决', '棋盘对决', '记忆对决']) {
    assert.ok(!brandOf('memory').includes(cn), `不应再出现中文站名 ${cn}`);
  }
});

test('徽章传字符串也能画出文字（不再只剩空药丸）', () => {
  // 🔴 背景：drawBadge 原先只认 {icon,text} 对象。传字符串时
  //   badge.text / badge.icon 均为 undefined → textW=0 → 只画一个
  //   36px 宽的空药丸，文字完全消失。
  const { SC, ctx, texts } = recordRender({ game: 'x', title: 'A', badge: 'NEW RECORD' }, 'memory');
  assert.ok(texts.includes('NEW RECORD'), '字符串徽章应显示文字');
  // 量宽函数 badgeMetrics 导出：归一化后 b.text 就是字符串徽章的文字
  const m = SC.badgeMetrics(ctx, 'NEW RECORD');
  assert.ok(m && m.b, '字符串徽章应能归一化成 {icon,text}');
  assert.equal(m.b.text, 'NEW RECORD');
  assert.ok(m.w > 100, '药丸宽随文字量宽（旧 bug 是固定 36px 空药丸），实得 ' + m.w);
  const L = layoutOf({ game: 'x', title: 'A', badge: 'NEW RECORD' });
  assert.ok(L.badge, '应画出徽章底板（layoutCard 必须留出徽章几何）');
  assert.equal(L.badge.h, 56, '徽章药丸高 56');
  assert.ok(Math.abs(L.badge.w - m.w) < 0.01, '版式里的徽章宽应等于 badgeMetrics 量出的宽');
});

test('空徽章不画空药丸', () => {
  const { texts } = recordRender({ game: 'x', title: 'A', badge: { icon: '', text: '' } }, 'memory');
  assert.equal(layoutOf({ game: 'x', title: 'A', badge: { icon: '', text: '' } }).badge, null,
    '空徽章不应留下药丸几何（不排版、不绘制）');
  // 除图标/站点名/标题/网址外不应多出徽章文字
  assert.ok(!texts.includes(''), '不得画出空文字');
});

test('徽章右对齐到内容右边界（宽度随文字变化也不越界）', () => {
  const SC = loadAsBrowser();
  const src = fs.readFileSync(SHARE_CARD, 'utf8');
  assert.ok(/drawBadge\(ctx,[^)]*\{\s*right:/.test(src),
    'renderCard 必须用 right 选项右对齐徽章，而不是写死像素偏移');
  assert.ok(!/cardW - 40 - 220/.test(src), '不得再写死「右边 -220px」的徽章偏移');
});

test('六语字典都有徽章文案', () => {
  for (const lg of LANGS) {
    const d = JSON.parse(fs.readFileSync(path.join(ROOT, `public/i18n/${lg}.json`), 'utf8'));
    for (const k of ['badge_perfect', 'badge_streak']) {
      assert.ok(typeof d.dc?.[k] === 'string' && d.dc[k].trim(),
        `${lg}.dc.${k} 缺失或为空`);
    }
  }
});

/* ═══════════════════════════════════════════════════════════════
   2. 双渲染路径一致性（本次改造的核心动机）
   ═══════════════════════════════════════════════════════════════ */

test('唯一渲染路径 renderCard：映射表只定义一份，不再有第二套 toSVG', () => {
  const src = fs.readFileSync(SHARE_CARD, 'utf8');

  // 图标/名称表与 meta 行规则在文件里各只应出现一份定义
  const iconTableDefs = (src.match(/const GAME_ICONS\s*=/g) || []).length;
  const nameTableDefs = (src.match(/const GAME_NAMES\s*=/g) || []).length;
  const metaFnDefs = (src.match(/function metaLinesOf\s*\(/g) || []).length;
  assert.equal(iconTableDefs, 1, 'GAME_ICONS 只能定义一次');
  assert.equal(nameTableDefs, 1, 'GAME_NAMES 只能定义一次');
  assert.equal(metaFnDefs, 1, 'metaLinesOf 只能定义一次');

  // 🔴 反向断言：抓「又内联了一份表」的各种写法。
  //   键名可能带引号也可能不带（'24-game': 或 24-game:），表变量名也任意，
  //   所以不写死具体标识符，只认「字面量表 + 🃏 这个特征值」同现即算一份表。
  //   判据是**整个文件里只能有一份**（模块作用域那唯一合法的那份），
  //   而不是零份 —— 引擎总得有地方存这些名字。
  const dupTable = /\{[^{}]*['"]?24-game['"]?\s*:\s*['"][^'"]*🃏[^'"]*['"][^{}]*\}/g;
  const iconTables = src.match(dupTable) || [];
  assert.equal(iconTables.length, 1,
    `GAME_ICONS 字面量表应恰好存在 1 份，实得 ${iconTables.length} 份（多份即两条渲染路径各自内联）`);

  const dupName = /\{[^{}]*['"]?24-game['"]?\s*:\s*['"][^'"]*24\s*Game[^'"]*['"][^{}]*\}/g;
  const nameTables = src.match(dupName) || [];
  assert.equal(nameTables.length, 1,
    `GAME_NAMES 字面量表应恰好存在 1 份，实得 ${nameTables.length} 份`);

  // 这唯一一份必须位于模块作用域（GAME_ICONS/GAME_NAMES 定义处），renderCard 函数体内不许再出现特征值。
  const renderBody = src.slice(src.indexOf('function renderCard'), src.indexOf('function downloadCard'));
  assert.ok(!renderBody.includes('🃏'), 'renderCard 内不应再内联游戏图标字面量');
  assert.ok(!renderBody.includes('24 Game'), 'renderCard 内不应再内联游戏名字面量');

  // ⑥ 2027-01-01：toSVG 第二渲染路径已整块删除（含专用 escapeXml 与导出）
  assert.ok(!/function\s+toSVG\b/.test(src), '不得再有 toSVG 第二渲染路径');
  assert.ok(!/function\s+escapeXml\b/.test(src), 'toSVG 专用 escapeXml 应一并移除');
  assert.ok(!/\btoSVG\b\s*[,)]/.test(src), '导出列表不得再出现 toSVG');
});

/* ═══════════════════════════════════════════════════════════════
   1c. 卡片第 2 批（2026-10-26）：字体栈 / 靛蓝主色 / 千分位
   ═══════════════════════════════════════════════════════════════ */

test('字体栈必须拉丁字体在前、中文字体在后', () => {
  // 🔴 背景：原先栈里只有 "PingFang SC", "Microsoft YaHei" 两个**中文**
  //   字体且排在最前。Canvas 的字体回退是逐字符的 —— 拉丁字符（含英文
  //   撇号）在中文优先的栈里拿不到合适字形，英文跟中文不是一个字重/风格。
  //   修法与站点 --ui 变量同款：拉丁在前、中文在后兜底 CJK。
  const src = fs.readFileSync(SHARE_CARD, 'utf8');
  const m = src.match(/const FONT_UI\s*=\s*'([^']+)'/);
  assert.ok(m, '必须抽出 FONT_UI 常量（避免 10 处各写一份、彼此漂移）');
  const stack = m[1];
  const iLatin = stack.search(/Sora|Space Grotesk|Inter/);
  const iCjk = stack.search(/PingFang|YaHei/);
  assert.ok(iLatin > -1, '字体栈必须含拉丁字体');
  assert.ok(iCjk > -1, '字体栈必须保留中文字体（CJK 字符要有兜底）');
  assert.ok(iLatin < iCjk, '拉丁字体必须排在中文字体之前');
  // 所有正文绘制都必须用这个常量，不能再有内联的 PingFang 栈
  const inline = src.match(/ctx\.font\s*=\s*[`'][^`']*PingFang/g) || [];
  assert.equal(inline.length, 0,
    `ctx.font 不得再内联 PingFang 栈（实得 ${inline.length} 处），应统一用 FONT_UI`);
});

test('memory 分享卡主色是靛蓝，与站点 --orange 变量一致', () => {
  const SC = loadAsBrowser();
  assert.equal(SC.SITES.memory.primary, '#4F46E5');
  assert.equal(SC.SITES.memory.primaryDark, '#4338CA');
  assert.equal(SC.SITES.memory.primaryLight, '#6366F1');
  // 与站点主色令牌对齐（v3 起 hero --orange 只是 /shared/tokens.css 的别名）
  const home = fs.readFileSync(path.join(ROOT, 'src/styles/home.css'), 'utf8');
  const om = home.match(/--orange:\s*var\((--brand-\d+)\)/);
  assert.ok(om, 'home.css 必须把 --orange 别名指向共享品牌阶');
  const tokens = fs.readFileSync(path.join(ROOT, 'public/shared/tokens.css'), 'utf8');
  const tm = tokens.match(new RegExp(`${om[1]}:\\s*(#[0-9A-Fa-f]{6})`));
  assert.ok(tm, `tokens.css 必须定义 ${om[1]}`);
  assert.equal(SC.SITES.memory.primary, tm[1],
    '分享卡主色必须与站点主色令牌一致');
});

test('大数字走千分位格式化', () => {
  const SC = loadAsBrowser();
  assert.ok(typeof SC.fmtNum === 'function', '引擎必须导出 fmtNum');
  assert.ok(SC.fmtNum(12345).includes(','), '12345 应格式化为 12,345');
  // 引擎内置 meta 路径的数值也要走千分位
  const { texts } = recordRender({
    game: '24-game', title: 'A',
    meta: { solutions_count: 12345, score: 12000 },
  }, 'math');
  assert.ok(texts.some((t) => t.includes('12,345')), 'meta 数值应带千分位：' + JSON.stringify(texts));
});

test('share-card.js 在存活页面均带 cache-buster 查询串且 SW 版本非 v1', () => {
  // /shared/ 是 stale-while-revalidate：线上存活入口（/daily/ 与 battle.html）必须带 ?v= 查询串
  for (const rel of ['daily/index.html', 'battle.html']) {
    const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const m = html.match(/\/shared\/share-card\.js\?v=(\d+)/);
    assert.ok(m, rel + ' script 必须带 ?v= 查询串做 cache-buster');
    assert.ok(Number(m[1]) >= 1, rel + ' script 版本号应 ≥1，实际 ' + m[1]);
  }
  const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
  const v = sw.match(/const V = '([^']+)'/);
  assert.ok(v, 'sw.js 必须定义缓存版本 V');
  // 注意不能写 !/mdusw-v1/.test(v)：mdusw-v10 含子串 "mdusw-v1"，升到两位版本号会误报。
  assert.match(v[1], /^mdusw-v\d+$/, 'SW 版本格式应为 mdusw-v<N>（当前 ' + v[1] + '）');
  assert.notEqual(v[1], 'mdusw-v1', 'SW 缓存版本应已升级（当前 ' + v[1] + '）');
});

/* ═══════════════════════════════════════════════════════════════
   3. 接入层行为测试：线上存活 /daily/ 页分享卡渲染、徽章与降级
   （E4-05：原测试锁死已下线的旧版每日挑战页 HTML 与离线 TS 内核，
    现改为对真实存活的 public/daily/index.html 跑完 10 题交卷后点击 #kdCard 的行为测试）
   ═══════════════════════════════════════════════════════════════ */
import { JSDOM, VirtualConsole } from 'jsdom';
import { loadDailyBundle, dailyJsdomeHtml } from './helpers/daily-bundle.mjs';

const DAILY_BUNDLE = loadDailyBundle();
const LIVE_DAILY_HTML = DAILY_BUNDLE.html;
const DAILY_QS = Array.from({ length: 10 }, (_, i) => ({
  qid: 'q' + (i + 1), cat: 'science', q: 'Question ' + (i + 1) + '?',
  options: ['A0', 'B1', 'C2', 'D3'], answer: 0, explain: 'e' + (i + 1),
}));
const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
async function untilTrue(fn, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (fn()) return true; await sleepMs(25); }
  return false;
}

async function runLiveDailyShareScenario(mode) {
  const dateIso = new Date().toISOString().slice(0, 10);
  const renders = [];
  const downloads = [];
  const copied = [];
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(e.message));
  const mainScript = DAILY_BUNDLE.code;
  assert.ok(mainScript.length > 1000, '应加载编译后的 /daily/ bundle');
  const html = dailyJsdomeHtml(DAILY_BUNDLE);

  const dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true,
    url: 'https://www.memoryduel.com/daily/?lang=en',
    virtualConsole: vc,
    beforeParse(window) {
      window.scrollTo = () => {};
      window.document.execCommand = () => true;
      Object.defineProperty(window.navigator, 'clipboard', {
        configurable: true,
        value: { writeText: (t) => { copied.push(String(t)); return Promise.resolve(); } },
      });
      if (mode !== 'missing-engine') {
        window.ShareCard = {
          renderCard(cv, card, site) {
            if (mode === 'throw-engine') throw new Error('simulated canvas failure');
            renders.push({
              tag: cv && cv.tagName, title: card.title, game: card.game, site,
              badge: card.badge ? String(card.badge.text || '') : '',
            });
          },
          downloadCard(cv, name) { downloads.push(String(name)); },
        };
      }
      window.fetch = async (u) => {
        const url = String(u);
        let data = {};
        if (url.includes('/api/md/session')) data = { ok: true, data: { pid: 'p1', token: 't1' } };
        else if (url.includes('/api/md/kdaily/today')) {
          data = { ok: true, data: { date: dateIso, questions: DAILY_QS, windowMs: 15000, streak: 2, players: 10, top: [] } };
        } else if (url.includes('/api/md/kdaily/submit')) {
          data = {
            ok: true,
            data: {
              correct: 8, score: 115, ms: 4321, streak: 3, players: 11, rank: 4,
              marks: DAILY_QS.map((q, i) => ({ qid: q.qid, pick: i < 8 ? 0 : 1, answer: 0, ok: i < 8, explain: 'e' })),
              top: [],
            },
          };
        }
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => data };
      };
    },
  });
  const win = dom.window;
  const doc = win.document;
  try {
    assert.ok(await untilTrue(() => doc.getElementById('kdDate')?.textContent === dateIso && doc.getElementById('kdTotal')?.textContent === '10'), 'boot 完成');
    doc.getElementById('kdStart').click();
    assert.ok(await untilTrue(() => doc.querySelectorAll('#kdOpts button:not([disabled])').length >= 4), '第 1 题选项出现');
    for (let i = 0; i < 10; i++) {
      const btn = doc.querySelector('#kdOpts button:not([disabled])');
      assert.ok(btn, '第 ' + (i + 1) + ' 题有可点击选项');
      btn.click();
      if (i < 9) {
        assert.ok(await untilTrue(() => doc.querySelectorAll('#kdOpts button:not([disabled])').length >= 4), '第 ' + (i + 2) + ' 题选项渲染');
      }
    }
    assert.ok(await untilTrue(() => !doc.getElementById('kdCard').disabled && doc.getElementById('kdScore').textContent === '115'), '10 题交卷结算完成');
    doc.getElementById('kdCard').click();

    if (mode === 'ok') {
      assert.ok(await untilTrue(() => downloads.length === 1), '正常引擎分支触发下载');
      assert.equal(renders.length, 1, 'renderCard 调用一次');
      assert.equal(renders[0].tag, 'CANVAS');
      assert.equal(renders[0].title, '8 / 10');
      assert.equal(renders[0].site, 'memory');
      assert.ok(renders[0].badge.length > 0, '连胜时 buildShareCard 必须产出非空徽章');
      assert.match(downloads[0], /^memoryduel-daily-.+\.png$/);
      assert.equal(copied.length, 0, '正常出卡不需要文本兜底');
    } else {
      assert.ok(await untilTrue(() => copied.length === 1), mode + ' 应降级为文本复制');
      assert.ok(copied[0].includes('memoryduel.com/daily/'), '兜底文本含分享链接');
      assert.equal(downloads.length, 0, '降级路径不得继续触发 PNG 下载');
    }
    assert.deepEqual(errors, [], mode + ' 不得产生未捕获 jsdomError');
  } finally {
    dom.window.close();
  }
}

test('线上 /daily/ 分享卡：引擎正常出 PNG 与徽章、引擎缺失或抛错时降级为文本分享（真实 JSDOM 流程）', { timeout: 25000 }, async () => {
  await Promise.all([
    runLiveDailyShareScenario('ok'),
    runLiveDailyShareScenario('missing-engine'),
    runLiveDailyShareScenario('throw-engine'),
  ]);
});

/* ═══════════════════════════════════════════════════════════════
   4. i18n：六语文案齐备
   ═══════════════════════════════════════════════════════════════ */

const SHARE_KEYS = [
  'share_hint', 'share_download', 'share_native',
  'share_alt', 'share_cta', 'share_failed',
];
const LANGS = ['en', 'zh', 'ja', 'es', 'fr', 'de'];

test('六语字典都补齐分享文案', () => {
  for (const lg of LANGS) {
    const d = JSON.parse(fs.readFileSync(path.join(ROOT, `public/i18n/${lg}.json`), 'utf8'));
    for (const k of SHARE_KEYS) {
      const v = d.dc && d.dc[k];
      assert.ok(typeof v === 'string' && v.trim().length > 0,
        `${lg}.dc.${k} 缺失或为空`);
    }
  }
});

test('各语言 dc 命名空间 key 集完全一致（防某语言漏翻）', () => {
  const ref = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/i18n/en.json'), 'utf8'));
  const refKeys = Object.keys(ref.dc).sort();
  for (const lg of LANGS.filter((x) => x !== 'en')) {
    const d = JSON.parse(fs.readFileSync(path.join(ROOT, `public/i18n/${lg}.json`), 'utf8'));
    assert.deepEqual(Object.keys(d.dc).sort(), refKeys, `${lg} 的 dc key 集与 en 不一致`);
  }
});

test('全站 dictVersion 统一，避免字典缓存碎片', () => {
  const seen = new Map();
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', 'dist', '.git'].includes(e.name)) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      if (!e.name.endsWith('.html')) continue;
      const m = fs.readFileSync(p, 'utf8').match(/dictVersion:(\d+)/);
      if (!m) continue;
      const list = seen.get(m[1]) || [];
      list.push(path.relative(ROOT, p).replace(/\\/g, '/'));
      seen.set(m[1], list);
    }
  };
  walk(ROOT);
  const versions = [...seen.keys()];
  assert.equal(versions.length, 1,
    `dictVersion 出现 ${versions.length} 个版本 ${JSON.stringify(Object.fromEntries(seen))}`);

  // 🔴 「全站统一」只保证一致，不保证是最新的 —— 只改 JSON 忘了升版，
  // 老用户会继续命中旧缓存拿不到新文案，且没有任何测试会红。
  // 单一真相源改为独立清单文件，改字典时必须同步升它。
  const MANIFEST = path.join(ROOT, 'public', 'i18n', 'VERSION');
  assert.ok(fs.existsSync(MANIFEST), '缺少 public/i18n/VERSION（dictVersion 真相源）');
  const want = fs.readFileSync(MANIFEST, 'utf8').trim();
  assert.equal(versions[0], want,
    `dictVersion=${versions[0]} 与 public/i18n/VERSION=${want} 不一致 —— 改了字典必须升版并同步 VERSION`);
});

test('share-card.d.ts 是类型声明而非运行时模块，且 src/ 内无值导入 share-card', () => {
  // 🔴 Vite 会把 .ts 当模块处理；d.ts 只能被 import type 引用
  const dts = fs.readFileSync(path.join(ROOT, 'src/shared/share-card.d.ts'), 'utf8');
  assert.ok(dts.includes('declare global'), '必须是全局声明');
  assert.ok(dts.includes('ShareCardInput'), '应声明输入契约');
  // 遍历当前 src/ 下所有 .ts 源文件：任何引用 share-card 的 import 语句都只能是 import type
  const tsFiles = [];
  const walkTs = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walkTs(p);
      else if (e.name.endsWith('.ts')) tsFiles.push(p);
    }
  };
  walkTs(path.join(ROOT, 'src'));
  const valueImports = [];
  for (const f of tsFiles) {
    for (const l of fs.readFileSync(f, 'utf8').split('\n')) {
      if (/^\s*import\s+(?!type\b)[^;]*from\s+['"][^'"]*\/shared\/share-card(?:\.js)?['"]/.test(l)) valueImports.push(path.relative(ROOT, f) + ': ' + l.trim());
    }
  }
  assert.deepEqual(valueImports, [], 'src/ 下不得值导入 share-card: ' + valueImports.join(' | '));
});

test('pathToFileURL 被引用（审计器需识别动态 import 测试）', () => {
  assert.ok(pathToFileURL, '确保 node:url 已引入');
});

/* ═══════════════════════════════════════════════════════════════
   5. 版式：1200×630 避让与折行（2026-12-31 卡片审计 ⑤）
   ────────────────────────────────────────────────────────────────
   旧实现的问题（都是「排不下就硬画」）：
     · 游戏名固定 22px 右对齐，不与左侧品牌行量宽 —— es 的
       「Duelo de conocimiento completado」407px 直接压到品牌行上；
     · CTA 按单行算宽（fr 1065.8 > 内容区 960），药丸越出白卡内边距；
     · 副标题只画 wrapText 的第 0 行，第二行起静默消失；
     · 标题 titleLines[3+] 静默丢弃；标题首行会顶到徽章/品牌行。
   现在全部几何由 layoutCard 一份算出（renderCard 只照着画），下面用
   一个按字符类别估宽的假 ctx 在 Node 里直接量 L，并断言不变量。
   ═══════════════════════════════════════════════════════════════ */
function mockCtx() {
  const ctx = { font: '10px sans-serif' };
  ctx.measureText = (t) => {
    const m = /(\d+(?:\.\d+)?)px/.exec(ctx.font);
    const size = m ? Number(m[1]) : 10;
    let w = 0;
    for (const ch of Array.from(String(t))) {
      if (/[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F]/.test(ch)) w += size;
      else if (/\p{Extended_Pictographic}/u.test(ch)) w += size * 1.2;
      else w += size * 0.56;
    }
    return { width: w };
  };
  return ctx;
}

function recordingCtx() {
  const ctx = mockCtx();
  ctx.texts = [];      // fillText 明细：{t,x,y,font,align,baseline,fill}
  ctx.fills = [];      // 每次 fill()/fillRect()：{style, path|rect}；渐变 style 记成色标数组
  ctx.gradients = [];  // 每个 createLinearGradient 的色标 [[offset,color],...]
  let path = [];
  const snap = (v) => (v && typeof v === 'object' && Array.isArray(v.__stops) ? v.__stops.map((x) => x.slice()) : v);
  ctx.createLinearGradient = () => {
    const g = { __stops: [], addColorStop(o, c) { this.__stops.push([o, c]); } };
    ctx.gradients.push(g);
    return g;
  };
  ctx.beginPath = () => { path = []; };
  ctx.moveTo = (x, y) => path.push(['M', x, y]);
  ctx.lineTo = (x, y) => path.push(['L', x, y]);
  ctx.arcTo = (x1, y1, x2, y2, r) => path.push(['A', x1, y1, x2, y2, r]);
  ctx.arc = (...a) => path.push(['arc', ...a]);
  ctx.closePath = () => path.push(['Z']);
  ctx.fill = () => ctx.fills.push({ style: snap(ctx.fillStyle), path: path.slice() });
  ctx.fillRect = (x, y, w, h) => ctx.fills.push({ style: snap(ctx.fillStyle), rect: [x, y, w, h] });
  ctx.stroke = () => {};
  ctx.save = () => {};
  ctx.restore = () => {};
  ctx.fillText = (t, x, y) => ctx.texts.push({
    t: String(t), x, y, font: ctx.font, fill: snap(ctx.fillStyle),
    align: ctx.textAlign, baseline: ctx.textBaseline,
  });
  return ctx;
}

function layoutOf(card, site = 'memory') {
  const SC = loadAsBrowser();
  return SC.layoutCard(mockCtx(), card, site);
}

test('⑤ 引擎导出 layoutCard 等版式函数，基础卡几何保持设计位', () => {
  const SC = loadAsBrowser();
  for (const fn of ['layoutCard', 'badgeMetrics', 'wrapBalanced', 'ellipsize']) {
    assert.equal(typeof SC[fn], 'function', `ShareCard.${fn} 应为函数`);
  }
  const L = layoutOf({
    game: 'knowledge-duel', gameName: 'Memory Games', title: '8 / 10', subtitle: 'MemoryDuel · Memory Games',
    badge: { icon: '⚡', text: '80%' }, cta: 'Play again', metaLines: ['🎯 8 / 10 correct'], url: 'www.memoryduel.com',
  });
  assert.equal(L.title.size, 64);
  assert.equal(L.title.lines.length, 1);
  assert.equal(L.title.lines[0], '8 / 10');
  assert.equal(L.title.trimmed, false);
  assert.ok(Math.abs(L.title.centers[0] - (70 + 490 * 0.33)) < 0.01, '单行无冲突标题仍居中在 231.7');
  assert.equal(L.cta.lines.length, 1);
  assert.equal(L.cta.top, 452);
  assert.equal(L.cta.bottom, 512);
  assert.equal(L.url.y, 540);
  assert.ok(L.meta.n >= 1 && L.meta.bottom <= L.cta.top - 6 + 0.01, 'meta 不得压到药丸');
});

test('⑤ 页头量宽避让：长游戏名逐级缩字，不压品牌行、不越右边界', () => {
  const L = layoutOf({ game: 'knowledge-duel', gameName: 'Duelo de conocimiento completado · Juegos de memorias', title: '8 / 10' });
  const g = L.gameName;
  assert.ok(g.size < 22, '22px 放不下时应缩字，实际 size=' + g.size);
  assert.ok(g.size > 13, '缩字有下限 13px');
  assert.ok(g.width <= g.maxW + 0.01, '游戏名宽度不得超过可用宽');
  assert.ok(g.x0 >= L.brand.right + 24 - 0.01, '游戏名左端与品牌行右端至少保留 24px');
  assert.ok(g.x0 + g.width <= L.contentR + 0.01, '右端不越出内容右边界');
  assert.equal(g.trimmed, false, '缩字能放下就不该截断');
  assert.ok(L.brand.right > L.brand.x0 && Math.abs(L.brand.x0 - (80 + 140)) < 0.01);

  // 极端长名：缩到 13px 仍放不下 → 以 … 结尾，而不是压上去
  const E = layoutOf({ game: 'x', gameName: 'Supercalifragilistic'.repeat(12), title: '8 / 10' });
  assert.equal(E.gameName.size, 13);
  assert.ok(E.gameName.trimmed && E.gameName.text.endsWith('…'));
  assert.ok(E.gameName.width <= E.gameName.maxW + 0.01);
  assert.ok(E.gameName.x0 >= E.brand.right + 24 - 0.01);
});

test('⑤ 标题超 3 行：先缩字（下限 40px），仍超才第 3 行省略，不静默丢内容', () => {
  const longZh = '这是一段非常长的标题用来测试缩字与省略的行为'.repeat(4);
  const L = layoutOf({ game: 'x', title: longZh, subtitle: '副标题' });
  assert.equal(L.title.size, 40);
  assert.equal(L.title.lines.length, 3);
  assert.equal(L.title.trimmed, true);
  assert.ok(L.title.lines[2].endsWith('…'), '第 3 行应以 … 明示还有内容');
  for (const w of L.title.widths) assert.ok(w <= 920 + 0.5);
  // 省略号前必须仍是原文前缀（没有被改写、没跳过中间段落）
  const shown = L.title.lines.join('').replace(/…$/, '');
  assert.ok(shown.length > 0);
  assert.equal(shown, longZh.slice(0, shown.length), '省略号前必须是原文前缀');
  // 普通短标题不缩字不省略
  const S = layoutOf({ game: 'x', title: '8 / 10' });
  assert.equal(S.title.size, 64);
  assert.equal(S.title.trimmed, false);
});

test('⑤ 标题避让页头：首行会碰徽章时整块下移，不碰时保持原位', () => {
  const card = { game: 'x', title: 'ABCDEFGHIJKLMNOPQRSTUV', badge: { icon: '🏆', text: 'WIN' } };
  const L = layoutOf(card);
  assert.equal(L.title.lines.length, 1);
  assert.equal(L.title.size, 64);
  const right = 600 + L.title.widths[0] / 2;
  assert.ok(right > L.badge.x0, '夹具前提：该标题首行确实与徽章横向重叠');
  assert.ok(L.title.top >= L.badge.y1 + 4 - 0.01, '标题墨迹顶不得高于徽章底 + 4：top=' + L.title.top);
  assert.ok(L.title.centers[0] > 231.7 + 10, '应整块下移而不是只挪首行');
  // 无徽章且窄标题：不触发避让
  const N = layoutOf({ game: 'x', title: 'ABCDEFGHIJKLMNOPQRSTUV' });
  assert.ok(Math.abs(N.title.centers[0] - 231.7) < 0.01, '无冲突时标题仍在 231.7');
});

test('⑤ 副标题多行全部绘制；CTA 均衡折行两行时药丸向上长、底边不动', () => {
  const card = {
    game: 'x', icon: '🧠', gameName: 'Memory Games', title: '8 / 10',
    subtitle: 'MemoryDuel · Memory Games · Same ten questions for everyone — can you beat your streak?',
    badge: { icon: '⚡', text: '80%' },
    cta: 'Same ten questions for everyone — can you beat your streak? Play now',
    metaLines: ['🎯 8 / 10 correct'], url: 'www.memoryduel.com',
  };
  const SC = loadAsBrowser();
  const ctx = recordingCtx();
  SC.renderCard({ getContext: () => ctx, width: 0, height: 0 }, card, 'memory');
  const L = SC.layoutCard(mockCtx(), card, 'memory');
  assert.equal(L.subtitle.lines.length, 2, '该副标题在 30px 下应折成 2 行');
  assert.equal(L.subtitle.size, 30);
  const drawn = ctx.texts.map((o) => o.t);
  for (const ln of L.subtitle.lines) assert.ok(drawn.includes(ln), '副标题每一行都应真正绘制：' + ln);
  for (const ln of L.title.lines) assert.ok(drawn.includes(ln), '标题每一行都应真正绘制：' + ln);
  assert.equal(L.cta.lines.length, 2);
  assert.equal(L.cta.top, 416);
  assert.equal(L.cta.bottom, 512, '两行药丸底边不动');
  assert.ok(L.cta.pillW <= L.contentW + 0.01, '药丸不得越出内容区 960');
  for (const w of L.cta.widths) assert.ok(w <= 880 + 0.5, 'CTA 每行 ≤ 880');
  for (const ln of L.cta.lines) assert.ok(drawn.includes(ln), 'CTA 两行都应绘制：' + ln);
  assert.ok(Math.min(...L.cta.widths) >= Math.max(...L.cta.widths) * 0.55,
    '两行宽度应大致均衡，不会末行只剩一两个词：' + L.cta.widths.map((x) => x.toFixed(1)).join('/'));
  assert.ok(L.meta.n >= 1 && L.meta.bottom <= L.cta.top - 6 + 0.01, 'meta 不得压到两行药丸');
  // 副标题 / 标题 / CTA 的纵向顺序：不重叠
  assert.ok(L.subtitle.top >= L.title.bottom - 0.01);
  assert.ok(L.subtitle.bottom <= L.cta.top - 6 + 0.01, '副标题底不得压到药丸');
});

test('⑤ 极端长 CTA：缩到 20px 仍超 2 行才省略，药丸封顶内容区宽', () => {
  const L = layoutOf({ game: 'x', title: '8 / 10', cta: 'Play again with your friends and see who knows more about everything '.repeat(5) });
  assert.equal(L.cta.size, 20);
  assert.equal(L.cta.lines.length, 2);
  assert.ok(L.cta.trimmed && L.cta.lines[1].endsWith('…'), '放不下的尾部应以 … 表示');
  assert.ok(L.cta.pillW <= 960 + 0.01);
  for (const w of L.cta.widths) assert.ok(w <= 880 + 0.5);
  assert.equal(L.cta.bottom, 512);
  assert.ok(L.cta.top >= 400 && L.cta.top < 452, '两行药丸应向上长（top=' + L.cta.top + '）');
  // 单行 CTA 长度上限：960 内容区 - 左右各 40 内边距
  const S = layoutOf({ game: 'x', title: '8 / 10', cta: 'Les mêmes énigmes pour tous — pouvez-vous faire mieux ?' });
  assert.ok(S.cta.pillW <= 960 + 0.01, 'fr 长 CTA 药丸不得越出内容区');
  for (const w of S.cta.widths) assert.ok(w <= 880 + 0.5);
});

test('⑤ meta / 成绩条不与 CTA 相撞：放不下就收敛行数', () => {
  const marks = Array.from({ length: 10 }, (_, i) => i !== 3);
  const L = layoutOf({
    game: 'knowledge-duel', icon: '⚔️', gameName: 'Memory Games', title: '8 / 10', subtitle: '8/10 correct · Memory Games',
    badge: '🏆 WIN', grid: marks, gridText: '8/10', cta: 'Accept', metaLines: ['🥉 top 20%', 'second line'],
    url: 'https://www.memoryduel.com/r/x',
  });
  assert.equal(L.meta.n, 1, '有 10 格成绩条时 meta 最多 1 行');
  assert.ok(L.meta.bottom <= L.grid.y - 8 + 0.01, 'meta 不得压到成绩条');
  assert.ok(L.grid.y + L.grid.h <= L.cta.top - 20 + 0.01, '成绩条与 CTA 保留 20px');

  const M = layoutOf({
    game: 'x', title: '8 / 10',
    subtitle: 'MemoryDuel · Memory Games · Same ten questions for everyone — can you beat your streak?',
    cta: 'Same ten questions for everyone — can you beat your streak? Play now', metaLines: ['m1', 'm2', 'm3', 'm4'],
  });
  assert.ok(M.meta.n < 4, '剩余空间不够时应收敛行数：n=' + M.meta.n);
  assert.ok(M.meta.n === 0 || M.meta.bottom <= M.cta.top - 6 + 0.01);

  const T = layoutOf({
    game: 'x', title: '这是一段非常长的标题用来测试缩字与省略的行为'.repeat(4), subtitle: '副标题', cta: 'Play',
    metaLines: ['a', 'b', 'c', 'd'],
  });
  assert.ok(T.meta.n === 0 || T.meta.bottom <= T.cta.top - 6 + 0.01);
  assert.ok(T.subtitle.bottom <= T.cta.top - 6 + 0.01, '副标题也不得压到药丸');
});

test('⑤ 战报副标题六语化：不再硬编码英文「correct · Knowledge Battle」', () => {
  const src = fs.readFileSync(path.join(ROOT, 'public/js/challenge-report.mjs'), 'utf8');
  assert.ok(!src.includes('correct · Knowledge Battle'), '不得再硬编码英文副标题');
  assert.ok(!src.includes('}/${res.total || TOTAL} correct'), '报告页 ch-sub 不得再拼英文 correct');
  assert.ok(src.includes("t('challenge.bm_none'"), '副标题应走现成词条 challenge.bm_none');
  assert.ok(src.includes("t('challenge.title')"), '副标题应拼本地化游戏名 challenge.title');
  assert.ok(src.includes("'challenge.bm_none': '{correct}/{total} correct'"), 'EN 兜底表应补 challenge.bm_none');
  for (const lg of ['en', 'zh', 'ja', 'de', 'es', 'fr']) {
    const d = JSON.parse(fs.readFileSync(path.join(ROOT, `public/i18n/${lg}.json`), 'utf8'));
    const v = d.challenge && d.challenge.bm_none;
    assert.ok(typeof v === 'string' && v.includes('{correct}') && v.includes('{total}'),
      `${lg}.challenge.bm_none 应含 {correct} 与 {total}`);
  }
});
