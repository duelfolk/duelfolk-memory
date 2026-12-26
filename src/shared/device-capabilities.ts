/**
 * device-capabilities.ts · T9 Fullscreen / Haptics 能力检测与受控调用（无顶层 DOM 副作用）
 */

export const HAPTICS_STORAGE_KEY = 'arena-haptics';
export const MOTION_PREF_STORAGE_KEY = 'arena-motion';

type WinLike = (Window & typeof globalThis) | Record<string, any> | null | undefined;
type DocLike = Document | Record<string, any> | null | undefined;

export function canUseArenaFullscreen(doc: DocLike): boolean {
  try {
    if (!doc || !doc.documentElement) return false;
    const el = doc.documentElement as Element & { requestFullscreen?: unknown };
    if (!('requestFullscreen' in el) || typeof el.requestFullscreen !== 'function') return false;
    if (doc.fullscreenEnabled === false) return false;
    return true;
  } catch {
    return false;
  }
}

export function toggleArenaFullscreen(doc: DocLike): void {
  try {
    if (!doc) return;
    if (doc.fullscreenElement) {
      const exitFn = doc.exitFullscreen;
      if (typeof exitFn === 'function') {
        const p = exitFn.call(doc) as Promise<unknown> | undefined;
        if (p && typeof p.catch === 'function') p.catch(() => undefined);
      }
      return;
    }
    if (!canUseArenaFullscreen(doc)) return;
    const p = (doc.documentElement as HTMLElement).requestFullscreen() as unknown as Promise<unknown> | undefined;
    if (p && typeof p.catch === 'function') p.catch(() => undefined);
  } catch { /* noop */ }
}

export function canUseHaptics(win: WinLike, nav?: Navigator | Record<string, any> | null): boolean {
  try {
    const n: any = nav !== undefined ? nav : win?.navigator;
    if (!n) return false;
    return 'vibrate' in n && typeof n.vibrate === 'function';
  } catch {
    return false;
  }
}

export function isHapticsEnabled(win: WinLike): boolean {
  try { return win?.localStorage?.getItem(HAPTICS_STORAGE_KEY) !== 'off'; } catch { return true; }
}

export function setHapticsEnabled(win: WinLike, enabled: boolean): void {
  try { win?.localStorage?.setItem(HAPTICS_STORAGE_KEY, enabled ? 'on' : 'off'); } catch { /* ignore */ }
}

export function isReducedMotionForHaptics(win: WinLike, doc?: DocLike): boolean {
  try {
    const d: any = doc ?? win?.document;
    if (d?.documentElement?.dataset?.motion === 'reduced') return true;
  } catch { /* ignore */ }
  try {
    if (win?.localStorage?.getItem(MOTION_PREF_STORAGE_KEY) === 'reduced') return true;
  } catch { /* ignore */ }
  try {
    if (typeof win?.matchMedia === 'function' && win.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
  } catch { /* ignore */ }
  return false;
}

export function hapticTick(win: WinLike, ms = 12, doc?: DocLike): boolean {
  if (!canUseHaptics(win) || !isHapticsEnabled(win) || isReducedMotionForHaptics(win, doc)) return false;
  try {
    const dur = Math.max(10, Math.min(15, Math.round(ms)));
    return Boolean(win?.navigator?.vibrate(dur));
  } catch {
    return false;
  }
}

export type CapLang = 'en' | 'zh' | 'ja' | 'es' | 'fr' | 'de';

export function normalizeCapLang(raw: unknown): CapLang {
  const s = String(raw || '').trim().toLowerCase().slice(0, 2);
  return s === 'zh' || s === 'ja' || s === 'es' || s === 'fr' || s === 'de' ? s : 'en';
}

export function getMenuStrings(langRaw: unknown): { more: string; haptics: string; fullscreen: string; exitFullscreen: string; motion: string } {
  const lang = normalizeCapLang(langRaw);
  const map: Record<CapLang, { more: string; haptics: string; fullscreen: string; exitFullscreen: string; motion: string }> = {
    en: { more: 'More options', haptics: 'Haptic feedback', fullscreen: 'Full screen', exitFullscreen: 'Exit full screen', motion: 'Reduce motion' },
    zh: { more: '更多设置', haptics: '触感反馈', fullscreen: '全屏模式', exitFullscreen: '退出全屏', motion: '减少动效' },
    ja: { more: 'その他の設定', haptics: '触覚フィードバック', fullscreen: '全画面表示', exitFullscreen: '全画面を終了', motion: '動きを減らす' },
    es: { more: 'Más opciones', haptics: 'Vibración háptica', fullscreen: 'Pantalla completa', exitFullscreen: 'Salir de pantalla completa', motion: 'Reducir movimiento' },
    fr: { more: 'Plus d’options', haptics: 'Vibration haptique', fullscreen: 'Plein écran', exitFullscreen: 'Quitter le plein écran', motion: 'Réduire les animations' },
    de: { more: 'Weitere Optionen', haptics: 'Haptisches Feedback', fullscreen: 'Vollbildmodus', exitFullscreen: 'Vollbild beenden', motion: 'Bewegung reduzieren' },
  };
  return map[lang];
}
