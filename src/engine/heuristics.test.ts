import { describe, expect, it } from 'vitest';
import { analyze } from './heuristics';
import { MOCK } from '../data/mockEmails';
import { domainFindings, normalize, registrable } from './domainRep';
const run = (id: string) => { const m = MOCK.find((x) => x.id === id); if (!m) throw new Error(`no mock ${id}`); return analyze(m); };
const ids = (p: string) => MOCK.filter((m) => m.id.startsWith(p)).map((m) => m.id);
describe('Pass 1 heuristics', () => {
  it('flags every phishing scenario as high risk (>= 25)', () => { for (const id of ids('p')) expect(run(id).riskScore, id).toBeGreaterThanOrEqual(25); });
  it('quarantines the obvious phishing outright (>= 40)', () => { for (const id of ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8']) expect(run(id).category, id).toBe('Phishing & Scam'); });
  it('sorts legitimate mail with zero risk', () => { for (const id of [...ids('l'), ...ids('r'), ...ids('n'), ...ids('d'), ...ids('k')]) expect(run(id).riskScore, id).toBe(0); });
  it('assigns the right clutter category', () => {
    expect(run('l1').category).toBe('Account Logins'); expect(run('r2').category).toBe('Transaction Receipts');
    expect(run('n1').category).toBe('Marketing Emails'); expect(run('d2').category).toBe('Distribution & Access'); expect(run('k1').category).toBe('Keep in Inbox');
  });
  it('sends ambiguous mail to Pass 2 without auto-quarantining it', () => { for (const id of ['a1', 'a2']) { const a = run(id); expect(a.riskScore).toBeGreaterThanOrEqual(25); expect(a.category).toBe('Keep in Inbox'); } });
  it('detects anchor-text mismatch and raw-IP links', () => { expect(run('p1').links.some((l) => l.mismatch)).toBe(true); expect(run('p7').indicators.join()).toMatch(/Raw IP/); });
});
describe('score explainer', () => {
  it('breakdown always adds up to the (capped) score', () => { for (const m of MOCK) { const a = analyze(m); expect(Math.min(100, (a.breakdown ?? []).reduce((n, b) => n + b.pts, 0)), m.id).toBe(a.riskScore); } });
});
describe('domain reputation', () => {
  it('undoes homoglyphs', () => { expect(normalize('paypa1')).toBe('paypal'); expect(normalize('micr0soft')).toBe('microsoft'); expect(normalize('rnicrosoft')).toBe('microsoft'); });
  it('finds registrable domains incl. .com.ph', () => { expect(registrable('mail.bpi.com.ph').reg).toBe('bpi.com.ph'); expect(registrable('accounts.google.com').reg).toBe('google.com'); });
  it('flags lookalikes even when SPF/DKIM/DMARC pass', () => { expect(run('p8').riskScore).toBeGreaterThanOrEqual(40); expect(run('p8').indicators.join()).toMatch(/Lookalike/); });
  it('does not flag official brand domains or subdomains', () => { for (const a of ['billing@paypal.com', 'x@mail.paypal.com', 'a@accounts.google.com', 'b@bpi.com.ph']) expect(domainFindings(a, 'Service'), a).toEqual([]); });
  it('flags institutional titles from free-mail only', () => { expect(domainFindings('x@gmail.com', 'Dean Ramos').length).toBe(1); expect(domainFindings('x@upou.edu.ph', 'Dean Ramos')).toEqual([]); });
});
