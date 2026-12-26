/**
 * arena-more-menu.ts · T9 /train 顶栏 ⋯ 更多菜单（非模态 role=menu）
 * - 全屏项仅在 requestFullscreen 特性检测通过时渲染
 * - 触感项仅在 navigator.vibrate 特性检测通过时渲染（12ms，低动效强制静默）
 * - 附低动效开关（写 arena-motion + data-motion），Esc 优先于退出守卫关闭菜单
 */
import { arenaEnabled } from './config.ts';
import { getLang } from './i18n.ts';
import {
  canUseArenaFullscreen,
  toggleArenaFullscreen,
  canUseHaptics,
  isHapticsEnabled,
  setHapticsEnabled,
  hapticTick,
  getMenuStrings,
  MOTION_PREF_STORAGE_KEY,
} from '../shared/device-capabilities.ts';

const MORE_SVG = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="5" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="19" cy="12" r="1.2" fill="currentColor"/></svg>';

let initialized = false;

function readStored(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}

function writeStored(key: string, value: string): void {
  try { window.localStorage.setItem(key, value); } catch { /* ignore */ }
}

export function isSiteMotionReduced(): boolean {
  const stored = readStored(MOTION_PREF_STORAGE_KEY);
  if (stored === 'reduced') return true;
  if (stored === 'full') return false;
  try {
    return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function applySiteMotion(reduced: boolean): void {
  try {
    document.documentElement.dataset.motion = reduced ? 'reduced' : 'full';
  } catch { /* noop */ }
}

export function initArenaMoreMenu(): void {
  if (initialized || !arenaEnabled || typeof document === 'undefined' || !document.body) return;
  const top = document.querySelector('.battle-top') as HTMLElement | null;
  if (!top || document.getElementById('arenaMoreBtn')) return;
  initialized = true;

  applySiteMotion(isSiteMotionReduced());

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'arenaMoreBtn';
  btn.className = 'arena-more-btn';
  btn.innerHTML = MORE_SVG;
  btn.setAttribute('aria-haspopup', 'menu');
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls', 'arenaMoreMenu');

  const helpBtn = document.getElementById('kbdHelpBtn');
  if (helpBtn && helpBtn.parentElement === top) top.insertBefore(btn, helpBtn);
  else top.appendChild(btn);

  let menu: HTMLElement | null = null;

  const buildOrSyncMenu = (): HTMLElement => {
    if (!menu) {
      menu = document.createElement('div');
      menu.id = 'arenaMoreMenu';
      menu.className = 'arena-more-menu';
      menu.setAttribute('role', 'menu');
      menu.hidden = true;
      document.body.appendChild(menu);

      menu.addEventListener('keydown', (e: KeyboardEvent) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const items = Array.from(menu!.querySelectorAll<HTMLElement>('.arena-more-item'));
          if (!items.length) return;
          const idx = items.indexOf(document.activeElement as HTMLElement);
          const next = e.key === 'ArrowDown'
            ? (idx + 1) % items.length
            : (idx <= 0 ? items.length - 1 : idx - 1);
          try { items[next].focus({ preventScroll: true }); } catch { items[next].focus(); }
        }
      });
    }
    menu.textContent = '';
    const s = getMenuStrings(getLang());

    const addItem = (id: string, label: string, checked: boolean | null, onClick: () => void): void => {
      const item = document.createElement('button');
      item.type = 'button';
      item.id = id;
      item.className = 'arena-more-item';
      item.setAttribute('role', checked === null ? 'menuitem' : 'menuitemcheckbox');
      if (checked !== null) item.setAttribute('aria-checked', String(checked));
      const lbl = document.createElement('span');
      lbl.className = 'arena-more-item-label';
      lbl.textContent = label;
      item.appendChild(lbl);
      if (checked !== null) {
        const pill = document.createElement('span');
        pill.className = 'arena-more-item-pill';
        pill.setAttribute('aria-hidden', 'true');
        item.appendChild(pill);
      }
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        onClick();
      });
      menu!.appendChild(item);
    };

    if (canUseArenaFullscreen(document)) {
      addItem('arenaMoreFullscreen', document.fullscreenElement ? s.exitFullscreen : s.fullscreen, null, () => {
        closeMenu(true);
        toggleArenaFullscreen(document);
      });
    }
    if (canUseHaptics(window)) {
      addItem('arenaMoreHaptics', s.haptics, isHapticsEnabled(window), () => {
        const next = !isHapticsEnabled(window);
        setHapticsEnabled(window, next);
        if (next) hapticTick(window, 12, document);
        syncItems();
      });
    }
    addItem('arenaMoreMotion', s.motion, isSiteMotionReduced(), () => {
      const next = !isSiteMotionReduced();
      writeStored(MOTION_PREF_STORAGE_KEY, next ? 'reduced' : 'full');
      applySiteMotion(next);
      syncItems();
    });
    return menu;
  };

  const syncItems = (): void => {
    if (!menu) return;
    const s = getMenuStrings(getLang());
    const h = document.getElementById('arenaMoreHaptics');
    if (h) {
      const on = isHapticsEnabled(window);
      h.setAttribute('aria-checked', String(on));
      const lbl = h.querySelector('.arena-more-item-label');
      if (lbl) lbl.textContent = s.haptics;
    }
    const m = document.getElementById('arenaMoreMotion');
    if (m) {
      m.setAttribute('aria-checked', String(isSiteMotionReduced()));
      const lbl = m.querySelector('.arena-more-item-label');
      if (lbl) lbl.textContent = s.motion;
    }
    const f = document.getElementById('arenaMoreFullscreen');
    if (f) {
      const lbl = f.querySelector('.arena-more-item-label');
      if (lbl) lbl.textContent = document.fullscreenElement ? s.exitFullscreen : s.fullscreen;
    }
    btn.setAttribute('aria-label', s.more);
    btn.setAttribute('title', s.more);
  };

  const isOpen = (): boolean => Boolean(menu && !menu.hidden);

  function openMenu(): void {
    buildOrSyncMenu();
    if (!menu) return;
    menu.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    const first = menu.querySelector<HTMLElement>('.arena-more-item');
    if (first) { try { first.focus({ preventScroll: true }); } catch { first.focus(); } }
  }

  function closeMenu(restoreFocus: boolean): void {
    if (!menu || menu.hidden) return;
    menu.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    if (restoreFocus) { try { btn.focus({ preventScroll: true }); } catch { btn.focus(); } }
  }

  syncItems();

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (isOpen()) closeMenu(true);
    else openMenu();
  });

  document.addEventListener('pointerdown', (e: Event) => {
    if (!isOpen()) return;
    const t = e.target as Node | null;
    if (!t) return;
    if (menu && menu.contains(t)) return;
    if (btn.contains(t)) return;
    closeMenu(false);
  }, true);

  document.addEventListener('click', (e: Event) => {
    if (!isOpen()) return;
    const t = e.target as Node | null;
    if (!t || (!menu!.contains(t) && !btn.contains(t))) closeMenu(false);
  }, true);

  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !isOpen()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    closeMenu(true);
  }, true);

  document.addEventListener('fullscreenchange', () => { syncItems(); });
  window.addEventListener('i18n:change', syncItems);
  window.addEventListener('i18n:ready', syncItems);
  window.addEventListener('pagehide', () => { closeMenu(false); });
}
