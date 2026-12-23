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
import { stripUnsafe } from './engine/sanitize';
import { gmailConnector, sandboxConnector, type MailConnector } from './connectors/mailConnector';
import { exportHistory } from './storage/exporter';

const toRow = (msg: MailMsg): Row => {
  const a = analyze(msg);
  const status: Status = a.category === 'Phishing & Scam' ? 'IN QUARANTINE BIN' : ['Keep in Inbox', 'Distribution & Access'].includes(a.category) ? 'INBOX' : 'ARCHIVED';
  return { msg, a, status, humanVerified: false, prevStatus: 'INBOX' };
};
const rows: Row[] = MOCK.map(toRow);
let filter = 'Quarantine Bin';
const geminiKey = (): string | null => (sessionStorage.getItem('au_gem_ok') === '1' ? sessionStorage.getItem('au_gem') || null : null);
const conn = (): MailConnector => (live ? gmailConnector : sandboxConnector);
let batch = 25; let modal = false; let watch: number | null = null; let labelMap: Record<string, string> = {}; let live = false; let drawer = false; let note = ''; let whitelist: string[] = [];
let selected: string | null = rows[0]?.msg.id ?? null;

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = stripUnsafe(text); return e; // textContent only: never innerHTML
}
const FILTERS = ['Quarantine Bin', 'All Audited', 'Transaction Receipts', 'Account Logins', 'Marketing Emails', 'Distribution & Access', 'Trusted Domains'];
const visible = () => rows.filter((r) => filter === 'All Audited' || (filter === 'Quarantine Bin' ? r.status === 'IN QUARANTINE BIN' : r.a.category === filter));
const snap = (s: Status): string[] => (s === 'INBOX' ? ['INBOX'] : s === 'ARCHIVED' ? [] : ['TRASH']);
function persist(r: Row): void {
  void putVerdict({ id: r.msg.id, category: r.a.category, riskScore: r.a.riskScore, indicators: r.a.indicators, engine: r.a.engine, status: r.status, humanVerified: r.humanVerified, labelsBefore: snap(r.prevStatus), labelsAfter: snap(r.status), snippet: localStorage.getItem('au_pref_snippets') === '1' ? redactText(r.a.text).slice(0, 200) : '', ts: Date.now() });
}
function move(r: Row, s: Status) { r.prevStatus = r.status; r.status = s; persist(r); if (live) void syncMove(r, s); render(); }
async function syncMove(r: Row, s: Status): Promise<void> {
  try {
    const l = labelMap[`Auditech/${r.a.category}`];
    if (s === 'INBOX') { if (r.prevStatus === 'IN QUARANTINE BIN') await conn().restore(r.msg.id); else await conn().toInbox(r.msg.id); }
    else if (s === 'IN QUARANTINE BIN') { const q = labelMap['Auditech/Phishing & Scam']; if (q) await conn().quarantine(r.msg.id, q); }
    else { if (r.prevStatus === 'IN QUARANTINE BIN') await conn().restore(r.msg.id); if (l) await conn().archive(r.msg.id, l); }
  } catch (e) { note = e instanceof Error ? e.message : 'Gmail sync failed'; render(); }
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
    rows.length = 0;
    for (const m of msgs) rows.push(toRow(m));
    for (const r of rows) {
      const gk = geminiKey();
      if (gk) { r.a = await escalate(r.msg, r.a, gk); r.status = statusFor(r.a.category); }
      if (whitelist.includes(r.msg.from)) { r.status = 'INBOX'; r.a = { ...r.a, category: 'Keep in Inbox' }; }
      await applyLive(r); persist(r);
    }
    selected = rows[0]?.msg.id ?? null; filter = 'All Audited';
    await setCounter('audited', rows.length);
    note = `Audited ${rows.length} messages. Nothing was permanently deleted.`;
  } catch (e) { note = e instanceof Error ? e.message : 'Audit failed'; if (/expired|Not connected/i.test(note)) { lock(note); return; } }
  render();
}
const IDLE_MIN = 15; let idleTimer: number | undefined;
/** Ends the Gmail session: revokes the token, drops real mail from memory, returns to the sandbox. */
function lock(msg: string): void {
  const was = live; disconnect(); live = false; labelMap = {};
  if (watch !== null) { clearInterval(watch); watch = null; }
  clearTimeout(idleTimer);
  if (was) { rows.length = 0; for (const m of MOCK) rows.push(toRow(m)); selected = rows[0]?.msg.id ?? null; filter = 'Quarantine Bin'; }
  note = msg; render();
}
function bump(): void { clearTimeout(idleTimer); if (live) idleTimer = window.setTimeout(() => lock(`Locked after ${IDLE_MIN} min idle. Gmail token revoked.`), IDLE_MIN * 60_000); }
['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, bump));
function privacyBox(): HTMLElement {
  const w = h('div', 'mockbox'); w.append(h('h4', '', 'Privacy & security'));
  const toggle = (label: string, store: Storage, key: string) => {
    const row = h('label', 'chk'); const cb = h('input'); cb.type = 'checkbox'; cb.checked = store.getItem(key) === '1';
    cb.onchange = () => { store.setItem(key, cb.checked ? '1' : '0'); render(); };
    row.append(cb, h('span', '', label)); w.append(row);
  };
  toggle('Allow sending REDACTED text of ambiguous emails to Google Gemini (Pass 2)', sessionStorage, 'au_gem_ok');
  toggle('Store 200-char redacted snippets locally (off = metadata only)', localStorage, 'au_pref_snippets');
  const dc = h('button', 'conn', 'Disconnect & revoke Gmail access'); dc.onclick = () => lock('Disconnected. Google access token revoked.');
  const wp = h('button', 'conn', 'Wipe all local data');
  wp.onclick = async () => {
    if (!window.confirm('Delete all Auditech audit history, whitelist and settings from this browser?')) return;
    await wipeStore(); sessionStorage.clear(); localStorage.removeItem('au_pref_snippets'); whitelist = []; note = 'All local data wiped.'; render();
  };
  w.append(dc, wp, h('p', 'mono', `Idle lock: ${IDLE_MIN} min. Gmail token is memory-only.`)); return w;
}
function applyWhitelist(): void {
  for (const x of rows) if (whitelist.includes(x.msg.from.toLowerCase()) && x.status === 'IN QUARANTINE BIN' && !x.humanVerified) { x.prevStatus = x.status; x.status = 'INBOX'; x.a = { ...x.a, category: 'Keep in Inbox' }; persist(x); }
}
function exportBox(): HTMLElement {
  const w = h('div', 'mockbox'); w.append(h('h4', '', 'Audit history export'));
  for (const k of ['csv', 'json'] as const) { const b = h('button', 'conn', `Export ${k.toUpperCase()}`); b.onclick = async () => { try { note = `Exported ${await exportHistory(k)} records.`; } catch { note = 'Export failed'; } render(); }; w.append(b); }
  return w;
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
function mockEditor(): HTMLElement {
  const w = h('div', 'mockbox'); w.append(h('h4', '', 'Sandbox emails (editable JSON)'));
  const t = h('textarea'); t.value = sessionStorage.getItem('au_mock') ?? JSON.stringify(rows.map((x) => x.msg), null, 1);
  const ap = h('button', 'conn', 'Apply emails'); ap.onclick = () => { sessionStorage.setItem('au_mock', t.value); note = loadMock(t.value); render(); };
  const rs = h('button', '', 'Reset to defaults'); rs.onclick = () => { sessionStorage.removeItem('au_mock'); note = loadMock(JSON.stringify(MOCK)); render(); };
  w.append(t, ap, rs); return w;
}
async function init(): Promise<void> {
  const saved = sessionStorage.getItem('au_mock'); if (saved) loadMock(saved);
  try {
    whitelist = await getWhitelist();
    for (const v of await getVerdicts()) { const r = rows.find((x) => x.msg.id === v.id); if (r) { r.status = v.status; r.humanVerified = v.humanVerified; } }
    applyWhitelist();
    for (const r of rows) persist(r);
    await setCounter('audited', rows.length);
  } catch { note = 'IndexedDB unavailable; running without persistence.'; }
  render();
}
function drawerEl(): HTMLElement {
  const d = h('div', 'drawer'); d.append(h('h3', '', 'Settings'));
  const field = (label: string, key: string) => { const i = h('input'); i.type = 'password'; i.autocomplete = 'off'; i.spellcheck = false; i.value = sessionStorage.getItem(key) ?? ''; i.oninput = () => sessionStorage.setItem(key, i.value); d.append(h('label', '', label), i); };
  field('Google OAuth Client ID', 'au_cid'); field('Gemini API Key', 'au_gem');
  const c = h('button', 'conn', 'Connect Gmail & create labels');
  c.onclick = async () => { try { await connect(sessionStorage.getItem('au_cid') ?? ''); const m = await ensureLabels(); live = true; labelMap = m; bump(); note = `Connected. ${Object.keys(m).length} labels ready.`; } catch (e) { note = e instanceof Error ? e.message : 'Connect failed'; } render(); };
  d.append(c, h('p', 'mono', note), privacyBox(), mockEditor(), exportBox(), h('p', 'mono', 'Keys live in this tab (sessionStorage) and are cleared when it closes.'));
  return d;
}

function render(): void {
  const app = document.getElementById('app'); if (!app) return;
  app.replaceChildren();
  const bar = h('header', 'bar'); bar.append(h('b', 'brand', 'AUDITECH'), h('span', `badge${live ? ' liveb' : ''}`, live ? 'LIVE GMAIL' : 'SANDBOX'));
  const sb = h('button', '', 'Settings'); sb.onclick = () => { drawer = !drawer; render(); }; bar.append(sb);
  if (live) { const ab = h('button', '', `Audit Unread (${batch})`); ab.onclick = () => void auditUnread(); const bb = h('button', '', `Batch: ${batch}`); bb.onclick = () => { batch = batch === 25 ? 50 : 25; render(); }; bar.append(ab, bb); }
  const sec = h('button', '', 'Security & Architecture'); sec.onclick = () => { modal = true; render(); }; bar.append(sec);
  if (live) { const wb = h('button', '', `Auto-Watch: ${watch === null ? 'OFF' : 'ON'}`); wb.onclick = () => { if (watch === null) watch = window.setInterval(() => void auditUnread(), 60000); else { clearInterval(watch); watch = null; } render(); }; bar.append(wb); }
  app.append(bar);
  const q = rows.filter((r) => r.status === 'IN QUARANTINE BIN').length;
  const tel = h('div', 'tele');
  tel.append(h('span', '', `Total audited: ${rows.length}`), h('span', '', `In quarantine: ${q}`), h('span', '', `Archived: ${rows.filter((r) => r.status === 'ARCHIVED').length}`), h('span', '', `Pass 1 local: ${Math.round((100 * rows.filter((x) => x.a.engine === 'PASS 1: HEURISTIC').length) / Math.max(1, rows.length))}%`), h('span', 'mono', note));
  app.append(tel);
  const main = h('main', 'grid');
  const rail = h('nav', 'rail');
  for (const f of FILTERS) { const b = h('button', f === filter ? 'on' : '', f === 'Quarantine Bin' ? `${f} (${q})` : f); b.onclick = () => { filter = f; render(); }; rail.append(b); }
  const feed = h('section', 'feed');
  if (filter === 'Trusted Domains') {
    const inp = h('input'); inp.placeholder = 'sender@example.com';
    const add = h('button', 'conn', 'Add trusted sender');
    add.onclick = () => { const v = inp.value.trim().toLowerCase(); if (v && !whitelist.includes(v)) { whitelist.push(v); void addWhitelist(v); applyWhitelist(); } render(); };
    feed.append(inp, add);
    for (const w of whitelist) { const row = h('div', 'row mono', w); const rm = h('button', '', 'Remove'); rm.onclick = () => { whitelist = whitelist.filter((x) => x !== w); void removeWhitelist(w); render(); }; row.append(rm); feed.append(row); }
  }
  for (const r of visible()) {
    const row = h('div', `row${r.msg.id === selected ? ' sel' : ''}`);
    const pill = h('span', `pill ${r.a.riskScore >= 40 ? 'hi' : 'lo'}`, String(r.a.riskScore));
    row.append(pill, h('div', 'who', `${r.msg.fromName} <${r.msg.from}>`), h('div', 'subj', r.msg.subject), h('small', '', `${r.a.engine} · ${r.a.category} · ${r.status}`));
    row.onclick = () => { selected = r.msg.id; render(); };
    feed.append(row);
  }
  main.append(rail, feed, inspector()); app.append(main); if (drawer) app.append(drawerEl());
  if (modal) app.append(securityModal(() => { modal = false; render(); }));
}

function inspector(): HTMLElement {
  const p = h('aside', 'insp'); const r = rows.find((x) => x.msg.id === selected);
  if (!r) { p.append(h('p', '', 'Select a message.')); return p; }
  const { msg, a } = r;
  p.append(h('h3', '', msg.subject), h('pre', 'mono', a.text));
  p.append(h('h4', '', 'Authentication'), h('div', 'mono', `SPF ${msg.auth.spf} · DKIM ${msg.auth.dkim} · DMARC ${msg.auth.dmarc}`), h('div', 'mono', `From ${msg.from} · Reply-To ${msg.replyTo ?? '(none)'}`));
  p.append(h('h4', '', 'Links (inert text)'));
  for (const l of a.links) p.append(h('div', `mono${l.mismatch ? ' bad' : ''}`, `${l.text} → ${l.href}`));
  if (a.summary) p.append(h('h4', '', 'Gemini summary'), h('p', '', a.summary));
  p.append(h('h4', '', 'Why this score'));
  for (const b of a.breakdown ?? []) p.append(h('div', 'mono bad', `+${b.pts}  ${b.why}`));
  const total = Math.min(100, (a.breakdown ?? []).reduce((n, b) => n + b.pts, 0));
  p.append(h('div', 'mono', `Pass 1 total ${total}/100 · ${total >= 40 ? '40+ = quarantined, AI cannot override' : total >= 25 ? '25-39 = sent to Gemini for review' : 'under 25 = handled locally'}`));
  if (a.indicators.some((x) => x.startsWith('AI:'))) p.append(h('h4', '', 'AI findings'));
  for (const i of a.indicators.filter((x) => x.startsWith('AI:'))) p.append(h('div', 'bad', `• ${i}`));
  const acts = h('div', 'acts');
  const btn = (t: string, fn: () => void) => { const b = h('button', '', t); b.onclick = fn; acts.append(b); };
  if (r.status === 'IN QUARANTINE BIN') {
    btn('Restore to Inbox', () => move(r, 'INBOX'));
    btn('Trust Sender & Restore', () => { const d = r.msg.from; if (!whitelist.includes(d)) whitelist.push(d); void addWhitelist(d); move(r, 'INBOX'); });
    btn(r.humanVerified ? 'Threat confirmed ✓' : 'Confirm Threat (keep in Trash)', () => { r.humanVerified = true; persist(r); render(); });
  } else btn('Move to Quarantine Bin', () => move(r, 'IN QUARANTINE BIN'));
  if (r.status !== r.prevStatus) btn('Undo last action', () => move(r, r.prevStatus));
  if (geminiKey()) btn('Verify with Gemini (Pass 2)', async () => {
    try { r.a = await escalate(msg, a, geminiKey() ?? '', true); r.prevStatus = r.status; r.status = statusFor(r.a.category); persist(r); if (live) await applyLive(r); } catch (e) { note = e instanceof Error ? e.message : 'Gemini failed'; }
    render();
  });
  p.append(acts); return p;
}
void init();
