import { beforeEach, describe, expect, it, vi } from 'vitest';
const tick = () => new Promise((r) => setTimeout(r, 30));
const $$ = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
const button = (t: string) => $$('button').find((b) => (b.textContent ?? '').includes(t));
async function boot(onboarded = true) {
  localStorage.clear(); sessionStorage.clear(); if (onboarded) localStorage.setItem('au_onboarded', '1');
  document.body.innerHTML = '<div id="app"></div>'; vi.resetModules(); await import('../main'); await tick();
}
describe('Gmail-style UI', () => {
  beforeEach(() => { document.body.innerHTML = ''; });
  it('renders header, folders, list and reading pane', async () => {
    await boot();
    expect($$('.folder').length).toBe(8); expect($$('.row').length).toBe(24); expect(document.querySelector('.reader h2.subject')).not.toBeNull(); expect(document.getElementById('q')).not.toBeNull();
  });
  it('filters by folder and by search', async () => {
    await boot(); button('Quarantine')?.click(); await tick(); expect($$('.row').length).toBe(8);
    button('All audited')?.click(); await tick();
    const q = document.getElementById('q') as HTMLInputElement; q.value = 'gcash'; q.dispatchEvent(new Event('input')); expect($$('.row').length).toBe(1);
  });
  it('restores a message and Undo brings it back', async () => {
    await boot(); button('Quarantine')?.click(); await tick();
    button('Restore to inbox')?.click(); await tick(); expect($$('.row').length).toBe(7); expect(document.getElementById('toast')?.textContent).toMatch(/Restored/);
    button('Undo')?.click(); await tick(); expect($$('.row').length).toBe(8);
  });
  it('explains the score and never renders email HTML', async () => {
    await boot(); button('Quarantine')?.click(); await tick();
    expect(document.querySelector('.whylist')?.textContent).toMatch(/DMARC failed/); expect(document.querySelector('.reader a, .reader img, .reader script')).toBeNull();
  });
  it('supports keyboard shortcuts and the help center', async () => {
    await boot(); window.dispatchEvent(new KeyboardEvent('keydown', { key: '?' })); await tick(); expect(document.querySelector('.helpbox')).not.toBeNull();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await tick(); expect(document.querySelector('.helpbox')).toBeNull();
  });
  it('shows the welcome tour on first run and remembers completion', async () => {
    await boot(false); expect(document.querySelector('.welcome')?.textContent).toMatch(/Welcome to Auditech/);
    button('Skip')?.click(); await tick(); expect(document.querySelector('.welcome')).toBeNull(); expect(localStorage.getItem('au_onboarded')).toBe('1');
  });
  it('opens settings with the setup guide', async () => {
    await boot(); button('Connect your Gmail')?.click(); await tick(); expect(document.querySelector('.drawer .steps')?.textContent).toMatch(/Gmail API/);
  });
});
