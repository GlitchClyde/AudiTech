import { btn, h, iconBtn } from './dom';
const dialog = (label: string): HTMLElement => { const w = h('div', 'modal'); w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-label', label); return w; };
const p = (t: string) => h('p', '', t);
const ul = (items: string[]) => { const l = h('ul'); for (const i of items) l.append(h('li', '', i)); return l; };
const table = (head: string[], rows: string[][]) => {
  const t = h('table', 'ref'); const hr = h('tr'); for (const c of head) hr.append(h('th', '', c)); t.append(hr);
  for (const r of rows) { const tr = h('tr'); for (const c of r) tr.append(h('td', '', c)); t.append(tr); } return t;
};

const SLIDES: { title: string; body: string[] }[] = [
  { title: 'Welcome to Auditech', body: ['Auditech checks your Gmail for phishing and scams, and sorts the rest of your mail into tidy folders.', 'It runs entirely in your browser. There is no Auditech server, and it can never permanently delete a message.'] },
  { title: 'How a message is judged', body: ['Every email gets a risk score from 0 to 100, based on sender checks (SPF, DKIM, DMARC), lookalike domains, and links that lie about where they go.', '40 or more is quarantined. 25 to 39 can get an optional AI second opinion. Below 25 is handled on your device.'] },
  { title: 'Try it right now', body: ['You are in sandbox mode with 24 sample emails, so nothing here touches a real inbox.', 'Click a message to see exactly why it was flagged. Restore it, then press Undo. Use J and K to move through the list, and ? for all shortcuts.'] },
  { title: 'Connect Gmail when you are ready', body: ['Open Settings and follow the four setup steps. You will create your own Google sign-in key, so your mail never passes through anyone else.', 'Quarantined mail goes to Gmail Trash with a label, so every decision can be reversed. You can disconnect and revoke access at any time.'] },
];
export function welcome(done: (openSettings: boolean) => void): HTMLElement {
  const wrap = dialog('Welcome to Auditech'); const box = h('div', 'modalbox welcome'); let i = 0;
  const draw = () => {
    box.replaceChildren(); const s = SLIDES[i] as { title: string; body: string[] };
    box.append(h('h2', '', s.title), ...s.body.map(p));
    const dots = h('div', 'dots'); SLIDES.forEach((_, n) => dots.append(h('span', n === i ? 'dot on' : 'dot')));
    const nav = h('div', 'navrow'); nav.append(dots, h('span', 'grow'));
    if (i > 0) nav.append(btn('Back', 'ghost', () => { i--; draw(); }));
    if (i < SLIDES.length - 1) { nav.append(btn('Skip', 'ghost', () => done(false)), btn('Next', 'primary sm', () => { i++; draw(); })); }
    else nav.append(btn('Explore the demo', 'ghost', () => done(false)), btn('Open setup guide', 'primary sm', () => done(true)));
    box.append(nav);
  };
  draw(); wrap.append(box); return wrap;
}

const TABS: { name: string; body: () => HTMLElement[] }[] = [
  { name: 'Quick start', body: () => [h('h3', '', 'Triage in four moves'), ul(['Pick a folder on the left. Quarantine holds everything judged dangerous.', 'Click a message. The right pane shows a safe text view, the sender checks, every link, and the points behind its score.', 'Restore it if it is legitimate, or Trust sender so it is never quarantined again.', 'Made a mistake? Press Undo in the pop-up, or Z.']), p('Nothing is ever permanently deleted. Quarantine means Gmail Trash plus a label.')] },
  { name: 'Shortcuts', body: () => [table(['Key', 'Action'], [['J / K', 'Next / previous message'], ['Enter or O', 'Open message (small screens)'], ['X', 'Select message'], ['R', 'Restore to inbox'], ['Q', 'Move to quarantine'], ['T', 'Trust sender'], ['Z', 'Undo last action'], ['/', 'Search'], ['?', 'This help'], ['Esc', 'Close dialog, panel or message']])] },
  { name: 'Scores explained', body: () => [p('The score adds points for each warning sign found on your device.'), table(['Score', 'What happens'], [['40 or more', 'Quarantined. The AI cannot override this.'], ['25 to 39', 'Ambiguous. Sent for an AI second opinion if you enabled it.'], ['Under 25', 'Handled locally and sorted by type.']]), table(['Warning sign', 'Points'], [['Failed SPF or DKIM', '25 each'], ['Failed DMARC', '30'], ['Lookalike domain (paypa1.com)', '35'], ['Link text differs from real destination', '25'], ['Dangerous attachment (.html, .zip, .exe)', '30'], ['Reply-To differs from sender', '20'], ['Pressure language, with other signs', '15']]), p('A passing SPF, DKIM and DMARC does not mean trusted. Attackers can authenticate their own lookalike domains.')] },
  { name: 'Connect Gmail', body: () => [h('h3', '', 'Four steps, about five minutes'), ul(['In Google Cloud Console, create a project and enable the Gmail API.', 'Set up the OAuth consent screen as External (Testing) and add your own address as a test user.', 'Create an OAuth client ID of type Web application. Add http://localhost:5173 and your site address as authorized JavaScript origins.', 'In Auditech, open Settings, paste the Client ID, and press Connect.']), p('Auditech only asks for permission to read and label mail, never to delete it.')] },
  { name: 'Privacy & safety', body: () => [ul(['Your mail is processed in this browser tab. There is no Auditech server.', 'The AI second opinion is off until you enable it. It receives redacted text only: links lose their query strings, and emails, phone and card numbers are masked.', 'Your Gmail token lives in memory only, and is revoked after 15 idle minutes or when you disconnect.', 'Settings has a button that wipes everything stored in this browser.']), p('Full threat model: security.md in the project repository.')] },
  { name: 'FAQ', body: () => [h('h3', '', 'A real email was quarantined'), p('Press Restore, then Trust sender. Check "Why this score" to see which rule fired.'), h('h3', '', 'Can it delete my mail?'), p('No. The permission it requests does not allow permanent deletion.'), h('h3', '', 'Why is there a Sandbox badge?'), p('You have not connected Gmail yet, so you are working with sample emails you can freely edit in Settings.')] },
];
export function helpCenter(close: () => void): HTMLElement {
  const wrap = dialog('Help center'); const box = h('div', 'modalbox helpbox'); let cur = 0;
  const draw = () => {
    box.replaceChildren();
    const top = h('div', 'navrow'); top.append(h('h2', '', 'Help center'), h('span', 'grow'), iconBtn('✕', 'Close help', close)); box.append(top);
    const tabs = h('div', 'tabs'); tabs.setAttribute('role', 'tablist');
    TABS.forEach((t, n) => { const b = btn(t.name, n === cur ? 'tab on' : 'tab', () => { cur = n; draw(); }); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(n === cur)); tabs.append(b); });
    const body = h('div', 'tabbody'); body.append(...(TABS[cur] as { body: () => HTMLElement[] }).body()); box.append(tabs, body);
  };
  draw(); wrap.append(box); wrap.onclick = (e) => { if (e.target === wrap) close(); }; return wrap;
}
