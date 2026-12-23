import { stripUnsafe } from '../engine/sanitize';
/** textContent only: untrusted strings can never become markup. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = stripUnsafe(text); return e;
}
export function btn(label: string, cls: string, fn: () => void, title = ''): HTMLButtonElement {
  const b = h('button', cls, label); b.type = 'button'; b.onclick = fn; if (title) b.title = title; return b;
}
export function iconBtn(glyph: string, label: string, fn: () => void): HTMLButtonElement {
  const b = btn(glyph, 'icon', fn, label); b.setAttribute('aria-label', label); return b;
}
export function shield(): SVGSVGElement {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', '24'); s.setAttribute('height', '24'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', 'M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5l-8-3Zm-1.2 14.2-3.5-3.5 1.4-1.4 2.1 2.1 4.6-4.6 1.4 1.4-6 6Z'); p.setAttribute('fill', 'currentColor');
  s.append(p); return s;
}
let timer: number | undefined;
/** Gmail-style snackbar with optional Undo. Lives outside #app so re-renders do not remove it. */
export function toast(msg: string, undo?: () => void): void {
  const el = document.getElementById('toast') ?? Object.assign(document.createElement('div'), { id: 'toast' });
  if (!el.isConnected) { el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); document.body.append(el); }
  el.replaceChildren(document.createTextNode(stripUnsafe(msg)));
  if (undo) el.append(btn('Undo', 'toastbtn', () => { undo(); el.classList.remove('show'); }));
  el.classList.add('show'); clearTimeout(timer); timer = window.setTimeout(() => el.classList.remove('show'), 6000);
}
export const initial = (s: string): string => (stripUnsafe(s).trim()[0] ?? '?').toUpperCase();
export function hue(s: string): number { let n = 0; for (const c of s) n = (n * 31 + c.charCodeAt(0)) % 360; return n; }
