import { getToken, setToken } from './auth';
const BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** One place for every Gmail call: retries 429/5xx with Retry-After or exponential backoff. Never retries 4xx auth/permission errors. */
export async function gmailRaw(path: string, init: { method?: string; body?: unknown } = {}, tries = 4): Promise<Response> {
  const t = getToken();
  if (!t) throw new Error('Not connected');
  for (let i = 0; ; i++) {
    const r = await fetch(`${BASE}/${path}`, { method: init.method ?? 'GET', headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: init.body ? JSON.stringify(init.body) : undefined });
    if (r.ok) return r;
    if (r.status === 401) { setToken(null); throw new Error('Session expired. Reconnect Gmail.'); }
    if (!(r.status === 429 || r.status >= 500) || i >= tries - 1) throw new Error(`Gmail API ${r.status}`);
    const ra = r.headers.get('Retry-After');
    await sleep(ra !== null && !Number.isNaN(Number(ra)) ? Number(ra) * 1000 : 500 * 2 ** i);
  }
}
export async function gmail<R>(path: string, init: { method?: string; body?: unknown } = {}): Promise<R> {
  return (await (await gmailRaw(path, init)).json()) as R;
}
