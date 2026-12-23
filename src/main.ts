import './styles/main.css';
import { MOCK } from './data/mockEmails';
import { analyze } from './engine/heuristics';
import type { MailMsg, Row, Status } from './types/audit';
import { addWhitelist, removeWhitelist, wipeStore, getVerdicts, getWhitelist, putVerdict, setCounter } from './storage/auditStore';
import { connect, disconnect } from './gmail/auth';
import { ensureLabels } from './gmail/labels';
import { escalate, statusFor } from './engine/pipeline';
import { securityModal } from './ui/securityModal';
import { redactText } from './engine/redact';
import { gmailConnector, sandboxConnector, type MailConnector } from './connectors/mailConnector';
import { exportHistory } from './storage/exporter';
import { btn, h, hue, iconBtn, initial, shield, toast } from './ui/dom';
import { helpCenter, welcome } from './ui/help';

const toRow = (msg: MailMsg): Row => {
  const a = analyze(msg);
  const status: Status = a.category === 'Phishing & Scam' ? 'IN QUARANTINE BIN' : ['Keep in Inbox', 'Distribution & Access'].includes(a.category) ? 'INBOX' : 'ARCHIVED';
  return { msg, a, status, humanVerified: false, prevStatus: 'INBOX' };
};
const rows: Row[] = MOCK.map(toRow);
const geminiKey = (): string | null => (sessionStorage.getItem('au_gem_ok') === '1' ? sessionStorage.getItem('au_gem') || null : null);
const conn = (): MailConnector => (live ? gmailConnector : sandboxConnector);
let filter = 'All Audited'; let query = ''; const checked = new Set<string>();
let batch = 25; let watch: number | null = null; let labelMap: Record<string, string> = {}; let live = false;
let drawer = false; let note = ''; let whitelist: string[] = []; let reading = false; let sidebarOpen = window.innerWidth >= 900;
let dialog: 'welcome' | 'help' | 'security' | null = null;
let selected: string | null = rows[0]?.msg.id ?? null;

const FOLDERS: [string, string, string][] = [
  ['All Audited', 'All audited', 'var(--muted)'], ['Quarantine Bin', 'Quarantine', 'var(--bad)'], ['Keep in Inbox', 'Kept in inbox', 'var(--muted)'],
  ['Transaction Receipts', 'Receipts', '#f9ab00'], ['Account Logins', 'Logins', '#4285f4'], ['Marketing Emails', 'Marketing', '#a142f4'],
  ['Distribution & Access', 'Shared & access', '#34a853'], ['Trusted Domains', 'Trusted senders', 'var(--muted)'],
];
const inFilter = (r: Row, f: string): boolean => f === 'All Audited' || (f === 'Quarantine Bin' ? r.status === 'IN QUARANTINE BIN' : f === 'Trusted Domains' ? false : r.a.category === f);
const visible = (): Row[] => { const q = query.trim().toLowerCase(); return rows.filter((r) => inFilter(r, filter) && (!q || `${r.msg.subject} ${r.msg.fromName} ${r.msg.from} ${r.a.category}`.toLowerCase().includes(q))); };
const riskClass = (n: number): string => (n >= 40 ? 'hi' : n >= 25 ? 'mid' : 'lo');
const STATUS_LABEL: Record<Status, string> = { 'IN QUARANTINE BIN': 'Quarantined', ARCHIVED: 'Archived', INBOX: 'Inbox' };

// ---------- state changes (all reversible, all persisted) ----------
const snap = (s: Status): string[] => (s === 'INBOX' ? ['INBOX'] : s === 'ARCHIVED' ? [] : ['TRASH']);
/** Background saves must never surface as errors (storage can be blocked, e.g. some private modes). */
const quiet = (p: Promise<unknown>): void => { p.catch(() => undefined); };
function persist(r: Row): void {
  quiet(putVerdict({ id: r.msg.id, category: r.a.category, riskScore: r.a.riskScore, indicators: r.a.indicators, engine: r.a.engine, status: r.status, humanVerified: r.humanVerified, labelsBefore: snap(r.prevStatus), labelsAfter: snap(r.status), snippet: localStorage.getItem('au_pref_snippets') === '1' ? redactText(r.a.text).slice(0, 200) : '', ts: Date.now() }));
}
function move(r: Row, s: Status) { r.prevStatus = r.status; r.status = s; persist(r); if (live) void syncMove(r, s); render(); }
async function syncMove(r: Row, s: Status): Promise<void> {
  try {
    const l = labelMap[`Auditech/${r.a.category}`];
    if (s === 'INBOX') { if (r.prevStatus === 'IN QUARANTINE BIN') await conn().restore(r.msg.id); else await conn().toInbox(r.msg.id); }
    else if (s === 'IN QUARANTINE BIN') { const q = labelMap['Auditech/Phishing & Scam']; if (q) await conn().quarantine(r.msg.id, q); }
    else { if (r.prevStatus === 'IN QUARANTINE BIN') await conn().restore(r.msg.id); if (l) await conn().archive(r.msg.id, l); }
  } catch (e) { toast(e instanceof Error ? e.message : 'Gmail sync failed'); }
}
/** Moves messages and offers Undo, like Gmail's snackbar. */
function act(rs: Row[], s: Status, msg: string): void {
  const before = rs.map((r) => [r, r.status] as const);
  for (const r of rs) if (r.status !== s) move(r, s);
  checked.clear(); render();
  toast(msg, () => { for (const [r, st] of before) if (r.status !== st) move(r, st); });
}
function trust(rs: Row[]): void {
  let n = 0;
  for (const r of rs) { const a = r.msg.from.toLowerCase(); if (!whitelist.includes(a)) { whitelist.push(a); quiet(addWhitelist(a)); n++; } }
  const q = rs.filter((r) => r.status === 'IN QUARANTINE BIN');
  if (q.length) act(q, 'INBOX', `Trusted ${n || rs.length} sender${rs.length > 1 ? 's' : ''} and restored ${q.length} message${q.length > 1 ? 's' : ''}`);
  else { checked.clear(); render(); toast(n ? 'Sender trusted. Future mail from them skips quarantine.' : 'Sender was already trusted.'); }
}
async function applyLive(r: Row): Promise<void> {
  const lid = labelMap[`Auditech/${r.a.category}`];
  if (r.a.category === 'Keep in Inbox' || !lid) return;
  if (r.status === 'IN QUARANTINE BIN') await conn().quarantine(r.msg.id, lid);
  else if (r.status === 'ARCHIVED') await conn().archive(r.msg.id, lid);
  else await conn().tag(r.msg.id, lid);
}
async function auditUnread(): Promise<void> {
  try {
    note = 'Auditing unread mail...'; render();
    const msgs = await conn().fetchUnread(batch);
    rows.length = 0; checked.clear();
    for (const m of msgs) rows.push(toRow(m));
    for (const r of rows) {
      const gk = geminiKey();
      if (gk) { r.a = await escalate(r.msg, r.a, gk); r.status = statusFor(r.a.category); }
      if (whitelist.includes(r.msg.from.toLowerCase())) { r.status = 'INBOX'; r.a = { ...r.a, category: 'Keep in Inbox' }; }
      await applyLive(r); persist(r);
    }
    selected = rows[0]?.msg.id ?? null; filter = 'All Audited';
    await setCounter('audited', rows.length);
    note = `Audited ${rows.length} messages. Nothing was permanently deleted.`; toast(note);
  } catch (e) { note = e instanceof Error ? e.message : 'Audit failed'; if (/expired|Not connected/i.test(note)) { lock(note); return; } toast(note); }
  render();
}
const IDLE_MIN = 15; let idleTimer: number | undefined;
/** Ends the Gmail session: revokes the token, drops real mail from memory, returns to the sandbox. */
function lock(msg: string): void {
  const was = live; disconnect(); live = false; labelMap = {};
  if (watch !== null) { clearInterval(watch); watch = null; }
  clearTimeout(idleTimer);
  if (was) { rows.length = 0; checked.clear(); for (const m of MOCK) rows.push(toRow(m)); selected = rows[0]?.msg.id ?? null; filter = 'All Audited'; }
  note = msg; render(); toast(msg);
}
function bump(): void { clearTimeout(idleTimer); if (live) idleTimer = window.setTimeout(() => lock(`Locked after ${IDLE_MIN} min idle. Gmail token revoked.`), IDLE_MIN * 60_000); }
['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, bump));
function applyWhitelist(): void {
  for (const x of rows) if (whitelist.includes(x.msg.from.toLowerCase()) && x.status === 'IN QUARANTINE BIN' && !x.humanVerified) { x.prevStatus = x.status; x.status = 'INBOX'; x.a = { ...x.a, category: 'Keep in Inbox' }; persist(x); }
}
function loadMock(json: string): string {
  try {
    const arr: unknown = JSON.parse(json);
    if (!Array.isArray(arr)) return 'Must be a JSON array';
    const out: MailMsg[] = [];
    for (const o of arr as Partial<MailMsg>[]) {
      if (!o.id || !o.from || !o.bodyHtml) return 'Each email needs id, from, bodyHtml';
      out.push({ fromName: o.from, subject: '(no subject)', auth: { spf: 'pass', dkim: 'pass', dmarc: 'pass' }, listUnsubscribe: false, attachments: [], ...o } as MailMsg);
    }
    rows.length = 0; for (const m of out) rows.push(toRow(m)); selected = rows[0]?.msg.id ?? null;
    return `Loaded ${out.length} emails.`;
  } catch { return 'Invalid JSON'; }
}
function resetDemo(): void {
  checked.clear(); note = loadMock(sessionStorage.getItem('au_mock') ?? JSON.stringify(MOCK)); applyWhitelist(); for (const r of rows) persist(r);
  render(); toast('Demo reset: all sample emails were audited again.');
}
function setFilter(f: string): void { filter = f; query = ''; checked.clear(); selected = visible()[0]?.msg.id ?? null; reading = false; render(); }
const effectiveDark = (): boolean => { const t = localStorage.getItem('au_theme'); return t ? t === 'dark' : !!window.matchMedia?.('(prefers-color-scheme: dark)').matches; };
function applyTheme(): void { const t = localStorage.getItem('au_theme'); if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; }

// ---------- header, sidebar ----------
function header(): HTMLElement {
  const t = h('header', 'top');
  const brand = h('div', 'brand'); brand.append(shield(), h('span', 'name', 'Auditech'));
  const search = h('div', 'search'); const inp = h('input'); inp.type = 'search'; inp.id = 'q'; inp.autocomplete = 'off'; inp.placeholder = 'Search sender, subject or category'; inp.value = query; inp.setAttribute('aria-label', 'Search audited mail');
  inp.oninput = () => { query = inp.value; checked.clear(); if (filter !== 'Trusted Domains') document.querySelector('.list')?.replaceWith(listPane()); };
  search.append(h('span', 'sicon', '⌕'), inp, h('kbd', '', '/'));
  const mode = btn(live ? '● Live Gmail' : 'Sandbox demo', live ? 'mode live' : 'mode', () => { drawer = true; render(); }, live ? 'Connected to Gmail' : 'Sample emails only. Click to connect Gmail.');
  t.append(iconBtn('☰', 'Toggle sidebar', () => { sidebarOpen = !sidebarOpen; render(); }), brand, search, mode,
    iconBtn(effectiveDark() ? '☀' : '☾', 'Switch light/dark theme', () => { localStorage.setItem('au_theme', effectiveDark() ? 'light' : 'dark'); applyTheme(); render(); }),
    iconBtn('?', 'Help and shortcuts', () => { dialog = 'help'; render(); }), iconBtn('⚙', 'Settings', () => { drawer = true; render(); }));
  return t;
}
function sidebar(): HTMLElement {
  const s = h('aside', 'side');
  const primary = btn('', 'compose', live ? () => void auditUnread() : resetDemo, live ? 'Fetch and audit your unread Gmail' : 'Audit the sample emails again');
  primary.append(h('span', 'pi', '↻'), h('span', 'lbl', live ? `Audit unread (${batch})` : 'Re-run demo audit')); s.append(primary);
  const nav = h('nav', 'folders'); nav.setAttribute('aria-label', 'Folders');
  for (const [key, label, dot] of FOLDERS) {
    const n = key === 'Trusted Domains' ? whitelist.length : rows.filter((r) => inFilter(r, key)).length;
    const b = btn('', `folder${key === filter ? ' on' : ''}${key === 'Quarantine Bin' && n ? ' alert' : ''}`, () => setFilter(key), label);
    if (key === filter) b.setAttribute('aria-current', 'page');
    const d = h('span', 'dot'); d.style.background = dot;
    b.append(d, h('span', 'lbl', label), h('span', 'cnt', n ? String(n) : '')); nav.append(b);
  }
  s.append(nav);
  if (live) { const c = h('div', 'livectl lbl'); c.append(btn(`Batch: ${batch}`, 'chipbtn', () => { batch = batch === 25 ? 50 : 25; render(); }, 'Messages per audit'), btn(`Auto-watch ${watch === null ? 'off' : 'on'}`, `chipbtn${watch === null ? '' : ' on'}`, () => { if (watch === null) watch = window.setInterval(() => void auditUnread(), 60000); else { clearInterval(watch); watch = null; } render(); }, 'Re-audit every minute')); s.append(c); }
  else { const c = h('div', 'callout'); c.append(h('b', '', 'Sandbox mode'), h('p', '', 'These are sample emails. Nothing touches a real inbox.'), btn('Connect your Gmail', 'primary sm', () => { drawer = true; render(); })); s.append(c); }
  const chip = btn('', 'privchip', () => { dialog = 'security'; render(); }, 'How Auditech protects you'); chip.append(shield(), h('span', 'lbl', 'Local-only. Nothing is permanently deleted.')); s.append(chip);
  return s;
}

// ---------- list ----------
function rowEl(r: Row): HTMLElement {
  const id = r.msg.id; const sel = id === selected;
  const row = h('div', `row${sel ? ' sel' : ''}${r.status === 'IN QUARANTINE BIN' && !r.humanVerified ? ' unread' : ''}`);
  row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(sel)); row.tabIndex = 0;
  const cb = h('input'); cb.type = 'checkbox'; cb.checked = checked.has(id); cb.setAttribute('aria-label', `Select ${r.msg.subject}`);
  cb.onclick = (e) => e.stopPropagation(); cb.onchange = () => { if (cb.checked) checked.add(id); else checked.delete(id); render(); };
  const risk = h('span', `risk ${riskClass(r.a.riskScore)}`, String(r.a.riskScore)); risk.title = `Risk score ${r.a.riskScore} of 100`;
  const mid = h('span', 'mid'); mid.append(h('b', '', r.msg.subject), h('span', 'snip', `  ${r.a.text.slice(0, 90)}`));
  row.append(cb, risk, h('span', 'from', r.msg.fromName), mid, h('span', 'chip', r.a.category === 'Keep in Inbox' ? 'Personal' : r.a.category), h('span', `state ${r.status === 'IN QUARANTINE BIN' ? 'q' : ''}`, STATUS_LABEL[r.status]));
  const open = () => { selected = id; reading = true; render(); };
  row.onclick = open; row.onkeydown = (e) => { if (e.key === 'Enter') open(); };
  return row;
}
function listPane(): HTMLElement {
  const pane = h('section', 'list'); const vis = visible(); const sel = vis.filter((r) => checked.has(r.msg.id));
  const tb = h('div', 'toolbar');
  const all = h('input'); all.type = 'checkbox'; all.setAttribute('aria-label', 'Select all'); all.checked = vis.length > 0 && sel.length === vis.length;
  all.onchange = () => { for (const r of vis) { if (all.checked) checked.add(r.msg.id); else checked.delete(r.msg.id); } render(); };
  tb.append(all);
  if (sel.length) tb.append(h('span', 'count', `${sel.length} selected`), btn('Restore to inbox', 'tbtn', () => act(sel, 'INBOX', `Restored ${sel.length} message${sel.length > 1 ? 's' : ''}`)), btn('Quarantine', 'tbtn', () => act(sel, 'IN QUARANTINE BIN', `Moved ${sel.length} to quarantine`)), btn('Trust senders', 'tbtn', () => trust(sel)));
  else tb.append(h('span', 'count', `${vis.length} message${vis.length === 1 ? '' : 's'}`));
  const q = rows.filter((r) => r.status === 'IN QUARANTINE BIN').length;
  const st = h('span', 'status', note || `${rows.length} audited · ${q} quarantined · ${rows.filter((r) => r.a.engine === 'PASS 1: HEURISTIC').length} judged on-device`); st.setAttribute('role', 'status');
  tb.append(h('span', 'grow'), st); pane.append(tb);
  const box = h('div', 'rows'); box.setAttribute('role', 'listbox'); box.setAttribute('aria-label', 'Audited messages');
  if (!vis.length) {
    const e = h('div', 'empty'); e.append(h('h3', '', query ? 'No messages match your search' : filter === 'Quarantine Bin' ? 'Quarantine is empty' : 'Nothing in this folder'), h('p', '', query ? 'Try a different sender, subject or category.' : 'Audited mail appears in the folder it belongs to. Choose All audited to see everything.'));
    box.append(e);
  } else for (const r of vis) box.append(rowEl(r));
  pane.append(box); return pane;
}
function trustedPane(): HTMLElement {
  const p = h('section', 'list wide trusted');
  p.append(h('h2', 'ptitle', 'Trusted senders'), h('p', 'muted', 'Mail from these addresses is never auto-quarantined. Add someone you recognize, or choose Trust sender on any message.'));
  const form = h('div', 'addrow'); const inp = h('input'); inp.type = 'email'; inp.placeholder = 'name@example.com'; inp.setAttribute('aria-label', 'Sender address');
  const add = btn('Add sender', 'primary sm', () => {
    const v = inp.value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) { toast('Enter a full email address'); return; }
    if (!whitelist.includes(v)) { whitelist.push(v); quiet(addWhitelist(v)); applyWhitelist(); }
    render(); toast(`${v} is trusted`);
  });
  inp.onkeydown = (e) => { if (e.key === 'Enter') add.click(); }; form.append(inp, add); p.append(form);
  if (!whitelist.length) p.append(h('div', 'empty', 'No trusted senders yet.'));
  for (const w of whitelist) {
    const r = h('div', 'trow'); const av = h('span', 'avatar', initial(w)); av.style.background = `hsl(${hue(w)} 45% 40%)`;
    r.append(av, h('span', 'addr', w), h('span', 'grow'), btn('Remove', 'ghost', () => { whitelist = whitelist.filter((x) => x !== w); quiet(removeWhitelist(w)); render(); toast(`${w} removed`); })); p.append(r);
  }
  return p;
}

// ---------- reading pane ----------
const sec = (title: string, open: boolean, ...kids: Node[]): HTMLElement => { const d = h('details', 'sec'); d.open = open; d.append(h('summary', '', title), ...kids); return d; };
function readingPane(): HTMLElement {
  const pane = h('section', 'pane'); const r = rows.find((x) => x.msg.id === selected);
  if (!r) { const e = h('div', 'empty'); e.append(h('h3', '', 'Select a message'), h('p', '', 'Click an email to see why it was flagged. Use J and K to move through the list.')); pane.append(e); return pane; }
  const { msg, a } = r; const quarantined = r.status === 'IN QUARANTINE BIN';
  const tb = h('div', 'toolbar'); tb.append(iconBtn('←', 'Back to list', () => { reading = false; render(); }));
  tb.lastElementChild?.classList.add('backbtn');
  tb.append(quarantined ? btn('Restore to inbox', 'tbtn', () => act([r], 'INBOX', 'Restored to inbox'), 'Move back to your inbox (R)') : btn('Quarantine', 'tbtn', () => act([r], 'IN QUARANTINE BIN', 'Moved to quarantine'), 'Move to Gmail Trash with a label (Q)'));
  tb.append(btn('Trust sender', 'tbtn', () => trust([r]), 'Never quarantine this sender (T)'));
  if (quarantined) tb.append(btn(r.humanVerified ? 'Threat confirmed ✓' : 'Confirm threat', 'tbtn', () => { r.humanVerified = true; persist(r); render(); toast('Marked as a confirmed threat.'); }, 'Keep it in Trash as human-verified'));
  if (r.status !== r.prevStatus) tb.append(btn('Undo last move', 'tbtn', () => move(r, r.prevStatus), 'Z'));
  if (geminiKey()) tb.append(btn('Verify with Gemini', 'tbtn', async () => {
    try { r.a = await escalate(msg, a, geminiKey() ?? '', true); r.prevStatus = r.status; r.status = statusFor(r.a.category); persist(r); if (live) await applyLive(r); toast('Gemini second opinion added.'); } catch (e) { toast(e instanceof Error ? e.message : 'Gemini failed'); }
    render();
  }, 'Send redacted text for an AI second opinion'));
  pane.append(tb);
  const body = h('div', 'reader');
  const bn = h('div', `banner ${a.riskScore >= 40 || quarantined ? 'bad' : a.riskScore >= 25 ? 'warn' : 'ok'}`);
  bn.append(h('b', '', a.riskScore >= 40 || quarantined ? 'This message looks dangerous.' : a.riskScore >= 25 ? 'Some warning signs.' : 'No warning signs found.'), h('span', '', a.riskScore >= 40 || quarantined ? ' It is in Quarantine (Gmail Trash plus a label). Review it here safely, and restore it if it is legitimate.' : a.riskScore >= 25 ? ' Check the evidence below before trusting links or attachments.' : ' The on-device checks found nothing suspicious.'));
  body.append(bn, h('h2', 'subject', msg.subject));
  const who = h('div', 'who'); const av = h('span', 'avatar big', initial(msg.fromName)); av.style.background = `hsl(${hue(msg.from)} 45% 40%)`;
  const meta = h('div', 'meta'); const nm = h('div', ''); nm.append(h('b', '', msg.fromName), h('span', 'addr', `  <${msg.from}>`));
  meta.append(nm, h('div', 'muted', msg.replyTo && msg.replyTo.toLowerCase() !== msg.from.toLowerCase() ? `Replies go to ${msg.replyTo}` : 'to me'));
  who.append(av, meta, h('span', 'grow'), h('span', 'chip', a.category)); body.append(who);
  const chips = h('div', 'chips'); (['spf', 'dkim', 'dmarc'] as const).forEach((k) => { const v = msg.auth[k]; chips.append(h('span', `chip ${v === 'pass' ? 'okc' : v === 'fail' ? 'badc' : ''}`, `${k.toUpperCase()} ${v}`)); });
  if (a.summary) body.append(sec('AI second opinion', true, h('p', '', a.summary)));
  const m = h('div', 'meter'); const fill = h('div', `fill ${riskClass(a.riskScore)}`); fill.style.width = `${a.riskScore}%`;
  const t25 = h('i', 'tick'); t25.style.left = '25%'; const t40 = h('i', 'tick'); t40.style.left = '40%'; m.append(fill, t25, t40);
  const why = h('div', 'whylist'); for (const b of a.breakdown ?? []) { const w = h('div', 'why'); const tr = h('span', 'track'); const bar = h('span', 'barfill'); bar.style.width = `${Math.min(100, (b.pts / 35) * 100)}%`; tr.append(bar); w.append(h('span', 'pts', `+${b.pts}`), tr, h('span', 'wtxt', b.why)); why.append(w); }
  if (!a.breakdown?.length) why.append(h('p', 'muted', 'No warning signs were found, so this message scores 0.'));
  const total = Math.min(100, (a.breakdown ?? []).reduce((n, b) => n + b.pts, 0));
  body.append(sec(`Why it scored ${a.riskScore}`, true, m, h('div', 'scale', '0 · 25 ask AI · 40 quarantine · 100'), why, h('p', 'muted', total >= 40 ? 'At 40 or more the AI cannot override the verdict.' : total >= 25 ? 'This range is sent for an AI second opinion when enabled.' : 'Under 25, the message is handled on your device.')));
  body.append(sec('Sender checks', true, chips, h('p', 'muted', 'A pass does not mean trusted: attackers can authenticate their own lookalike domains.')));
  const links = a.links; const lt = h('table', 'ref'); const hr = h('tr'); for (const c of ['Link shows', 'Actually goes to']) hr.append(h('th', '', c)); lt.append(hr);
  for (const l of links) { const tr = h('tr', l.mismatch ? 'mismatch' : ''); tr.append(h('td', '', l.text || '(no text)'), h('td', 'mono', `${l.mismatch ? '⚠ ' : ''}${l.href}`)); lt.append(tr); }
  body.append(sec(`Links (${links.length}), shown as plain text`, links.some((l) => l.mismatch), links.length ? lt : h('p', 'muted', 'This message has no links.')));
  body.append(sec('Message, plain-text view', true, h('pre', 'msgtext', a.text || '(empty message)'), h('p', 'muted', 'Images, scripts and styles are never loaded.')));
  if (msg.attachments.length) body.append(sec('Attachments (not opened)', true, h('p', 'mono', msg.attachments.join(', '))));
  const ai = a.indicators.filter((x) => x.startsWith('AI:')); if (ai.length) body.append(sec('AI findings', true, ...ai.map((x) => h('p', '', x.slice(3)))));
  pane.append(body); return pane;
}

// ---------- settings drawer ----------
const toggle = (label: string, store: Storage, key: string): HTMLElement => {
  const row = h('label', 'chk'); const cb = h('input'); cb.type = 'checkbox'; cb.checked = store.getItem(key) === '1';
  cb.onchange = () => { store.setItem(key, cb.checked ? '1' : '0'); render(); }; row.append(cb, h('span', '', label)); return row;
};
const field = (label: string, key: string, secret: boolean): HTMLElement => {
  const w = h('div', 'field'); const i = h('input'); i.type = secret ? 'password' : 'text'; i.autocomplete = 'off'; i.spellcheck = false; i.value = sessionStorage.getItem(key) ?? ''; i.oninput = () => sessionStorage.setItem(key, i.value);
  const l = h('label', '', label); l.append(i); w.append(l); return w;
};
function mockEditor(): HTMLElement {
  const w = h('div', 'mockbox'); const t = h('textarea'); t.setAttribute('aria-label', 'Sandbox emails as JSON'); t.value = sessionStorage.getItem('au_mock') ?? JSON.stringify(rows.map((x) => x.msg), null, 1);
  w.append(h('p', 'muted', 'Edit the sample emails as JSON. Each needs id, from and bodyHtml.'), t, btn('Apply emails', 'primary sm', () => { sessionStorage.setItem('au_mock', t.value); note = loadMock(t.value); render(); }), btn('Reset to defaults', 'ghost', () => { sessionStorage.removeItem('au_mock'); note = loadMock(JSON.stringify(MOCK)); render(); })); return w;
}
function drawerEl(): HTMLElement {
  const d = h('aside', 'drawer'); d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Settings');
  const head = h('div', 'navrow'); head.append(h('h2', '', 'Settings'), h('span', 'grow'), iconBtn('✕', 'Close settings', () => { drawer = false; render(); })); d.append(head);
  const guide = h('ol', 'steps');
  for (const s of ['Create a project at console.cloud.google.com and enable the Gmail API.', 'Set up the OAuth consent screen (External, Testing) and add your own address as a test user.', 'Create an OAuth client ID (Web application). Add http://localhost:5173 and your site address under authorized JavaScript origins.', 'Paste the Client ID below and press Connect.']) guide.append(h('li', '', s));
  d.append(sec(live ? 'Connect Gmail ✓ connected' : 'Connect Gmail', !live, guide, field('Google OAuth Client ID', 'au_cid', false),
    btn(live ? 'Reconnect' : 'Connect Gmail & create labels', 'primary', async () => {
      try { await connect(sessionStorage.getItem('au_cid') ?? ''); const m = await ensureLabels(); live = true; labelMap = m; bump(); drawer = false; note = ''; toast(`Connected. ${Object.keys(m).length} Auditech labels are ready. Press Audit unread.`); } catch (e) { toast(e instanceof Error ? e.message : 'Connect failed'); }
      render();
    }), h('p', 'muted', 'Permission requested: read and label mail. It cannot permanently delete anything.')));
  d.append(sec('AI second opinion (optional)', false, h('p', 'muted', 'Ambiguous emails can be checked by Google Gemini. Only redacted text is sent: links lose query strings, and emails, phones and card numbers are masked.'), field('Gemini API key', 'au_gem', true), toggle('I agree to send redacted text of ambiguous emails to Google Gemini', sessionStorage, 'au_gem_ok')));
  d.append(sec('Privacy', false, toggle('Keep 200-character redacted snippets in local history (off = metadata only)', localStorage, 'au_pref_snippets'), h('p', 'muted', `The Gmail token stays in memory and is revoked after ${IDLE_MIN} idle minutes.`)));
  const ex = h('div', 'rowbtns'); for (const k of ['csv', 'json'] as const) ex.append(btn(`Export ${k.toUpperCase()}`, 'ghost', async () => { try { toast(`Exported ${await exportHistory(k)} records.`); } catch { toast('Export failed'); } }));
  d.append(sec('Export audit history', false, ex), sec('Sandbox data', false, mockEditor()));
  d.append(sec('Danger zone', false, btn('Disconnect & revoke Gmail access', 'ghost danger', () => lock('Disconnected. Google access token revoked.')), btn('Wipe all local data', 'ghost danger', async () => {
    if (!window.confirm('Delete all Auditech audit history, whitelist and settings from this browser?')) return;
    await wipeStore(); sessionStorage.clear(); localStorage.removeItem('au_pref_snippets'); whitelist = []; toast('All local data wiped.'); render();
  })));
  return d;
}

// ---------- shell ----------
function render(): void {
  const app = document.getElementById('app'); if (!app) return;
  app.replaceChildren(); app.className = `shell${sidebarOpen ? '' : ' collapsed'}${reading ? ' reading' : ''}`;
  const main = h('main', 'mail');
  if (filter === 'Trusted Domains') main.append(trustedPane()); else main.append(listPane(), readingPane());
  app.append(header(), sidebar(), main);
  if (drawer) { const sc = h('div', 'scrim'); sc.onclick = () => { drawer = false; render(); }; app.append(sc, drawerEl()); }
  if (dialog === 'welcome') app.append(welcome((openSettings) => { localStorage.setItem('au_onboarded', '1'); dialog = null; drawer = openSettings; render(); }));
  if (dialog === 'help') app.append(helpCenter(() => { dialog = null; render(); }));
  if (dialog === 'security') app.append(securityModal(() => { dialog = null; render(); }));
  if (dialog || drawer) app.querySelector<HTMLElement>('.modal button, .drawer button')?.focus();
  document.querySelector('.row.sel')?.scrollIntoView?.({ block: 'nearest' });
}
window.addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement | null;
  if (e.key === 'Escape') { if (dialog) dialog = null; else if (drawer) drawer = false; else if (reading) reading = false; else return; render(); return; }
  if (!t || /INPUT|TEXTAREA|SELECT/.test(t.tagName) || e.ctrlKey || e.metaKey || e.altKey || dialog || drawer) return;
  const vis = visible(); const i = vis.findIndex((r) => r.msg.id === selected); const cur = vis[i];
  const go = (n: number) => { const r = vis[Math.max(0, Math.min(vis.length - 1, n))]; if (r) { selected = r.msg.id; render(); } };
  switch (e.key) {
    case 'j': go(i + 1); break; case 'k': go(i - 1); break;
    case 'Enter': case 'o': if (cur) { reading = true; render(); } break;
    case 'x': if (cur) { if (checked.has(cur.msg.id)) checked.delete(cur.msg.id); else checked.add(cur.msg.id); render(); } break;
    case 'r': if (cur) act([cur], 'INBOX', 'Restored to inbox'); break;
    case 'q': if (cur) act([cur], 'IN QUARANTINE BIN', 'Moved to quarantine'); break;
    case 't': if (cur) trust([cur]); break;
    case 'z': if (cur && cur.status !== cur.prevStatus) move(cur, cur.prevStatus); break;
    case '/': e.preventDefault(); document.getElementById('q')?.focus(); break;
    case '?': dialog = 'help'; render(); break;
    default: return;
  }
});
async function init(): Promise<void> {
  applyTheme();
  const saved = sessionStorage.getItem('au_mock'); if (saved) loadMock(saved);
  try {
    whitelist = await getWhitelist();
    for (const v of await getVerdicts()) { const r = rows.find((x) => x.msg.id === v.id); if (r) { r.status = v.status; r.humanVerified = v.humanVerified; } }
    applyWhitelist(); for (const r of rows) persist(r);
    await setCounter('audited', rows.length);
  } catch { note = 'IndexedDB unavailable; running without persistence.'; }
  if (!localStorage.getItem('au_onboarded')) dialog = 'welcome';
  render();
}
void init();
