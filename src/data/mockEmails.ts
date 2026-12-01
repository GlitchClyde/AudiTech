import type { MailMsg } from '../types/audit';
// Edit freely: each block is one test scenario. Or edit live via Settings > Sandbox emails (JSON).
const ok = { spf: 'pass', dkim: 'pass', dmarc: 'pass' } as const;
const bad = { spf: 'fail', dkim: 'fail', dmarc: 'fail' } as const;
const mk = (id: string, fromName: string, from: string, subject: string, bodyHtml: string, o: Partial<MailMsg> = {}): MailMsg =>
  ({ id, fromName, from, subject, bodyHtml, auth: ok, listUnsubscribe: false, attachments: [], ...o });

export const MOCK: MailMsg[] = [
  // --- PHISHING: should land in Quarantine Bin ---
  mk('p1', 'GCash Support', 'alert@gcash-verify-ph.xyz', 'Your wallet is LOCKED - verify now', '<p>Your account is suspended. Confirm at <a href="http://185.22.9.4/login">www.gcash.com/verify</a> within 24h.</p>', { replyTo: 'help@mailbox-collect.ru', auth: bad, attachments: ['verify.html'] }),
  mk('p2', 'IT Support', 'helpdesk@upou-itsupport.top', 'Password expires today', '<p>Keep your password: <a href="https://xn--upou-sso-9ib.com/reset">upou.edu.ph/reset</a></p>', { auth: { spf: 'fail', dkim: 'none', dmarc: 'fail' } }),
  mk('p3', 'PayPal Billing', 'billing@paypa1-invoices.com', 'Invoice #88213 - payment of $499.00', '<p>See attached invoice. Dispute within 12 hours.</p>', { auth: bad, attachments: ['invoice.zip'] }),
  mk('p4', 'BDO Unibank', 'security@bdo-alerts.info', 'Unusual login detected', '<p>Verify your identity: <a href="http://bdo-secure-login.info/a">www.bdo.com.ph</a></p>', { auth: { spf: 'fail', dkim: 'pass', dmarc: 'fail' } }),
  mk('p5', 'Dean Ramos', 'dean.ramos.office@gmail.com', 'Urgent: need gift cards today', '<p>Are you at your desk? I need 5 gift cards for a client. Reply here only.</p>', { replyTo: 'dean.ramos.cash@proton.me', auth: { spf: 'pass', dkim: 'none', dmarc: 'none' } }),
  mk('p6', 'Microsoft 365', 'no-reply@micr0soft-support.net', 'Mailbox storage full', '<p>Upgrade now: <a href="http://storage-fix.ru/x">microsoft.com/storage</a></p>', { auth: bad }),
  mk('p7', 'J&T Express', 'parcel@jt-delivery-track.cc', 'Parcel held - pay P35 fee', '<p>Track here <a href="http://203.0.113.9/pay">jtexpress.ph/track</a></p>', { auth: { spf: 'fail', dkim: 'none', dmarc: 'none' } }),
  mk('p8', 'Google Security', 'support@g00gle-security.com', 'Security alert: new device', '<p>Review activity on your account.</p>'), // passes SPF/DKIM/DMARC: auth alone is not trust
  // --- ACCOUNT LOGINS: archive ---
  mk('l1', 'Google', 'no-reply@accounts.google.com', 'Your verification code', '<p>Your one-time code is 482913. Do not share it.</p>'),
  mk('l2', 'GitHub', 'noreply@github.com', 'New sign-in to your account', '<p>We noticed a new sign-in from Manila, PH.</p>'),
  mk('l3', 'Canva', 'no-reply@canva.com', 'Password reset requested', '<p>Use this link to complete your password reset.</p>'),
  // --- TRANSACTION RECEIPTS: archive ---
  mk('r1', 'Shopee PH', 'orders@shopee.ph', 'Order confirmed', '<p>Thanks! Official receipt #10293 for your records.</p>'),
  mk('r2', 'Grab', 'receipts@grab.com', 'Your Grab trip receipt', '<p>Total fare P184.00. Thank you for riding.</p>'),
  mk('r3', 'BPI', 'statements@bpi.com.ph', 'Payment confirmation', '<p>Your payment confirmation for card ending 4417 is attached in your portal.</p>'),
  // --- MARKETING: archive ---
  mk('n1', 'Lazada Deals', 'promo@lazada.com.ph', '11.11 mega sale: up to 70% off', '<p>Huge savings this week only!</p>', { listUnsubscribe: true }),
  mk('n2', 'Coursera', 'hello@coursera.org', 'New courses picked for you', '<p>Explore data analytics tracks.</p>', { listUnsubscribe: true }),
  mk('n3', 'Medium Daily Digest', 'noreply@medium.com', 'Stories for you this week', '<p>Top reads on cybersecurity.</p>', { listUnsubscribe: true }),
  // --- DISTRIBUTION & ACCESS: label, stay in inbox ---
  mk('d1', 'Ana Reyes', 'ana@gmail.com', 'Shared "Thesis Draft v3" with you', '<p>Ana shared a document with you on Google Docs.</p>'),
  mk('d2', 'GitHub', 'noreply@github.com', 'You were invited to GlitchClyde/auditech', '<p>Owner invited you to collaborate on the repository.</p>'),
  mk('d3', 'Google Calendar', 'calendar-notification@google.com', 'Calendar invitation: Capstone consult', '<p>Tuesday 2 PM. Accept or decline.</p>'),
  // --- KEEP IN INBOX: human mail ---
  mk('k1', 'Prof. Santos', 'santos@upou.edu.ph', 'Meeting next week', '<p>Can we meet Tuesday to discuss your midterm?</p>'),
  mk('k2', 'Mama', 'mama.family@gmail.com', 'Pasalubong?', '<p>Uwi ka ba this weekend?</p>'),
  // --- AMBIGUOUS (Pass 1 score 25: these escalate to Gemini) ---
  mk('a1', 'Shopee Updates', 'updates@shopee.ph', 'Your parcel is out for delivery', '<p>Track: <a href="https://click.mailer-x.net/t/9">www.shopee.ph/track</a></p>'),
  mk('a2', 'Client: Ms. Lim', 'lim@lim-trading.com', 'Updated brief for proposal', '<p>Please review the brief.</p>', { auth: { spf: 'fail', dkim: 'pass', dmarc: 'pass' } }),
];
