const POINTS: [string, string][] = [
  ['Zero backend', 'Runs 100% in your browser. Mail goes only to gmail.googleapis.com and, for ambiguous cases, generativelanguage.googleapis.com. SaaS cleaners (SaneBox, Clean Email) proxy your mailbox through their servers.'],
  ['Least privilege', 'Single OAuth scope: gmail.modify. Permanent delete needs full mail.google.com access, so Auditech cannot erase anything. Threats go to Trash plus a label and are restorable.'],
  ['Hostile payload isolation', 'Email HTML is parsed in a detached DOM and shown as plain text. No remote images, no scripts, links shown as inert text. CSP limits connections to Google endpoints.'],
  ['Prompt-injection defense', 'Email fields are fenced in <untrusted_email_payload> tags, the model is told to ignore embedded instructions, and a Pass 1 score of 40+ can never be downgraded by the AI.'],
  ['Privacy controls', 'Gemini is opt-in and receives only redacted text: links lose query strings, and emails, phone numbers, card and OTP numbers are masked. Snippet storage is off by default. You can revoke Gmail access, wipe all local data, and the session locks after 15 idle minutes.'],
  ['Credentials', 'OAuth token lives in memory only. Client ID and Gemini key sit in sessionStorage and vanish when the tab closes. IndexedDB holds sanitized metadata only.'],
];
export function securityModal(close: () => void): HTMLElement {
  const wrap = document.createElement('div'); wrap.className = 'modal';
  const box = document.createElement('div'); box.className = 'modalbox';
  const t = document.createElement('h3'); t.textContent = 'Security & Architecture'; box.append(t);
  for (const [k, v] of POINTS) { const h = document.createElement('h4'); h.textContent = k; const p = document.createElement('p'); p.textContent = v; box.append(h, p); }
  const b = document.createElement('button'); b.textContent = 'Close'; b.className = 'conn'; b.onclick = close; box.append(b);
  wrap.append(box); wrap.onclick = (e) => { if (e.target === wrap) close(); };
  return wrap;
}
