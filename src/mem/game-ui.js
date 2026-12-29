/* ═══════════════════════════════════════════════════════════════
   MEM-REBOOT Wave 3 + 2026-12-29 三款新游 · 7 款游戏的刺激展示与作答 UI
   ───────────────────────────────────────────────────────────────
   严格按 publicMemView / judgeMem 契约：
   · number-recall   : digits[]           → answer 数字字符串 /^[0-9]+$/
   · sequence-memory : grid, seq[]        → answer 格号数组（逐位前缀）
   · chimp-test      : grid, positions[]  → answer 格号数组，按 1..N 升序
   · emoji-ghost     : grid[], options[]  → answer 选项下标 0..3（4 选 1 再认）
                                            绝不读取 stimulus.missing
   · color-recall    : grid, palette[], targets[{cell,color}] → answer 同形状前缀
   · word-recall     : words[], choices[] → answer choices 下标数组（按序点回）
   · card-match      : rows, cols, deck[] → answer [[i,j], ...] 翻牌日志
   ═══════════════════════════════════════════════════════════════ */

export const GAME_META = Object.freeze({
  'sequence-memory': {
    title: 'Sequence Memory', short: 'Sequence',
    desc: 'Watch the 3×3 tiles flash, then tap them back in the exact order.',
    tag: '3×3 · ordered',
  },
  'number-recall': {
    title: 'Number Recall', short: 'Digits',
    desc: 'Memorize the digit string, then type it back exactly.',
    tag: '3–30 digits',
  },
  'chimp-test': {
    title: 'Chimp Test', short: 'Chimp Test',
    // D4：与统一后的 ordered 判分口径一致（先看数字位置 → 消失后按 1..N 升序点回）
    desc: 'Numbers 1…N flash on a 5×5 grid, then vanish. Tap their squares in order 1, 2, 3… — the round stops at the first mistake.',
    tag: '1…N ascending',
  },
  'emoji-ghost': {
    title: 'Emoji Recall', short: 'Emoji Recall',
    desc: 'Study the emoji set, then pick the one that appeared from four lookalikes.',
    tag: '4 choices',
  },
  'color-recall': {
    title: 'Color Recall', short: 'Color',
    desc: 'Colored tiles flash on a 3×3 grid, then vanish. Pick the color and tap its square in the same order — one mistake stops the round.',
    tag: '3×3 · color + spot',
  },
  'word-recall': {
    title: 'Word Recall', short: 'Words',
    desc: 'Study an ordered list of words, then tap them back in the exact order from a shuffled pool with lookalike distractors.',
    tag: '6–40 words · ordered',
  },
  'card-match': {
    title: 'Card Match', short: 'Cards',
    desc: 'Flip cards to find every pair. Every mismatched flip costs points — remember the deck, not just the timer.',
    tag: '4×4 → 6×6 · pairs',
  },
});

export const LAUNCH_GAMES = Object.freeze([
  'sequence-memory', 'number-recall', 'chimp-test', 'emoji-ghost',
  'color-recall', 'word-recall', 'card-match',
]);

export const PHASE2_GAMES = Object.freeze([]);

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = String(text);
  return n;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function wait(ms, signal) {
  return new Promise((resolve) => {
    let done = false;
    let poll = null;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(t);
      if (poll) { clearInterval(poll); poll = null; }
      resolve();
    };
    const t = setTimeout(finish, Math.max(0, ms));
    // 取消时最多 40ms 内结束；正常结束时由 finish() 清掉轮询，避免永久定时器
    if (signal) poll = setInterval(() => { if (signal.cancelled) finish(); }, 40);
  });
}

/** 展示阶段：渲染刺激并在展示结束后清空 DOM（防 DevTools/截图作弊残留） */
async function showStimulus(stage, stimulus, signal) {
  const host = el('div', 'mem-show');
  stage.appendChild(host);

  const game = stimulus.game;
  if (game === 'number-recall') {
    const digits = stimulus.digits || [];
    const row = el('div', 'mem-digits');
    for (const d of digits) row.appendChild(el('span', 'mem-digit', d));
    host.appendChild(row);
    await wait(Math.max(900, digits.length * 300), signal);
  } else if (game === 'sequence-memory') {
    const n = Number(stimulus.grid) || 3;
    const grid = el('div', `mem-grid mem-grid-${n}`);
    const cells = [];
    for (let i = 0; i < n * n; i++) {
      const c = el('button', 'mem-cell');
      c.type = 'button';
      c.disabled = true;
      grid.appendChild(c);
      cells.push(c);
    }
    host.appendChild(grid);
    for (const idx of (stimulus.seq || [])) {
      if (signal && signal.cancelled) break;
      if (cells[idx]) cells[idx].classList.add('is-lit');
      await wait(430, signal);
      if (cells[idx]) cells[idx].classList.remove('is-lit');
      await wait(140, signal);
    }
  } else if (game === 'chimp-test') {
    const n = Number(stimulus.grid) || 5;
    const grid = el('div', `mem-grid mem-grid-${n}`);
    const cells = [];
    for (let i = 0; i < n * n; i++) {
      const c = el('button', 'mem-cell');
      c.type = 'button';
      c.disabled = true;
      grid.appendChild(c);
      cells.push(c);
    }
    (stimulus.positions || []).forEach((cellIdx, i) => {
      if (cells[cellIdx]) {
        cells[cellIdx].textContent = String(i + 1);
        cells[cellIdx].classList.add('is-number');
      }
    });
    host.appendChild(grid);
    await wait(Math.max(1200, (stimulus.len || 4) * 280), signal);
  } else if (game === 'emoji-ghost') {
    const row = el('div', 'mem-emojis');
    for (const emoji of (stimulus.grid || [])) row.appendChild(el('span', 'mem-emoji', emoji));
    host.appendChild(row);
    await wait(Math.max(1100, (stimulus.len || 4) * 240), signal);
  } else if (game === 'color-recall') {
    const n = Number(stimulus.grid) || 3;
    const grid = el('div', `mem-grid mem-grid-${n}`);
    const cells = [];
    for (let i = 0; i < n * n; i++) {
      const c = el('button', 'mem-cell');
      c.type = 'button';
      c.disabled = true;
      grid.appendChild(c);
      cells.push(c);
    }
    host.appendChild(grid);
    const palette = stimulus.palette || [];
    for (const t of (stimulus.targets || [])) {
      if (signal && signal.cancelled) break;
      const c = cells[t.cell];
      const color = palette[t.color] || '#4363D8';
      if (c) {
        c.style.background = color;
        c.classList.add('is-lit');
      }
      await wait(430, signal);
      if (c) {
        c.style.background = '';
        c.classList.remove('is-lit');
      }
      await wait(140, signal);
    }
  } else if (game === 'word-recall') {
    const words = stimulus.words || [];
    const per = Math.max(170, Math.min(420, Math.floor(2600 / Math.max(1, words.length))));
    const label = el('p', 'mem-word-flash-label', 'Remember the order…');
    const box = el('div', 'mem-word-flash');
    host.append(label, box);
    for (let i = 0; i < words.length; i++) {
      if (signal && signal.cancelled) break;
      label.textContent = `Word ${i + 1} / ${words.length}`;
      box.textContent = words[i];
      await wait(per, signal);
    }
  } else if (game === 'card-match') {
    // 翻牌游戏没有「记忆闪现」阶段，仅给极短的洗牌过渡，随后立即开局
    const label = el('p', 'mem-round-hint', 'Shuffling the deck…');
    host.appendChild(label);
    await wait(250, signal);
  }
  host.remove();
}

/** 单个 round 的完整交互：展示 → recall-start 锚点 → 作答 → 返回 {answer, ms}
 *  取消（signal.cancelled / signal.onCancel）时 resolve(null) —— 绝不悬空 Promise。 */
export function renderRound(stage, stimulus, { timing, anchor, signal = { cancelled: false } } = {}) {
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
      const meta = GAME_META[stimulus.game] || { title: stimulus.game, desc: '' };
      const head = el('div', 'mem-round-head');
      head.appendChild(el('span', 'mem-round-level', `Level ${stimulus.level}`));
      head.appendChild(el('span', 'mem-round-title', meta.title));
      stage.appendChild(head);
      const hint = el('p', 'mem-round-hint', 'Memorize…');
      stage.appendChild(hint);
      const body = el('div', 'mem-round-body');
      stage.appendChild(body);

      try {
        await showStimulus(body, stimulus, signal);
        if (signal.cancelled) return done(null);
        hint.textContent = stimulus.game === 'card-match' ? 'Match every pair!' : 'Recall now!';

        // 展示结束才首次锚定，首写胜出不可刷新
        const anchorResult = await anchor();
        const anchorAt = Date.now();
        const minMs = Math.max(0, Number(timing && timing.minAnswerMs) || 0);
        if (signal.cancelled) return done(null);

        const finish = (answer) => {
          const waitMs = Math.max(0, anchorAt + minMs - Date.now());
          setTimeout(() => {
            if (signal.cancelled) return done(null);
            const ms = Math.max(1, Math.round(Date.now() - anchorAt));
            done({ answer, ms, anchorResult });
          }, waitMs);
        };

        const game = stimulus.game;
        if (game === 'number-recall') {
          const form = el('form', 'mem-form');
          const input = el('input', 'mem-input');
          input.type = 'text';
          input.inputMode = 'numeric';
          input.autocomplete = 'off';
          input.pattern = '[0-9]*';
          input.maxLength = 40;
          input.placeholder = `Type ${stimulus.len} digits`;
          input.setAttribute('aria-label', 'Digits you remember');
          const btn = el('button', 'mem-primary', 'Submit');
          btn.type = 'submit';
          form.append(input, btn);
          form.addEventListener('submit', (e) => {
            e.preventDefault();
            const val = input.value.trim();
            if (!/^[0-9]+$/.test(val)) return;
            finish(val);
          });
          body.replaceChildren(form);
          input.focus();
        } else if (game === 'sequence-memory' || game === 'chimp-test') {
          const n = Number(stimulus.grid) || (game === 'chimp-test' ? 5 : 3);
          const total = Number(stimulus.len) || 0;
          const grid = el('div', `mem-grid mem-grid-${n} is-interactive`);
          const picked = [];
          let locked = false;
          // D4：chimp-test 在所有模式（solo / 房间 / Pass&Play）统一按 1..N 升序提示
          const nextLabel = (count) => {
            if (game === 'chimp-test') {
              return count < total
                ? `Tap ${count + 1} next · ${count} / ${total}`
                : `Submitted · ${count} / ${total}`;
            }
            return `Tap tile ${count + 1} next · ${count} / ${total}`;
          };
          const badge = el('p', 'mem-progress', nextLabel(0));
          const cells = [];
          for (let i = 0; i < n * n; i++) {
            const c = el('button', 'mem-cell is-pickable');
            c.type = 'button';
            c.setAttribute('aria-label', `Grid cell ${i + 1}`);
            grid.appendChild(c);
            cells.push(c);
          }
          const onClick = (idx) => {
            if (locked || signal.cancelled) return;
            const c = cells[idx];
            if (!c || c.classList.contains('is-picked')) return;
            picked.push(idx);
            c.classList.add('is-picked');
            c.textContent = String(picked.length);
            badge.textContent = nextLabel(picked.length);
            if (picked.length >= total) {
              locked = true;
              finish(picked);
            }
          };
          cells.forEach((c, i) => c.addEventListener('click', () => onClick(i)));
          body.append(badge, grid);
        } else if (game === 'emoji-ghost') {
          const wrap = el('div', 'mem-options');
          const options = stimulus.options || [];
          options.forEach((emoji, idx) => {
            const b = el('button', 'mem-option');
            b.type = 'button';
            b.appendChild(el('span', 'mem-option-emoji', emoji));
            b.appendChild(el('span', 'mem-option-key', `Option ${idx + 1}`));
            b.addEventListener('click', () => finish(idx));
            wrap.appendChild(b);
          });
          body.appendChild(wrap);
        } else if (game === 'color-recall') {
          const n = Number(stimulus.grid) || 3;
          const total = (stimulus.targets || []).length;
          const palette = stimulus.palette || [];
          const picked = [];
          let activeColor = null;
          let locked = false;
          const badge = el('p', 'mem-progress', `Pick a color, then tap its cell #1 · 0 / ${total}`);
          const swatches = el('div', 'mem-palette');
          const colorBtns = palette.map((hex, idx) => {
            const b = el('button', 'mem-swatch');
            b.type = 'button';
            b.style.background = hex;
            b.setAttribute('aria-label', `Color ${idx + 1}`);
            b.addEventListener('click', () => {
              if (locked || signal.cancelled) return;
              activeColor = idx;
              colorBtns.forEach((x, i) => x.classList.toggle('is-active', i === idx));
              badge.textContent = `Color ${idx + 1} chosen — tap its cell #${picked.length + 1} · ${picked.length} / ${total}`;
            });
            swatches.appendChild(b);
            return b;
          });
          const grid = el('div', `mem-grid mem-grid-${n} is-interactive`);
          const cells = [];
          for (let i = 0; i < n * n; i++) {
            const c = el('button', 'mem-cell is-pickable');
            c.type = 'button';
            c.setAttribute('aria-label', `Grid cell ${i + 1}`);
            grid.appendChild(c);
            cells.push(c);
          }
          const onClick = (idx) => {
            if (locked || signal.cancelled || activeColor === null) return;
            const c = cells[idx];
            if (!c || c.classList.contains('is-picked')) return;
            picked.push({ cell: idx, color: activeColor });
            c.classList.add('is-picked');
            c.style.background = palette[activeColor] || '';
            c.textContent = String(picked.length);
            activeColor = null;
            colorBtns.forEach((x) => x.classList.remove('is-active'));
            badge.textContent = picked.length < total
              ? `Pick a color, then tap its cell #${picked.length + 1} · ${picked.length} / ${total}`
              : `Submitted · ${picked.length} / ${total}`;
            if (picked.length >= total) {
              locked = true;
              finish(picked);
            }
          };
          cells.forEach((c, i) => c.addEventListener('click', () => onClick(i)));
          body.append(badge, swatches, grid);
        } else if (game === 'word-recall') {
          const total = (stimulus.words || []).length;
          const choices = stimulus.choices || stimulus.words || [];
          const picked = [];
          let locked = false;
          const badge = el('p', 'mem-progress', `Tap word 1 next · 0 / ${total}`);
          const pool = el('div', 'mem-wordpool');
          const buttons = choices.map((w, idx) => {
            const b = el('button', 'mem-wordchoice');
            b.type = 'button';
            b.textContent = w;
            b.addEventListener('click', () => {
              if (locked || signal.cancelled || b.disabled) return;
              picked.push(idx);
              b.disabled = true;
              b.classList.add('is-picked');
              badge.textContent = picked.length < total
                ? `Tap word ${picked.length + 1} next · ${picked.length} / ${total}`
                : `Submitted · ${picked.length} / ${total}`;
              if (picked.length >= total) {
                locked = true;
                finish(picked);
              }
            });
            pool.appendChild(b);
            return b;
          });
          body.append(badge, pool);
        } else if (game === 'card-match') {
          const rows = Number(stimulus.rows) || 4;
          const cols = Number(stimulus.cols) || 4;
          const deck = stimulus.deck || [];
          const totalPairs = Number(stimulus.pairCount) || deck.length / 2;
          const log = [];
          const matched = new Set();
          const flipped = [];
          let invalid = 0;
          let busy = false;
          let locked = false;
          const badge = el('p', 'mem-progress', `Pairs 0 / ${totalPairs} · mismatches 0`);
          const grid = el('div', 'mem-cardgrid');
          grid.style.setProperty('--mem-cols', String(cols));
          const cards = deck.map((sym, idx) => {
            const b = el('button', 'mem-card');
            b.type = 'button';
            b.textContent = '•';
            b.setAttribute('aria-label', `Card ${idx + 1}`);
            b.addEventListener('click', () => {
              if (locked || busy || signal.cancelled || matched.has(idx) || flipped.includes(idx)) return;
              b.textContent = sym;
              b.classList.add('is-open');
              flipped.push(idx);
              if (flipped.length < 2) return;
              const [a, ci] = flipped;
              log.push([a, ci]);
              busy = true;
              if (deck[a] === deck[ci]) {
                matched.add(a); matched.add(ci);
                cards[a].classList.add('is-matched');
                cards[ci].classList.add('is-matched');
                flipped.length = 0;
                busy = false;
                badge.textContent = `Pairs ${matched.size / 2} / ${totalPairs} · mismatches ${invalid}`;
                if (matched.size === deck.length) {
                  locked = true;
                  finish(log);
                }
              } else {
                invalid++;
                setTimeout(() => {
                  if (signal.cancelled) return;
                  for (const f of flipped) {
                    cards[f].textContent = '•';
                    cards[f].classList.remove('is-open');
                  }
                  flipped.length = 0;
                  busy = false;
                  badge.textContent = `Pairs ${matched.size / 2} / ${totalPairs} · mismatches ${invalid}`;
                }, 450);
              }
            });
            grid.appendChild(b);
            return b;
          });
          body.append(badge, grid);
        } else {
          fail(new Error('unsupported_game:' + game));
        }
      } catch (err) {
        if (signal.cancelled) done(null);
        else fail(err);
      }
    })();
  });
}
