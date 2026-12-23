import { afterEach, describe, expect, it, vi } from 'vitest';
import { setToken } from './auth';
import { gmail } from './client';
const res = (status: number, body = '{}') => Promise.resolve(new Response(body, { status, headers: { 'Retry-After': '0' } }));
afterEach(() => { vi.unstubAllGlobals(); setToken(null); });
describe('gmail client retry', () => {
  it('retries a 429 and then succeeds', async () => {
    setToken('t'); const f = vi.fn().mockImplementationOnce(() => res(429)).mockImplementationOnce(() => res(200, '{"ok":1}')); vi.stubGlobal('fetch', f);
    expect(await gmail<{ ok: number }>('labels')).toEqual({ ok: 1 }); expect(f).toHaveBeenCalledTimes(2);
  });
  it('does not retry a 403', async () => { setToken('t'); const f = vi.fn(() => res(403)); vi.stubGlobal('fetch', f); await expect(gmail('labels')).rejects.toThrow('403'); expect(f).toHaveBeenCalledTimes(1); });
  it('gives up after 4 attempts on persistent 500s', async () => { setToken('t'); const f = vi.fn(() => res(500)); vi.stubGlobal('fetch', f); await expect(gmail('labels')).rejects.toThrow('500'); expect(f).toHaveBeenCalledTimes(4); });
  it('refuses to call without a token', async () => { await expect(gmail('labels')).rejects.toThrow('Not connected'); });
});
describe('session expiry', () => {
  it('clears the token on 401 and asks to reconnect', async () => {
    setToken('t'); vi.stubGlobal('fetch', vi.fn(() => res(401)));
    await expect(gmail('labels')).rejects.toThrow('expired');
    await expect(gmail('labels')).rejects.toThrow('Not connected');
  });
});
