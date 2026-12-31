/* ═══════════════════════════════════════════════════════════════
   MEM-REBOOT Wave 3 + P1-A + P1-B · 7 款游戏的刺激展示与作答 UI
   ───────────────────────────────────────────────────────────────
   严格按 P1-A 白名单契约（Solo / 房间同表）：
   · 刺激仅含 frames:[{t,...}] + 公开非答案字段；不得含静态 seq/digits/words/targets/deck
   · number-recall   : frames[{t,digit}]   → answer 数字字符串 /^[0-9]+$/
   · sequence-memory : grid, frames[{t,cell}], allowRepeat → answer 格号数组（逐位前缀）
   · chimp-test      : grid, frames[{t,cell,label}] → answer 格号数组，按 1..N 升序
   · emoji-ghost     : grid[], options[]  → answer 选项下标 0..3（找缺失项：选「没有出现过」的那个）
                                            绝不读取 stimulus.missing
   · color-recall    : grid, palette[], frames[{t,cell,color}], allowRepeat
                                          → answer 同形状前缀
   · word-recall     : lang, choices[], frames[{t,word}] → answer choices 下标数组
   · card-match      : rows, cols, sealedDeck[] → answer [[i,j], ...]，逐张 revealCard
   · T-019：顺序输入类提供 Undo / Restart；不做本地首错早停，首错位由服务端 verdict.score 给出
   · P1-B：12 色唯一色库 + 符号/色名冗余；roving tabindex；Word 已选态去 disabled；
     aria-label 动态 + aria-live；六语局内文案；锚点后预渲染作答骨架再切 Recall 提示
   ═══════════════════════════════════════════════════════════════ */

/* T-003/T-018：与后端 mem/config.js 唯一公式表逐字一致 */
export const NET_GRACE_MS = 500;
export const BEACON_GRACE_MS = 1000;
export const PER_WORD_MS = Object.freeze({
  en: 450, es: 450, fr: 450, de: 450, zh: 400, ja: 400,
});

/* T-020（视觉基调-P1.md §2.3）：12 色中亮色唯一色库与唯一几何符号 + 六语色名 */
export const COLOR_SWATCH_META = Object.freeze([
  { hex: '#FA4242', glyph: '●', zh: '朱红', en: 'vermilion', ja: '朱色', es: 'bermellón', fr: 'vermillon', de: 'Zinnober' },
  { hex: '#AE6A04', glyph: '▲', zh: '琥珀棕', en: 'amber brown', ja: '琥珀茶', es: 'ámbar', fr: 'ambre brun', de: 'Bernsteinbraun' },
  { hex: '#869310', glyph: '■', zh: '橄榄绿', en: 'olive', ja: 'オリーブ', es: 'oliva', fr: 'olive', de: 'Olivgrün' },
  { hex: '#3C871D', glyph: '◆', zh: '森绿', en: 'forest green', ja: '森緑', es: 'verde bosque', fr: 'vert forêt', de: 'Waldgrün' },
  { hex: '#22A054', glyph: '★', zh: '翠绿', en: 'emerald', ja: 'エメラルド', es: 'esmeralda', fr: 'émeraude', de: 'Smaragdgrün' },
  { hex: '#109352', glyph: '✚', zh: '青绿', en: 'teal', ja: '青緑', es: 'verde azulado', fr: 'vert bleuté', de: 'Blaugrün' },
  { hex: '#2D90D2', glyph: '▼', zh: '天蓝', en: 'sky blue', ja: '空色', es: 'azul cielo', fr: 'bleu ciel', de: 'Himmelblau' },
  { hex: '#2A78C6', glyph: '◇', zh: '钴蓝', en: 'cobalt', ja: 'コバルト', es: 'cobalto', fr: 'cobalt', de: 'Kobaltblau' },
  { hex: '#5F5FDD', glyph: '○', zh: '靛蓝', en: 'indigo', ja: 'インディゴ', es: 'índigo', fr: 'indigo', de: 'Indigoblau' },
  { hex: '#CB15F9', glyph: '△', zh: '品紫', en: 'magenta purple', ja: 'マゼンタ紫', es: 'púrpura magenta', fr: 'pourpre magenta', de: 'Magentaviolett' },
  { hex: '#E727C1', glyph: '□', zh: '洋红', en: 'orchid', ja: 'ラン色', es: 'orquídea', fr: 'orchidée', de: 'Orchideenrosa' },
  { hex: '#DD5F78', glyph: '☆', zh: '玫红', en: 'rose', ja: 'バラ色', es: 'rosa', fr: 'rose', de: 'Rosarot' },
]);

export function stimulusShowMs(stimulus, lang) {
  const s = stimulus || {};
  const len = Number(s.len) || 0;
  switch (s.game) {
    case 'number-recall': return Math.max(900, len * 300);
    case 'sequence-memory': return len * 570;
    /* P2-T059（制作人裁定 选 A）：展示时长升级为 max(1500, len × 320)，与后端 mem/config.js stimulusShowMs 同一张表 */
    case 'chimp-test': return Math.max(1500, len * 320);
    case 'emoji-ghost': return Math.max(1100, len * 240);
    case 'color-recall': return len * 570;
    case 'word-recall': {
      const lg = String(lang || s.lang || 'en').toLowerCase();
      return len * (PER_WORD_MS[lg] || PER_WORD_MS.en);
    }
    case 'card-match': return 250;
    default: return 0;
  }
}

export const GAME_META = Object.freeze({
  'sequence-memory': {
    title: 'Sequence Memory', short: 'Sequence', nameKey: 'md2.game_sequence_name',
    desc: 'Watch the 3×3 tiles flash, then tap them back in the exact order.',
    tag: '3×3 · ordered',
  },
  'number-recall': {
    title: 'Number Recall', short: 'Digits', nameKey: 'md2.game_number_name',
    desc: 'Memorize the digit string, then type it back exactly.',
    tag: '3–30 digits',
  },
  'chimp-test': {
    title: 'Chimp Test', short: 'Chimp Test', nameKey: 'md2.game_chimp_name',
    // D4：与统一后的 ordered 判分口径一致（先看数字位置 → 消失后按 1..N 升序点回）
    desc: 'Numbers 1…N flash on a 5×5 grid, then vanish. Tap their squares in order 1, 2, 3…',
    tag: '1…N ascending',
  },
  'emoji-ghost': {
    title: 'Emoji Recall', short: 'Emoji Recall', nameKey: 'md2.game_emoji_name',
    desc: 'Study the emoji set, then pick the one emoji that did NOT appear from four options.',
    tag: '4 choices',
  },
  'color-recall': {
    title: 'Color Recall', short: 'Color', nameKey: 'md2.game_color_name',
    desc: 'Colored tiles flash on a 3×3 grid, then vanish. Pick the color and tap its square in the same order.',
    tag: '3×3 · color + spot',
  },
  'word-recall': {
    title: 'Word Recall', short: 'Words', nameKey: 'md2.game_word_name',
    desc: 'Study an ordered list of words, then tap them back in the exact order from a shuffled pool with lookalike distractors.',
    tag: '6–40 words · ordered',
  },
  'card-match': {
    title: 'Card Match', short: 'Cards', nameKey: 'md2.game_card_name',
    desc: 'Flip cards to find every pair. Every mismatched flip costs points — remember the deck, not just the timer.',
    tag: '4×4 → 6×6 · pairs',
  },
});

export const LAUNCH_GAMES = Object.freeze([
  'sequence-memory', 'number-recall', 'chimp-test', 'emoji-ghost',
  'color-recall', 'word-recall', 'card-match',
]);

export const PHASE2_GAMES = Object.freeze([]);

/* ── T-016：六语局内文案字典（缺词回退英文，绝不输出裸 key） ── */
const UI_I18N = Object.freeze({
  en: {
    level: 'Level', memorize: 'Memorize…', recall_now: 'Recall now!',
    match_pairs: 'Match every pair!', shuffling: 'Shuffling the deck…',
    type_digits: 'Type {n} digits', digits_label: 'Digits you remember',
    submit: 'Submit', tap_tile: 'Tap tile {n} next · {c} / {t}',
    tap_chimp: 'Tap {n} next · {c} / {t}', submitted: 'Submitted · {c} / {t}',
    option: 'Option {n}', grid_cell: 'Grid cell {n}',
    pick_color: 'Pick a color, then tap its cell #{n} · {c} / {t}',
    color_chosen: '{color} chosen — tap its cell #{n} · {c} / {t}',
    color_keep: '{color} still selected — tap its cell #{n} · {c} / {t}',
    tap_word: 'Tap word {n} next · {c} / {t}',
    pairs_progress: 'Pairs {c} / {t} · mismatches {m}',
    undo: 'Undo last step', restart: 'Restart round',
    keyboard_hint: 'Arrow keys + Enter · 1–9 / QWE shortcuts',
    repeat_notice: 'Tiles may repeat in this level — tap a tile again whenever it appears.',
    card_face_down: 'Card {n}, face down', card_face_up: 'Card {n}, face up: {sym}',
    card_matched: 'Card {n}, matched: {sym}', remember_order: 'Remember the order…',
    word_step: 'Word {n} / {t}',
    digits_invalid: 'Enter exactly {n} digits (0–9).', input_invalid: 'Digits only — letters and symbols are ignored.',
    board_label: 'Memory board {n}×{n}',
    watch_seq: 'Watch the sequence: {seq}', watch_colors: 'Watch the colors: {seq}',
    watch_digits: 'Memorize these digits: {seq}', watch_numbers: 'Remember where these numbers are: {seq}',
    watch_emojis: 'Memorize these emoji: {seq}', watch_words: 'Memorize the words in order: {seq}',
    not_shown: 'Which one was NOT shown?',
  },
  zh: {
    level: '关卡', memorize: '请记住…', recall_now: '现在作答！',
    match_pairs: '找出所有配对！', shuffling: '正在洗牌…',
    type_digits: '输入 {n} 位数字', digits_label: '你记住的数字',
    submit: '提交', tap_tile: '下一步点第 {n} 格 · {c} / {t}',
    tap_chimp: '下一步点数字 {n} · {c} / {t}', submitted: '已提交 · {c} / {t}',
    option: '选项 {n}', grid_cell: '第 {n} 格',
    pick_color: '先选颜色，再点第 #{n} 格 · {c} / {t}',
    color_chosen: '已选{color} — 点第 #{n} 格 · {c} / {t}',
    color_keep: '{color} 仍选中 — 点第 #{n} 格 · {c} / {t}',
    tap_word: '下一步点第 {n} 个词 · {c} / {t}',
    pairs_progress: '已配对 {c} / {t} · 失误 {m}',
    undo: '撤销上一步', restart: '重开本轮',
    keyboard_hint: '方向键 + 回车 · 1–9 / QWE 快捷格',
    repeat_notice: '本关格子可能重复出现——再次亮起时可重复点击同一格。',
    card_face_down: '第 {n} 张牌，背面', card_face_up: '第 {n} 张牌，翻开：{sym}',
    card_matched: '第 {n} 张牌，已配对：{sym}', remember_order: '记住顺序…',
    word_step: '第 {n} / {t} 个词',
    digits_invalid: '请输入恰好 {n} 位数字（0–9）。', input_invalid: '只能输入数字——字母和符号会被忽略。',
    board_label: '{n}×{n} 记忆棋盘',
    watch_seq: '记住序列：{seq}', watch_colors: '记住颜色序列：{seq}',
    watch_digits: '记住这些数字：{seq}', watch_numbers: '记住这些数字的位置：{seq}',
    watch_emojis: '记住这些表情：{seq}', watch_words: '按顺序记住这些词：{seq}',
    not_shown: '哪一个没有出现过？',
  },
  ja: {
    level: 'レベル', memorize: '覚えてください…', recall_now: '答えてください！',
    match_pairs: 'すべてのペアを見つけよう！', shuffling: 'シャッフル中…',
    type_digits: '{n} 桁の数字を入力', digits_label: '覚えた数字',
    submit: '送信', tap_tile: '次はタイル {n} · {c} / {t}',
    tap_chimp: '次は数字 {n} · {c} / {t}', submitted: '送信済み · {c} / {t}',
    option: '選択肢 {n}', grid_cell: 'マス {n}',
    pick_color: '色を選んで #{n} のマスをタップ · {c} / {t}',
    color_chosen: '{color} を選択 — #{n} のマスをタップ · {c} / {t}',
    color_keep: '{color} を選択中 — #{n} のマスをタップ · {c} / {t}',
    tap_word: '次は単語 {n} · {c} / {t}',
    pairs_progress: 'ペア {c} / {t} · 失敗 {m}',
    undo: '一手戻す', restart: 'ラウンドをやり直す',
    keyboard_hint: '矢印キー + Enter · 1–9 / QWE ショートカット',
    repeat_notice: 'このレベルでは同じマスが繰り返されます。再び光ったらもう一度タップしてください。',
    card_face_down: 'カード {n}、裏向き', card_face_up: 'カード {n}、表：{sym}',
    card_matched: 'カード {n}、ペア成立：{sym}', remember_order: '順番を覚えて…',
    word_step: '単語 {n} / {t}',
    digits_invalid: '{n} 桁の数字を入力してください（0–9）。', input_invalid: '数字のみ入力できます（英字・記号は無視されます）。',
    board_label: '{n}×{n} 記憶ボード',
    watch_seq: '順番を覚えて：{seq}', watch_colors: '色の順番を覚えて：{seq}',
    watch_digits: 'この数字を覚えて：{seq}', watch_numbers: 'この数字の位置を覚えて：{seq}',
    watch_emojis: 'この絵文字を覚えて：{seq}', watch_words: '単語を順番に覚えて：{seq}',
    not_shown: '表示されなかったのはどれ？',
  },
  es: {
    level: 'Nivel', memorize: 'Memoriza…', recall_now: '¡Recuerda ahora!',
    match_pairs: '¡Encuentra todas las parejas!', shuffling: 'Mezclando la baraja…',
    type_digits: 'Escribe {n} dígitos', digits_label: 'Los dígitos que recuerdas',
    submit: 'Enviar', tap_tile: 'Toca la casilla {n} · {c} / {t}',
    tap_chimp: 'Toca el número {n} · {c} / {t}', submitted: 'Enviado · {c} / {t}',
    option: 'Opción {n}', grid_cell: 'Casilla {n}',
    pick_color: 'Elige un color y toca su casilla #{n} · {c} / {t}',
    color_chosen: '{color} elegido — toca su casilla #{n} · {c} / {t}',
    color_keep: '{color} sigue elegido — toca su casilla #{n} · {c} / {t}',
    tap_word: 'Toca la palabra {n} · {c} / {t}',
    pairs_progress: 'Parejas {c} / {t} · fallos {m}',
    undo: 'Deshacer paso', restart: 'Reiniciar ronda',
    keyboard_hint: 'Flechas + Enter · atajos 1–9 / QWE',
    repeat_notice: 'En este nivel las casillas pueden repetirse: vuelve a tocarla si se ilumina otra vez.',
    card_face_down: 'Carta {n}, boca abajo', card_face_up: 'Carta {n}, boca arriba: {sym}',
    card_matched: 'Carta {n}, emparejada: {sym}', remember_order: 'Recuerda el orden…',
    word_step: 'Palabra {n} / {t}',
    digits_invalid: 'Escribe exactamente {n} dígitos (0–9).', input_invalid: 'Solo dígitos: las letras y símbolos se ignoran.',
    board_label: 'Tablero de memoria {n}×{n}',
    watch_seq: 'Observa la secuencia: {seq}', watch_colors: 'Observa los colores: {seq}',
    watch_digits: 'Memoriza estos dígitos: {seq}', watch_numbers: 'Recuerda dónde están estos números: {seq}',
    watch_emojis: 'Memoriza estos emojis: {seq}', watch_words: 'Memoriza las palabras en orden: {seq}',
    not_shown: '¿Cuál NO se mostró?',
  },
  fr: {
    level: 'Niveau', memorize: 'Mémorisez…', recall_now: 'Rappelez-vous !',
    match_pairs: 'Trouvez toutes les paires !', shuffling: 'Mélange du paquet…',
    type_digits: 'Saisissez {n} chiffres', digits_label: 'Les chiffres mémorisés',
    submit: 'Valider', tap_tile: 'Touchez la case {n} · {c} / {t}',
    tap_chimp: 'Touchez le nombre {n} · {c} / {t}', submitted: 'Validé · {c} / {t}',
    option: 'Option {n}', grid_cell: 'Case {n}',
    pick_color: 'Choisissez une couleur puis touchez sa case #{n} · {c} / {t}',
    color_chosen: '{color} choisi — touchez sa case #{n} · {c} / {t}',
    color_keep: '{color} toujours sélectionné — touchez sa case #{n} · {c} / {t}',
    tap_word: 'Touchez le mot {n} · {c} / {t}',
    pairs_progress: 'Paires {c} / {t} · erreurs {m}',
    undo: 'Annuler la étape', restart: 'Recommencer la manche',
    keyboard_hint: 'Flèches + Entrée · raccourcis 1–9 / QWE',
    repeat_notice: 'Les cases peuvent se répéter à ce niveau — retouchez-la si elle s’allume à nouveau.',
    card_face_down: 'Carte {n}, face cachée', card_face_up: 'Cart {n}, face visible : {sym}',
    card_matched: 'Carte {n}, appariée : {sym}', remember_order: 'Mémorisez l’ordre…',
    word_step: 'Mot {n} / {t}',
    digits_invalid: 'Saisissez exactement {n} chiffres (0–9).', input_invalid: 'Chiffres uniquement — lettres et symboles ignorés.',
    board_label: 'Plateau de mémoire {n}×{n}',
    watch_seq: 'Mémorisez la séquence : {seq}', watch_colors: 'Mémorisez les couleurs : {seq}',
    watch_digits: 'Mémorisez ces chiffres : {seq}', watch_numbers: 'Mémorisez la position de ces nombres : {seq}',
    watch_emojis: 'Mémorisez ces émojis : {seq}', watch_words: 'Mémorisez les mots dans l’ordre : {seq}',
    not_shown: 'Lequel n’était PAS affiché ?',
  },
  de: {
    level: 'Level', memorize: 'Merken…', recall_now: 'Jetzt erinnern!',
    match_pairs: 'Finde alle Paare!', shuffling: 'Karten werden gemischt…',
    type_digits: '{n} Ziffern eingeben', digits_label: 'Deine gemerkten Ziffern',
    submit: 'Absenden', tap_tile: 'Als Nächstes Feld {n} · {c} / {t}',
    tap_chimp: 'Als Nächstes Zahl {n} · {c} / {t}', submitted: 'Abgesendet · {c} / {t}',
    option: 'Option {n}', grid_cell: 'Feld {n}',
    pick_color: 'Farbe wählen, dann Feld #{n} tippen · {c} / {t}',
    color_chosen: '{color} gewählt — Feld #{n} tippen · {c} / {t}',
    color_keep: '{color} weiter gewählt — Feld #{n} tippen · {c} / {t}',
    tap_word: 'Als Nächstes Wort {n} · {c} / {t}',
    pairs_progress: 'Paare {c} / {t} · Fehler {m}',
    undo: 'Schritt rückgängig', restart: 'Runde neu starten',
    keyboard_hint: 'Pfeiltasten + Enter · 1–9 / QWE Kürzel',
    repeat_notice: 'In diesem Level können Felder wiederholt vorkommen — tippe es erneut an, wenn es aufleuchtet.',
    card_face_down: 'Karte {n}, verdeckt', card_face_up: 'Karte {n}, offen: {sym}',
    card_matched: 'Karte {n}, gepaart: {sym}', remember_order: 'Reihenfolge merken…',
    word_step: 'Wort {n} / {t}',
    digits_invalid: 'Bitte genau {n} Ziffern eingeben (0–9).', input_invalid: 'Nur Ziffern — Buchstaben und Sonderzeichen werden ignoriert.',
    board_label: 'Gedächtnisbrett {n}×{n}',
    watch_seq: 'Merke dir die Reihenfolge: {seq}', watch_colors: 'Merke dir die Farben: {seq}',
    watch_digits: 'Merke dir diese Ziffern: {seq}', watch_numbers: 'Merke dir, wo diese Zahlen stehen: {seq}',
    watch_emojis: 'Merke dir diese Emojis: {seq}', watch_words: 'Merke dir die Wörter in der Reihenfolge: {seq}',
    not_shown: 'Welches wurde NICHT gezeigt?',
  },
});

export function langCode() {
  let stored = '';
  try {
    if (typeof localStorage !== 'undefined') stored = localStorage.getItem('memoryduel_lang') || '';
  } catch (_) { /* opaque origin / privacy mode: 不因 SecurityError 中断开局 */ }
  const raw = (typeof window !== 'undefined' && window.i18n && window.i18n.getLang && window.i18n.getLang())
    || (typeof document !== 'undefined' && document.documentElement.lang)
    || stored
    || 'en';
  return String(raw).toLowerCase().split('-')[0] || 'en';
}

function uiTr(key, lang) {
  const lg = String(lang || langCode()).toLowerCase().split('-')[0] || 'en';
  const dict = UI_I18N[lg] || UI_I18N.en;
  return (dict && dict[key]) || UI_I18N.en[key] || '';
}

function fmt(tpl, vars) {
  return String(tpl || '').replace(/\{(\w+)\}/g, (_, k) => (vars && vars[k] != null ? String(vars[k]) : ''));
}

/* 关卡标题：跟随界面语言（md2.game_*_name 六语）；i18n 未就绪或缺词时退回英文品牌名 */
function gameTitleTr(meta) {
  try {
    const k = meta && meta.nameKey;
    if (k && typeof window !== 'undefined' && window.i18n && typeof window.i18n.t === 'function') {
      const v = window.i18n.t(k);
      if (v && v !== k) return v;
    }
  } catch (_) { /* 兜底走英文标题 */ }
  return (meta && meta.title) || '';
}

/* MD2-27：结算复盘项的统一格式化出口 —— 把对象型作答（如 color-recall 的 {cell,color}）
   转成可读、本地化的文本，绝不把对象直接拼成 "[object Object]"。
   · {cell,color} → "● 朱红 · #3"（色名随当前语言，格号 1 基）
   · {cell} → "#n"；{word}/{digit} → 原词/原数字；其它对象 → JSON 兜底
   · 数字/字符串保持原样（sequence/chimp 数字、word-recall 单词沿用既有展示） */
export function formatAnswerItem(val, game, lang) {
  if (val == null) return '';
  if (Array.isArray(val)) return val.map((v) => formatAnswerItem(v, game, lang)).filter(Boolean).join('-');
  if (typeof val === 'object') {
    if (val.color != null) {
      const ci = Math.max(0, Number(val.color) || 0);
      const meta = COLOR_SWATCH_META[ci];
      const cname = colorName(ci, lang);
      const glyph = (meta && meta.glyph) || '';
      const head = (glyph ? glyph + ' ' : '') + cname;
      return val.cell != null ? `${head} · #${Number(val.cell) + 1}` : head;
    }
    if (val.cell != null) return `#${Number(val.cell) + 1}`;
    if (val.word != null) return String(val.word);
    if (val.digit != null) return String(val.digit);
    try { return JSON.stringify(val); } catch (_) { return ''; }
  }
  return String(val);
}

function colorName(idx, lang) {
  const meta = COLOR_SWATCH_META[idx];
  const lg = String(lang || langCode()).toLowerCase().split('-')[0];
  if (!meta) return `${lang === 'zh' ? '颜色' : 'Color'} ${idx + 1}`;
  return meta[lg] || meta.en;
}

/* P2-T066：音效出口。game-ui.js 可能以 Blob/独立模块方式加载，不能静态 import sfx.ts，
   故走 arena-feedback.ts 已安装的 document 'arena:feedback' 事件总线（detail: {kind, combo}）；
   开关由 sfx.ts 的 localStorage['md-sfx'] 统一控制，关闭时监听端静音。 */
function sfxCue(kind, combo) {
  try {
    if (typeof document !== 'undefined' && typeof CustomEvent === 'function') {
      document.dispatchEvent(new CustomEvent('arena:feedback', { detail: { kind: kind, combo: combo || 1 } }));
    }
  } catch (_) { /* 音效失败绝不影响作答 */ }
}

/* ── P3-T091：Sequence / Color 逐格固定音高（Simon 冗余听觉通道）──
   9 音高表（Hz，150–1200 区间，与格位 idx 绑定：同一格位每轮同音高，而非按出现顺序）；
   单 voice Oscillator 合成，亮起 430ms（与 step-140 对齐）即 stop，不叠音；
   受 localStorage['md-sfx'] 静音开关门控（soundOn()）；WebAudio 不可用/自动播放受限时 try 包住静默降级。 */
export const SIMON_PITCH_HZ = Object.freeze([196, 233.08, 261.63, 293.66, 329.63, 392, 440, 523.25, 659.25]);
let simonAudioCtx = null;
let simonVoice = null;
function soundOn() {
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem('md-sfx') === '0') return false;
  } catch (_) { /* 隐私模式按开处理 */ }
  return true;
}
function simonCtx() {
  try {
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return null;
    if (!simonAudioCtx || simonAudioCtx.state === 'closed') simonAudioCtx = new AC();
    if (simonAudioCtx.state === 'suspended' && typeof simonAudioCtx.resume === 'function') {
      try { simonAudioCtx.resume(); } catch (_) { /* 需用户手势 */ }
    }
    return simonAudioCtx;
  } catch (_) { return null; }
}
function stopSimonVoice() {
  try { if (simonVoice) { simonVoice.stop(); simonVoice.disconnect(); } } catch (_) { /* 已停 */ }
  simonVoice = null;
}
function playToneAt(idx, toneMs) {
  if (!soundOn()) return;
  try {
    const ctx = simonCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    stopSimonVoice();
    const len = SIMON_PITCH_HZ.length;
    const hz = SIMON_PITCH_HZ[(((Number(idx) || 0) % len) + len) % len];
    const durSec = Math.max(0.05, (Number(toneMs) || 430) / 1000);
    const t0 = ctx.currentTime;
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(hz, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.22, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + durSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + durSec + 0.02);
    simonVoice = osc;
    osc.onended = () => { try { gain.disconnect(); } catch (_) { /* noop */ } if (simonVoice === osc) simonVoice = null; };
  } catch (_) { /* WebAudio 不可用：静默降级，不影响作答 */ }
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = String(text);
  return n;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* T-025：软键盘遮挡补偿（visualViewport.resize / window.resize / focusin）
   优先按可视高补偿 .main 底部留白，再把被遮挡输入框滚入可视区中部；
   visualViewport 不可用时回退 window.innerHeight。 */
function compensateVirtualKeyboard() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const vv = window.visualViewport;
  const vh = vv && Number.isFinite(Number(vv.height)) && Number(vv.height) > 0
    ? Number(vv.height) : (Number(window.innerHeight) || 0);
  if (!vh) return;
  const active = document.activeElement;
  if (!active || active.tagName !== 'INPUT') return;
  const main = document.querySelector('.main');
  if (main) {
    const reserve = Math.max(0, (Number(document.documentElement.clientHeight) || window.innerHeight) - vh);
    main.style.paddingBottom = reserve + 'px';
  }
  const rect = active.getBoundingClientRect();
  if (rect.bottom > vh || rect.top < 0) {
    active.scrollIntoView({ block: 'center', behavior: 'auto' });
  }
}
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener('resize', compensateVirtualKeyboard);
  document.addEventListener('focusin', (e) => {
    if (e.target && e.target.tagName === 'INPUT') compensateVirtualKeyboard();
  });
  if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
    window.visualViewport.addEventListener('resize', compensateVirtualKeyboard);
  }
}

/** i18n key 回退桥（md2.*）：缺词条时回退英文，绝不输出裸 key */
function tr(key, fallback) {
  try {
    if (typeof window !== 'undefined' && window.i18n && typeof window.i18n.t === 'function') {
      const v = window.i18n.t(key);
      if (typeof v === 'string' && v && v !== key) return v;
    }
  } catch (_) { /* fallback */ }
  return fallback;
}

/** 从时间轴 frames 还原展示序列，兼容 solo 的静态字段契约 */
function framesOf(stimulus, field) {
  if (!Array.isArray(stimulus.frames)) return null;
  return stimulus.frames.filter((f) => f && Object.prototype.hasOwnProperty.call(f, field));
}

/* T-071：展示节拍改 performance.now() 截止时间（deadline）驱动。
   - 正常路径只排一次 setTimeout(finish, ms)（与既有节拍统计夹具兼容，不产生额外调度漂移）；
   - 页面切到后台（visibilitychange → document.hidden）时暂停计时：清掉定时器并记下 hidden 时刻；
   - 回到前台时把后台停留时长从 deadline 里扣掉（等价暂停），按剩余量重排定时器，并回调 onResume(remaining)
     让调用方重播提示（读屏复述当前刺激摘要）。 */
function wait(ms, signal, onResume) {
  return new Promise((resolve) => {
    const total = Math.max(0, Number(ms) || 0);
    const hasPerf = typeof performance !== 'undefined' && typeof performance.now === 'function';
    const now = () => (hasPerf ? performance.now() : Date.now());
    let done = false;
    let t = null;
    let poll = null;
    let deadline = now() + total;
    let hiddenAt = 0;
    const onVisibility = () => {
      if (done || typeof document === 'undefined') return;
      if (document.hidden) {
        /* 切后台：暂停 —— 记下隐藏时刻，清掉即将触发的定时器 */
        if (!hiddenAt) hiddenAt = now();
        if (t) { clearTimeout(t); t = null; }
        return;
      }
      /* 回到前台：后台停留时长不计入展示（顺延 deadline），按剩余时间重排，并重播提示 */
      if (hiddenAt) { deadline += now() - hiddenAt; hiddenAt = 0; }
      const remaining = Math.max(0, deadline - now());
      arm(remaining);
      try { if (typeof onResume === 'function') onResume(remaining); } catch (_) { /* noop */ }
      if (signal && signal.cancelled) finish();
    };
    const finish = () => {
      if (done) return;
      done = true;
      if (t) { clearTimeout(t); t = null; }
      if (poll) { clearInterval(poll); poll = null; }
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
      resolve();
    };
    const arm = (delay) => {
      if (t) clearTimeout(t);
      /* 以 deadline 为准：每帧延迟 = max(0, deadline - now())，取整后交给定时器 */
      const waitMs = Math.max(0, Math.round(Number.isFinite(delay) ? delay : Math.max(0, deadline - now())));
      t = setTimeout(finish, waitMs);
    };
    arm(total);
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    // 取消时最多 40ms 内结束；正常结束时由 finish() 清掉轮询，避免永久定时器
    if (signal) poll = setInterval(() => { if (signal.cancelled) finish(); }, 40);
  });
}

/** T-013：roving tabindex —— 容器仅 1 个 Tab 停点，方向键移动焦点，Enter/Space 落子 */
function installRoving(container, items, onActivate, cols = 0) {
  if (!container || !items || !items.length) return;
  let focusIdx = 0;
  items.forEach((item, idx) => {
    if (idx === 0) item.setAttribute('tabindex', '0');
    else item.removeAttribute('tabindex');
    /* 鼠标/触摸点击与键盘 Enter/Space 共用同一落子入口 */
    item.addEventListener('click', () => onActivate(idx, item));
  });
  container.addEventListener('focusin', (e) => {
    const idx = items.indexOf(e.target);
    if (idx >= 0 && idx !== focusIdx) {
      items[focusIdx].removeAttribute('tabindex');
      items[idx].setAttribute('tabindex', '0');
      focusIdx = idx;
    }
  });
  container.addEventListener('keydown', (e) => {
    const idx = items.indexOf(document.activeElement);
    const cur = idx >= 0 ? idx : focusIdx;
    const step = cols > 0 ? cols : 1;
    let next = -1;
    if (e.key === 'ArrowRight') next = (cur + 1) % items.length;
    else if (e.key === 'ArrowLeft') next = (cur - 1 + items.length) % items.length;
    else if (e.key === 'ArrowDown') next = cols > 0 ? Math.min(items.length - 1, cur + step) : (cur + 1) % items.length;
    else if (e.key === 'ArrowUp') next = cols > 0 ? Math.max(0, cur - step) : (cur - 1 + items.length) % items.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = items.length - 1;
    if (next >= 0) {
      e.preventDefault();
      items[focusIdx].removeAttribute('tabindex');
      items[next].setAttribute('tabindex', '0');
      focusIdx = next;
      items[next].focus();
      return;
    }
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
      e.preventDefault();
      onActivate(cur, items[cur]);
    }
  });
}

/** 展示阶段：渲染刺激并在展示结束后清空 DOM（防 DevTools/截图作弊残留）
 *  showMs 优先取服务端 timing.showMs - NET_GRACE_MS，确保与唯一公式表误差 0ms。 */
async function showStimulus(stage, stimulus, signal, showMs, lang) {
  const host = el('div', 'mem-show');
  stage.appendChild(host);
  /* T-036：读屏可感知通道。视觉闪烁对读屏用户不可见，展示开始时以 assertive 播报完整刺激序列摘要，
     并给每个亮起格补 aria-label；展示结束由下一轮提示接管，不再重复播报。 */
  const sr = el('p', 'sr-only mem-sr-stimulus');
  sr.setAttribute('role', 'status');
  sr.setAttribute('aria-live', 'assertive');
  sr.setAttribute('aria-atomic', 'true');
  host.appendChild(sr);
  const announce = (key, seq) => {
    if (!seq || !seq.length) return;
    sr.textContent = fmt(uiTr(key, lang), { seq: seq.join(' → ') });
  };
  /* T-071：从后台回到前台时重播当前读屏提示（清空再写回，强制 aria-live 区域重新播报） */
  const replayPrompt = () => {
    const prev = sr.textContent;
    if (!prev || (signal && signal.cancelled)) return;
    sr.textContent = '';
    setTimeout(() => { if (!signal || !signal.cancelled) sr.textContent = prev; }, 30);
  };
  /* 展示时间轴以「逻辑毫秒」累计推进，不依赖墙钟 Date.now()：
     与服务端 stimulusShowMs 的唯一公式表逐毫秒一致，不因调度器加速/降速而漂移。
     T-071：每一步 wait 内部以 performance.now() deadline 驱动，并在 visibilitychange 时暂停/重播。 */
  let cursor = 0;
  const sleep = (ms) => {
    const d = Math.max(0, Number(ms) || 0);
    cursor += d;
    /* 0ms 逻辑步进不落到 setTimeout：每帧光标计时不得产生 0ms 伪延迟 */
    if (d === 0) return Promise.resolve();
    return wait(d, signal, replayPrompt);
  };
  const waitUntil = (targetMs) => sleep(Math.max(0, (Number(targetMs) || 0) - cursor));

  const game = stimulus.game;
  if (game === 'number-recall') {
    const digits = (framesOf(stimulus, 'digit') || stimulus.digits || []).map((d) => (
      typeof d === 'object' && d !== null ? d.digit : d
    ));
    const row = el('div', 'mem-digits');
    announce('watch_digits', digits.map((d) => String(d)));
    for (const d of digits) row.appendChild(el('span', 'mem-digit', d));
    host.appendChild(row);
    await waitUntil(showMs || Math.max(900, digits.length * 300));
  } else if (game === 'sequence-memory' || game === 'color-recall') {
    const n = Number(stimulus.grid) || 3;
    const grid = el('div', `mem-grid mem-grid-${n}`);
    const cells = [];
    for (let i = 0; i < n * n; i++) {
      // 展示阶段非交互：用 span 承载亮起态，不产生 disabled 按钮
      const c = el('span', 'mem-cell');
      grid.appendChild(c);
      cells.push(c);
    }
    host.appendChild(grid);
    const palette = stimulus.palette || [];
    const isColor = game === 'color-recall';
    const frames = framesOf(stimulus, 'cell')
      || (isColor ? (stimulus.targets || []) : (stimulus.seq || []));
    const step = showMs && frames.length ? showMs / frames.length : 570;
    if (isColor) {
      announce('watch_colors', frames.map((f) => colorName(typeof f === 'object' && f !== null ? f.color : 0, lang)));
    } else {
      announce('watch_seq', frames.map((f) => String((typeof f === 'object' && f !== null ? f.cell : f) + 1)));
    }
    for (let i = 0; i < frames.length; i++) {
      if (signal && signal.cancelled) break;
      const f = frames[i];
      const idx = typeof f === 'object' && f !== null ? f.cell : f;
      const t = typeof f === 'object' && f !== null && Number.isFinite(Number(f.t))
        ? Number(f.t) : i * step;
      await waitUntil(t);
      if (signal && signal.cancelled) break;
      const c = cells[idx];
      if (isColor) {
        const color = palette[f.color] || '#4363D8';
        if (c) { c.style.background = color; c.classList.add('is-lit'); }
      } else {
        if (c) c.classList.add('is-lit');
      }
      /* P3-T091：亮起即按格位 idx 发声（同一格位固定音高），430ms 后随熄灭停止 */
      if (soundOn()) playToneAt(idx, 430);
      await sleep(Math.max(0, step - 140));
      stopSimonVoice();
      if (isColor) {
        if (c) { c.style.background = ''; c.classList.remove('is-lit'); }
      } else {
        if (c) c.classList.remove('is-lit');
      }
      await waitUntil((i + 1) * step);
    }
    if (showMs) await waitUntil(showMs);
  } else if (game === 'chimp-test') {
    const n = Number(stimulus.grid) || 5;
    const grid = el('div', `mem-grid mem-grid-${n}`);
    const cells = [];
    for (let i = 0; i < n * n; i++) {
      const c = el('span', 'mem-cell');
      grid.appendChild(c);
      cells.push(c);
    }
    const posFrames = framesOf(stimulus, 'cell');
    const positions = posFrames
      ? posFrames.map((f) => ({ cell: f.cell, label: f.label }))
      : (stimulus.positions || []).map((cell, i) => ({ cell, label: i + 1 }));
    positions.forEach(({ cell: cellIdx, label }, i) => {
      if (cells[cellIdx]) {
        cells[cellIdx].textContent = String(label != null ? label : i + 1);
        cells[cellIdx].classList.add('is-number');
      }
    });
    announce('watch_numbers', positions.map((p, i) => `${p.label != null ? p.label : i + 1} @ ${Number(p.cell) + 1}`));
    host.appendChild(grid);
    /* P2-T059（制作人裁定 选 A）：与 stimulusShowMs 同表 max(1500, len × 320) */
    await waitUntil(showMs || Math.max(1500, (stimulus.len || 4) * 320));
  } else if (game === 'emoji-ghost') {
    const row = el('div', 'mem-emojis');
    announce('watch_emojis', (stimulus.grid || []).map(String));
    for (const emoji of (stimulus.grid || [])) row.appendChild(el('span', 'mem-emoji', emoji));
    host.appendChild(row);
    await waitUntil(showMs || Math.max(1100, (stimulus.len || 4) * 240));
  } else if (game === 'word-recall') {
    const words = (framesOf(stimulus, 'word') || stimulus.words || []).map((w) => (
      typeof w === 'object' && w !== null ? w.word : w
    ));
    const lg = String(stimulus.lang || 'en').toLowerCase();
    const per = PER_WORD_MS[lg] || PER_WORD_MS.en;
    const label = el('p', 'mem-word-flash-label', uiTr('remember_order', lang));
    const box = el('div', 'mem-word-flash');
    host.append(label, box);
    const wf = framesOf(stimulus, 'word');
    announce('watch_words', words.map(String));
    for (let i = 0; i < words.length; i++) {
      if (signal && signal.cancelled) break;
      const t = wf && Number.isFinite(Number(wf[i] && wf[i].t)) ? Number(wf[i].t) : i * per;
      await waitUntil(t);
      if (signal && signal.cancelled) break;
      label.textContent = fmt(uiTr('word_step', lang), { n: i + 1, t: words.length });
      box.textContent = words[i];
    }
    if (showMs) await waitUntil(showMs);
  } else if (game === 'card-match') {
    // 翻牌游戏没有「记忆闪现」阶段，仅给极短的洗牌过渡，随后立即开局
    const label = el('p', 'mem-round-hint', uiTr('shuffling', lang));
    host.appendChild(label);
    await waitUntil(showMs || 250);
  }
  host.remove();
}

/** T-019：Undo / Restart 最小控制条（只撤销未提交步骤，不做本地首错早停） */
function makeUndoBar({ onUndo, onRestart, lang }) {
  const bar = el('div', 'mem-undo-bar');
  const undo = el('button', 'mem-undo-btn', uiTr('undo', lang));
  undo.type = 'button';
  const restart = el('button', 'mem-restart-btn', uiTr('restart', lang));
  restart.type = 'button';
  undo.addEventListener('click', () => { if (!undo.disabled) onUndo(); });
  restart.addEventListener('click', () => { if (!restart.disabled) onRestart(); });
  bar.append(undo, restart);
  return {
    bar,
    sync(canUndo) {
      undo.disabled = !canUndo;
      restart.disabled = !canUndo;
    },
    lock() {
      undo.disabled = true;
      restart.disabled = true;
    },
  };
}

/** 单个 round 的完整交互：展示 → recall-start 锚点 → 预渲染作答骨架 → 作答 → 返回 {answer, ms}
 *  取消（signal.cancelled / signal.onCancel）时 resolve(null) —— 绝不悬空 Promise。 */
export function renderRound(stage, stimulus, {
  timing, anchor, signal = { cancelled: false }, onShown, revealCard, lang,
} = {}) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let off = null;
    const done = (value) => {
      if (settled) return;
      settled = true;
      if (typeof off === 'function') off();
      resolve(value);
    };
    const fail = (err) => {
      if (settled) return;
      settled = true;
      if (typeof off === 'function') off();
      reject(err);
    };
    if (typeof signal.onCancel === 'function') off = signal.onCancel(() => done(null));

    (async () => {
      stage.replaceChildren();
      /* P2-T066：7 款游戏「作答点击」= place 音色。舞台级委托只绑一次，只对真实作答控件发声
         （button / [role=button] / 带 data-i|data-idx 的候选项），禁用态不响。 */
      if (stage && stage.dataset && stage.dataset.memSfx !== '1') {
        stage.dataset.memSfx = '1';
        stage.addEventListener('click', (ev) => {
          const t = ev.target && typeof ev.target.closest === 'function'
            ? ev.target.closest('button, [role="button"], [data-i], [data-idx], .mem-tile, .mem-card, .mem-flip')
            : null;
          if (t && !t.disabled) sfxCue('place');
        }, true);
      }
      const uiLang = String(lang || langCode()).toLowerCase().split('-')[0] || 'en';
      const meta = GAME_META[stimulus.game] || { title: stimulus.game, desc: '' };
      const head = el('div', 'mem-round-head');
      head.appendChild(el('span', 'mem-round-level', `${uiTr('level', uiLang)} ${stimulus.level}`));
      head.appendChild(el('span', 'mem-round-title', gameTitleTr(meta)));
      stage.appendChild(head);
      const hint = el('p', 'mem-round-hint', uiTr('memorize', uiLang));
      stage.appendChild(hint);
      const body = el('div', 'mem-round-body');
      stage.appendChild(body);

      try {
        /* T-003/T-018：优先用服务端 timing.showMs - NET_GRACE_MS；无 timing 时用本地统一公式表 */
        const tShow = Number(timing && timing.showMs);
        const showMs = Number.isFinite(tShow) && tShow > NET_GRACE_MS
          ? tShow - NET_GRACE_MS
          : stimulusShowMs(stimulus);
        await showStimulus(body, stimulus, signal, showMs, uiLang);
        if (signal.cancelled) return done(null);
        // 展示已消费：清空 frames 引用，作答阶段不再持有时间轴刺激
        if (stimulus && Array.isArray(stimulus.frames)) delete stimulus.frames;
        // 展示结束后触发一次（幂等）recall-ready 信标
        if (typeof onShown === 'function') await onShown();
        if (signal.cancelled) return done(null);

        /* T-030：先锚定，再把作答骨架（真实可交互控件）预渲染进 DOM，
           最后才切 Recall 提示，消除「Recall now!」出现但无控件可点的空窗。 */
        const anchorResult = await anchor();
        const anchorAt = Date.now();
        if (signal.cancelled) return done(null);
        const minMs = Math.max(0, Number(timing && timing.minAnswerMs) || 0);
        const undoBars = [];
        const finish = (answer) => {
          for (const bar of undoBars) bar.lock();
          /* T-051：ms 取玩家点击当帧的真实作答耗时（不再被 minAnswerMs 扣留垫高写入成绩）；
             反作弊的物理下限仍由服务端按 serverNow − laneStartedAt 唯一裁决。 */
          const realMs = Math.max(1, Math.round(Date.now() - anchorAt));
          const waitMs = Math.max(0, anchorAt + minMs - Date.now());
          setTimeout(() => {
            if (signal.cancelled) return done(null);
            done({ answer, ms: realMs, anchorResult });
          }, waitMs);
        };

        /* 预渲染骨架：同步构建全部作答控件，不依赖任何后续异步步骤 */
        const game = stimulus.game;
        if (game === 'number-recall') {
          const form = el('form', 'mem-form');
          const input = el('input', 'mem-input');
          input.type = 'text';
          input.inputMode = 'numeric';
          input.autocomplete = 'off';
          input.pattern = '[0-9]*';
          input.maxLength = 40;
          input.placeholder = fmt(uiTr('type_digits', uiLang), { n: stimulus.len });
          input.setAttribute('aria-label', uiTr('digits_label', uiLang));
          const btn = el('button', 'mem-primary', uiTr('submit', uiLang));
          btn.type = 'submit';
          /* T-039 / T-057 / T-100：位数不足不提交；IME 组词期间不误提交；键入字母符号即时过滤并给出可读错误 */
          const errEl = el('p', 'mem-input-error');
          errEl.setAttribute('role', 'alert');
          errEl.setAttribute('aria-live', 'assertive');
          errEl.hidden = true;
          form.append(input, btn, errEl);
          let composing = false;
          const showInputError = (key) => {
            errEl.textContent = uiTr(key, uiLang);
            errEl.hidden = false;
            input.setAttribute('aria-invalid', 'true');
          };
          const clearInputError = () => {
            if (!errEl.hidden) errEl.hidden = true;
            input.removeAttribute('aria-invalid');
          };
          input.addEventListener('compositionstart', () => { composing = true; });
          input.addEventListener('compositionend', () => {
            composing = false;
            input.value = input.value.replace(/[^0-9]/g, '');
            clearInputError();
          });
          input.addEventListener('input', () => {
            if (composing) return;
            const raw = input.value;
            const cleaned = raw.replace(/[^0-9]/g, '');
            if (cleaned !== raw) {
              input.value = cleaned;
              showInputError('input_invalid');
            } else {
              clearInputError();
            }
          });
          form.addEventListener('submit', (e) => {
            e.preventDefault();
            if (composing || e.isComposing) return;
            const val = input.value.trim();
            const want = Number(stimulus.len) || 0;
            if (!/^[0-9]+$/.test(val) || (want > 0 && val.length !== want)) {
              showInputError(want > 0 ? 'digits_invalid' : 'input_invalid');
              input.focus();
              return;
            }
            finish(val);
          });
          body.replaceChildren(form);
          input.focus();
        } else if (game === 'sequence-memory' || game === 'chimp-test') {
          const n = Number(stimulus.grid) || (game === 'chimp-test' ? 5 : 3);
          const total = Number(stimulus.len) || 0;
          const grid = el('div', `mem-grid mem-grid-${n} is-interactive`);
          grid.setAttribute('role', 'group');
          grid.setAttribute('aria-label', fmt(uiTr('board_label', uiLang), { n }));
          const picked = [];
          let locked = false;
          // D4：chimp-test 在所有模式（solo / 房间 / Pass&Play）统一按 1..N 升序提示
          const nextLabel = (count) => (game === 'chimp-test'
            ? (count < total
              ? fmt(uiTr('tap_chimp', uiLang), { n: count + 1, c: count, t: total })
              : fmt(uiTr('submitted', uiLang), { c: count, t: total }))
            : (count < total
              ? fmt(uiTr('tap_tile', uiLang), { n: count + 1, c: count, t: total })
              : fmt(uiTr('submitted', uiLang), { c: count, t: total })));
          const badge = el('p', 'mem-progress', nextLabel(0));
          badge.setAttribute('aria-live', 'polite');
          badge.setAttribute('role', 'status');
          const cells = [];
          for (let i = 0; i < n * n; i++) {
            const c = el('button', 'mem-cell is-pickable');
            c.type = 'button';
            c.setAttribute('aria-label', fmt(uiTr('grid_cell', uiLang), { n: i + 1 }));
            grid.appendChild(c);
            cells.push(c);
          }
          const allowRepeat = stimulus.allowRepeat === true;
          const repaint = () => {
            cells.forEach((c) => {
              c.classList.remove('is-picked', 'is-revisited');
              c.textContent = '';
              c.setAttribute('aria-label', fmt(uiTr('grid_cell', uiLang), { n: cells.indexOf(c) + 1 }));
            });
            picked.forEach((idx, n) => {
              const c = cells[idx];
              if (!c) return;
              c.classList.add('is-picked');
              c.textContent = '';
              const marker = el('span', 'step-badge', String(n + 1));
              c.appendChild(marker);
              c.setAttribute('aria-label', `${fmt(uiTr('grid_cell', uiLang), { n: idx + 1 })} · #${n + 1}`);
            });
            badge.textContent = nextLabel(picked.length);
          };
          const bar = makeUndoBar({
            lang: uiLang,
            onUndo() {
              if (locked || signal.cancelled || !picked.length) return;
              picked.pop();
              repaint();
              bar.sync(picked.length > 0);
            },
            onRestart() {
              if (locked || signal.cancelled) return;
              picked.length = 0;
              repaint();
              bar.sync(false);
            },
          });
          bar.sync(false);
          undoBars.push(bar);
          const onClick = (idx) => {
            if (locked || signal.cancelled) return;
            const c = cells[idx];
            // T-001：仅 allowRepeat === false 时保留原永久锁；true 时允许重按同一格
            if (!c || (!allowRepeat && c.classList.contains('is-picked'))) return;
            const revisited = c.classList.contains('is-picked');
            picked.push(idx);
            repaint();
            if (revisited) {
              c.classList.remove('is-revisited');
              void c.offsetWidth; // 重启短暂高亮动画
              c.classList.add('is-revisited');
              setTimeout(() => { if (!signal.cancelled) c.classList.remove('is-revisited'); }, 420);
            }
            bar.sync(picked.length > 0);
            if (picked.length >= total) {
              locked = true;
              finish(picked.slice());
            }
          };
          installRoving(grid, cells, onClick, n);
          const help = el('p', 'mem-keyboard-hint', uiTr('keyboard_hint', uiLang));
          body.append(badge, grid, bar.bar, help);
        } else if (game === 'emoji-ghost') {
          /* P2-T040（制作人裁定）找缺失项：题干明确「哪一个没有出现过」 */
          body.appendChild(el('p', 'mem-emoji-ask', uiTr('not_shown', uiLang)));
          const wrap = el('div', 'mem-options');
          const options = stimulus.options || [];
          const btns = options.map((emoji, idx) => {
            const b = el('button', 'mem-option');
            b.type = 'button';
            b.setAttribute('aria-label', fmt(uiTr('option', uiLang), { n: idx + 1 }));
            b.appendChild(el('span', 'mem-option-emoji', emoji));
            b.appendChild(el('span', 'mem-option-key', fmt(uiTr('option', uiLang), { n: idx + 1 })));
            wrap.appendChild(b);
            return b;
          });
          installRoving(wrap, btns, (idx) => finish(idx));
          body.appendChild(wrap);
        } else if (game === 'color-recall') {
          const n = Number(stimulus.grid) || 3;
          const total = (framesOf(stimulus, 'cell') || stimulus.targets || []).length || Number(stimulus.len) || 0;
          const palette = stimulus.palette || [];
          const picked = [];
          let activeColor = null;
          let locked = false;
          const badge = el('p', 'mem-progress', fmt(uiTr('pick_color', uiLang), { n: 1, c: 0, t: total }));
          badge.setAttribute('aria-live', 'polite');
          badge.setAttribute('role', 'status');
          const swatches = el('div', 'mem-palette');
          const syncActive = () => {
            colorBtns.forEach((x, i) => {
              x.classList.toggle('is-active', i === activeColor);
              x.setAttribute('aria-pressed', i === activeColor ? 'true' : 'false');
            });
          };
          const colorBtns = palette.map((hex, idx) => {
            const item = el('div', 'mem-swatch-item');
            const b = el('button', 'mem-swatch');
            b.type = 'button';
            b.style.background = hex;
            /* T-020：色块上禁放白字；符号 + 本地化色名放独立名签，aria-label 含色名 */
            const cname = colorName(idx, uiLang);
            const glyph = (COLOR_SWATCH_META[idx] && COLOR_SWATCH_META[idx].glyph) || '';
            b.setAttribute('aria-label', `${cname} ${glyph}`.trim());
            b.setAttribute('aria-pressed', 'false');
            const label = el('span', 'mem-swatch-label');
            const g = el('span', 'glyph', glyph);
            label.append(g, document.createTextNode(' ' + cname));
            item.append(b, label);
            swatches.appendChild(item);
            b.addEventListener('click', () => {
              if (locked || signal.cancelled) return;
              activeColor = idx;
              syncActive();
              badge.textContent = fmt(uiTr('color_chosen', uiLang), {
                color: cname, n: picked.length + 1, c: picked.length, t: total,
              });
            });
            return b;
          });
          installRoving(swatches, colorBtns, (idx) => colorBtns[idx].click());
          const grid = el('div', `mem-grid mem-grid-${n} is-interactive`);
          grid.setAttribute('role', 'group');
          grid.setAttribute('aria-label', fmt(uiTr('board_label', uiLang), { n }));
          const cells = [];
          for (let i = 0; i < n * n; i++) {
            const c = el('button', 'mem-cell is-pickable');
            c.type = 'button';
            c.setAttribute('aria-label', fmt(uiTr('grid_cell', uiLang), { n: i + 1 }));
            grid.appendChild(c);
            cells.push(c);
          }
          const allowRepeat = stimulus.allowRepeat === true;
          const repaint = () => {
            cells.forEach((c, i) => {
              c.classList.remove('is-picked', 'is-revisited');
              c.style.background = '';
              c.textContent = '';
              c.setAttribute('aria-label', fmt(uiTr('grid_cell', uiLang), { n: i + 1 }));
            });
            picked.forEach((p, n) => {
              const c = cells[p.cell];
              if (!c) return;
              c.classList.add('is-picked');
              c.style.background = palette[p.color] || '';
              c.textContent = '';
              c.appendChild(el('span', 'step-badge', String(n + 1)));
              c.setAttribute('aria-label', `${fmt(uiTr('grid_cell', uiLang), { n: p.cell + 1 })} · #${n + 1}`);
            });
            badge.textContent = picked.length < total
              ? (activeColor !== null
                /* T-044：点格后保留已选颜色，同一颜色连续两步不必重选色板 */
                ? fmt(uiTr('color_keep', uiLang), {
                  color: colorName(activeColor, uiLang), n: picked.length + 1, c: picked.length, t: total,
                })
                : fmt(uiTr('pick_color', uiLang), { n: picked.length + 1, c: picked.length, t: total }))
              : fmt(uiTr('submitted', uiLang), { c: picked.length, t: total });
          };
          const bar = makeUndoBar({
            lang: uiLang,
            onUndo() {
              if (locked || signal.cancelled || !picked.length) return;
              /* T-044：撤销后把被撤销那一步的颜色恢复为当前色，直接补点即可 */
              const last = picked.pop();
              if (last && activeColor === null) activeColor = last.color;
              syncActive();
              repaint();
              bar.sync(picked.length > 0);
            },
            onRestart() {
              if (locked || signal.cancelled) return;
              picked.length = 0;
              activeColor = null;
              syncActive();
              repaint();
              bar.sync(false);
            },
          });
          bar.sync(false);
          undoBars.push(bar);
          const onClick = (idx) => {
            if (locked || signal.cancelled || activeColor === null) return;
            const c = cells[idx];
            // T-001：仅 allowRepeat === false 时保留原永久锁
            if (!c || (!allowRepeat && c.classList.contains('is-picked'))) return;
            const revisited = c.classList.contains('is-picked');
            picked.push({ cell: idx, color: activeColor });
            repaint();
            if (revisited && c) {
              c.classList.remove('is-revisited');
              void c.offsetWidth;
              c.classList.add('is-revisited');
              setTimeout(() => { if (!signal.cancelled) c.classList.remove('is-revisited'); }, 420);
            }
            /* T-044：保留 activeColor（色板外框不熄灭），仅当玩家主动换色才变更 ——
               同一颜色连续两步不再需要重新点色板；badge 文案由 repaint() 同步为「xxx 仍选中」 */
            bar.sync(picked.length > 0);
            if (picked.length >= total) {
              locked = true;
              finish(picked.map((p) => ({ cell: p.cell, color: p.color })));
            }
          };
          installRoving(grid, cells, onClick, n);
          body.append(badge, swatches, grid, bar.bar);
        } else if (game === 'word-recall') {
          const total = (framesOf(stimulus, 'word') || stimulus.words || []).length || Number(stimulus.len) || 0;
          const choices = stimulus.choices || stimulus.words || [];
          const picked = [];
          let locked = false;
          const badge = el('p', 'mem-progress', fmt(uiTr('tap_word', uiLang), { n: 1, c: 0, t: total }));
          badge.setAttribute('aria-live', 'polite');
          badge.setAttribute('role', 'status');
          const pool = el('div', 'mem-wordpool');
          const buttons = choices.map((w, idx) => {
            const b = el('button', 'mem-wordchoice');
            b.type = 'button';
            b.textContent = w;
            b.setAttribute('aria-pressed', 'false');
            b.addEventListener('click', () => {
              /* T-014：已选态不设 disabled、不改 pointer-events，保留焦点在词池内 */
              if (locked || signal.cancelled || b.dataset.picked === '1'
                || b.getAttribute('aria-pressed') === 'true') return;
              picked.push(idx);
              b.dataset.picked = '1';
              b.classList.add('is-picked');
              b.setAttribute('aria-pressed', 'true');
              badge.textContent = picked.length < total
                ? fmt(uiTr('tap_word', uiLang), { n: picked.length + 1, c: picked.length, t: total })
                : fmt(uiTr('submitted', uiLang), { c: picked.length, t: total });
              bar.sync(picked.length > 0);
              if (picked.length >= total) {
                locked = true;
                finish(picked.slice());
              }
            });
            pool.appendChild(b);
            return b;
          });
          const bar = makeUndoBar({
            lang: uiLang,
            onUndo() {
              if (locked || signal.cancelled || !picked.length) return;
              const idx = picked.pop();
              const b = buttons[idx];
              if (b) { delete b.dataset.picked; b.classList.remove('is-picked'); b.setAttribute('aria-pressed', 'false'); }
              repaint();
              bar.sync(picked.length > 0);
            },
            onRestart() {
              if (locked || signal.cancelled) return;
              picked.length = 0;
              repaint();
              bar.sync(false);
            },
          });
          const repaint = () => {
            buttons.forEach((b) => {
              delete b.dataset.picked;
              b.classList.remove('is-picked');
              b.setAttribute('aria-pressed', 'false');
            });
            picked.forEach((idx) => {
              const b = buttons[idx];
              if (!b) return;
              b.dataset.picked = '1';
              b.classList.add('is-picked');
              b.setAttribute('aria-pressed', 'true');
            });
            badge.textContent = picked.length < total
              ? fmt(uiTr('tap_word', uiLang), { n: picked.length + 1, c: picked.length, t: total })
              : fmt(uiTr('submitted', uiLang), { c: picked.length, t: total });
          };
          bar.sync(false);
          undoBars.push(bar);
          installRoving(pool, buttons, (idx) => buttons[idx].click());
          body.append(badge, pool, bar.bar);
        } else if (game === 'card-match') {
          const rows = Number(stimulus.rows) || 4;
          const cols = Number(stimulus.cols) || 4;
          const deck = Array.isArray(stimulus.deck) ? stimulus.deck : null;
          const sealed = Array.isArray(stimulus.sealedDeck) ? stimulus.sealedDeck : null;
          const size = deck ? deck.length : (sealed ? sealed.length : rows * cols);
          const totalPairs = Number(stimulus.pairCount) || size / 2;
          const known = new Map();
          if (deck) deck.forEach((sym, idx) => known.set(idx, sym));
          const log = [];
          const matched = new Set();
          const flipped = [];
          let invalid = 0;
          let busy = false;
          let locked = false;
          const badge = el('p', 'mem-progress', fmt(uiTr('pairs_progress', uiLang), { c: 0, t: totalPairs, m: 0 }));
          badge.setAttribute('aria-live', 'polite');
          badge.setAttribute('role', 'status');
          const grid = el('div', 'mem-cardgrid');
          grid.style.setProperty('--mem-cols', String(cols));
          /* T-065：翻面过渡 —— 90ms 中缝收窄（scaleX .12）→ 换符号 → 90ms 展开，符号不在 0ms 硬蹦。
             prefers-reduced-motion 下直接换符号（符号始终可读，不做缩放）。 */
          const reducedMotion = () => {
            try {
              return typeof window.matchMedia === 'function'
                && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            } catch (_) { return false; }
          };
          const flipFace = (btn, sym) => {
            if (!btn) return;
            if (reducedMotion()) { btn.textContent = sym; btn.classList.add('is-open'); return; }
            btn.classList.add('is-flipping');
            setTimeout(() => {
              if (signal.cancelled) return;
              btn.textContent = sym;
              btn.classList.remove('is-flipping');
              btn.classList.add('is-open');
            }, 90);
          };
          const cards = Array.from({ length: size }, (_, idx) => {
            const b = el('button', 'mem-card');
            b.type = 'button';
            b.textContent = '•';
            /* T-015：翻开后 aria-label 动态包含牌面符号，不再只有 Card N */
            b.setAttribute('aria-label', fmt(uiTr('card_face_down', uiLang), { n: idx + 1 }));
            b.addEventListener('click', async () => {
              if (locked || busy || signal.cancelled || matched.has(idx) || flipped.includes(idx)) return;
              /* T-015：点击瞬间即更新为「已翻开」动态标签，封存牌无 revealCard 时也可读 */
              b.setAttribute('aria-label', fmt(uiTr('card_face_up', uiLang), { n: idx + 1, sym: '?' }));
              let sym = known.get(idx);
              // T-002：封存卡位必须经逐次翻牌通道取单卡符号，绝不一次拿全牌面
              if (sym === undefined && typeof revealCard === 'function') {
                busy = true;
                try {
                  const revealed = await revealCard(idx);
                  if (signal.cancelled || locked) return;
                  sym = revealed;
                  known.set(idx, sym);
                } finally {
                  if (!signal.cancelled) busy = false;
                }
              }
              if (sym === undefined) return;
              flipFace(b, sym);
              b.setAttribute('aria-label', fmt(uiTr('card_face_up', uiLang), { n: idx + 1, sym }));
              flipped.push(idx);
              if (flipped.length < 2) return;
              const [a, ci] = flipped;
              log.push([a, ci]);
              busy = true;
              if (known.get(a) === known.get(ci)) {
                matched.add(a); matched.add(ci);
                cards[a].classList.add('is-matched');
                cards[ci].classList.add('is-matched');
                cards[a].setAttribute('aria-label', fmt(uiTr('card_matched', uiLang), { n: a + 1, sym: known.get(a) }));
                cards[ci].setAttribute('aria-label', fmt(uiTr('card_matched', uiLang), { n: ci + 1, sym: known.get(ci) }));
                flipped.length = 0;
                busy = false;
                badge.textContent = fmt(uiTr('pairs_progress', uiLang), { c: matched.size / 2, t: totalPairs, m: invalid });
                if (matched.size === size) {
                  locked = true;
                  finish(log);
                }
              } else {
                invalid++;
                /* T-065：第 2 张一出现就立即 +1 masmatch 计数并标红，不再等到翻回才告知罚分；
                   busy 窗口给网格加 .is-busy 锁定态，避免「点了没反应」的无声吞点。 */
                grid.classList.add('is-busy');
                cards[a].classList.add('is-mismatch');
                cards[ci].classList.add('is-mismatch');
                badge.textContent = fmt(uiTr('pairs_progress', uiLang), { c: matched.size / 2, t: totalPairs, m: invalid });
                setTimeout(() => {
                  if (signal.cancelled) return;
                  grid.classList.remove('is-busy');
                  for (const f of flipped) {
                    cards[f].classList.remove('is-mismatch');
                    cards[f].classList.remove('is-open', 'is-flipping');
                    cards[f].textContent = '•';
                    cards[f].setAttribute('aria-label', fmt(uiTr('card_face_down', uiLang), { n: f + 1 }));
                  }
                  flipped.length = 0;
                  busy = false;
                  badge.textContent = fmt(uiTr('pairs_progress', uiLang), { c: matched.size / 2, t: totalPairs, m: invalid });
                }, 600);
              }
            });
            grid.appendChild(b);
            return b;
          });
          installRoving(grid, cards, (idx) => cards[idx].click(), cols);
          body.append(badge, grid);
        } else {
          fail(new Error('unsupported_game:' + game));
        }

        /* 提示只在锚点与骨架都完成后切换 —— 避免「Recall now!」空窗 */
        hint.textContent = stimulus.game === 'card-match'
          ? uiTr('match_pairs', uiLang)
          : uiTr('recall_now', uiLang);
        if (stimulus.allowRepeat === true && stimulus.game !== 'card-match') {
          const notice = el('p', 'mem-repeat-notice', uiTr('repeat_notice', uiLang));
          hint.after(notice);
        }
      } catch (err) {
        if (signal.cancelled) done(null);
        else fail(err);
      }
    })().catch((err) => {
      if (signal.cancelled) done(null);
      else fail(err);
    });
  });
}
