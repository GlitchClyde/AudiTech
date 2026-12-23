<div align="center">

# Auditech

**Phishing triage for your Gmail inbox. Reversible by design, with no backend.**

[Live Demo](https://glitchclyde.github.io/AudiTech/) · [Threat Model](security.md) · [Report a Vulnerability](https://github.com/GlitchClyde/AudiTech/security/advisories/new)

![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-build-646CFF?logo=vite&logoColor=white)
[![CI](https://github.com/GlitchClyde/AudiTech/actions/workflows/deploy.yml/badge.svg)](https://github.com/GlitchClyde/AudiTech/actions/workflows/deploy.yml)
![License](https://img.shields.io/badge/license-MIT-C59B5F)

</div>

## What it does

Auditech reads your unread Gmail, flags likely phishing and scams, and sorts the rest into useful categories.
Suspicious mail goes to a **Quarantine Bin** (Gmail Trash plus a label), so every decision can be undone.
Everything runs in your browser. There is no Auditech server.

## Features

- **Gmail-style interface:** folders with counts, search, message list with reading pane, bulk actions, undo snackbar, light/dark theme, keyboard shortcuts (press `?`), and a first-run tour plus built-in help center.
- **Two-pass detection**
  1. *Local pass (always on):* SPF/DKIM/DMARC results, Reply-To mismatch, display-name spoofing, link-text vs. real-URL mismatch, raw-IP and Punycode links, risky attachments, lookalike domains (`paypa1`, `micr0soft`), hidden/bidirectional characters, and pressure language.
  2. *AI pass (opt-in):* ambiguous messages get a second opinion from Gemini, using redacted text only.
- **Explainable scores:** the inspector lists every rule that fired and its points.
- **Five categories:** Phishing & Scam, Transaction Receipts, Account Logins, Marketing Emails, Distribution & Access.
- **Reversible quarantine:** only the `gmail.modify` scope is requested, so it *cannot* permanently delete mail. One-click restore, undo and "trust sender".
- **Audit store with rollback** in IndexedDB, plus a trusted-sender whitelist editor and CSV/JSON export.
- **Three-pane forensic view:** safe text-only preview, authentication matrix, link table, score breakdown.
- **Auto-Watch** re-audits every minute; batches of 25 or 50.
- **Sandbox mode** with 24 editable sample emails (phishing, receipts, logins, newsletters, access grants, ambiguous cases), so you can try it without signing in.

### How a message is scored (local pass)

| Signal | Points | Signal | Points |
|---|---|---|---|
| DMARC fail | 30 | Lookalike domain | 35 |
| SPF fail / DKIM fail | 25 each | Brand name in unofficial domain | 20 |
| Display name spoofs a brand | 30 | Reply-To differs from From | 20 |
| Link text differs from real URL | 25 | Institutional title from free-mail | 15 |
| Raw-IP or Punycode link | 25 | Hidden/bidi characters | 15 |
| High-risk attachment | 30 | Pressure language (only with other flags) | 15 |

**40+** is quarantined and the AI cannot override it. **25-39** goes to Gemini for review (if enabled). **Under 25** is handled locally.

## Security design

| Concern | Mitigation |
|---|---|
| Accidental data loss | `gmail.modify` only; quarantine = Trash + label, never permanent delete |
| Malicious email content | Parsed in a detached DOM, rendered as text only, links shown as inert text, no remote images |
| Prompt injection via email body | Content is fenced as untrusted data; a local score of 40+ cannot be downgraded; low-confidence AI "phishing" verdicts are ignored |
| Token theft | OAuth token kept in memory only; revoked on disconnect and after 15 idle minutes |
| XSS / script injection | Strict Content Security Policy, `textContent` rendering only |
| Supply chain | Dependabot, CodeQL, `npm audit` gate and least-privilege permissions in CI |
| Server compromise | There is no server |

Full analysis and known limits: [security.md](security.md)

## Privacy: what leaves your device

- **Never leaves your browser:** the local pass, your OAuth token, your audit history and whitelist.
- **Sent to Google (Gmail API):** only the calls needed to read and label your mail.
- **Sent to Google (Gemini API), only if you turn it on in Settings:** redacted text of *ambiguous* emails. Link query strings are removed, and email addresses, phone numbers, card numbers and OTP-style numbers are masked. Sender and authentication headers are kept because they are the evidence.
- **Stored locally:** verdict metadata only. 200-character snippets are off by default and redacted if enabled. **Settings > Wipe all local data** deletes everything; **Disconnect & revoke** ends Gmail access.

## Tech stack

TypeScript (strict) · Vite · IndexedDB · Gmail API · Gemini API · Vitest · GitHub Actions · GitHub Pages

## Run it yourself

Requires **Node 22+**.

```bash
git clone https://github.com/GlitchClyde/AudiTech.git
cd AudiTech
npm ci
npm run dev        # http://localhost:5173, sandbox mode works with no setup
npm test           # 31 tests
npm run build
```

### Connect your real Gmail

Gmail's `gmail.modify` is a restricted scope, so a public app needs Google's verification before arbitrary users can sign in. Self-hosting avoids that:

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project and enable the **Gmail API**.
2. Configure the OAuth consent screen (External, Testing) and add your own address as a **test user**.
3. Create an **OAuth client ID** (Web application). Add `http://localhost:5173` and your Pages origin (`https://glitchclyde.github.io`) under *Authorized JavaScript origins*.
4. Open Auditech, go to **Settings**, paste the Client ID and click **Connect Gmail & create labels**.
5. *(Optional)* For the AI pass, create a Gemini API key, restrict it to your site's HTTP referrer and the Generative Language API, paste it in Settings and tick the consent box.

## Project layout

```
src/engine/      heuristics, domain reputation, redaction, Gemini verifier, pipeline
src/gmail/       auth (GIS), retrying client, fetch, labels, actions
src/connectors/  provider-neutral mail interface (Gmail + sandbox)
src/storage/     IndexedDB store, CSV/JSON export
src/data/        editable sandbox emails
src/ui/          security modal
```

To support another provider, implement `MailConnector` in `src/connectors/mailConnector.ts`. It has no delete method on purpose.

## Deploying

Pushing to `main` runs `.github/workflows/deploy.yml`: audit, test, build, deploy to GitHub Pages. In the repo, set **Settings > Pages > Source** to **GitHub Actions** once.

## Limitations

- Heuristics and LLM verdicts can be wrong. Treat results as triage, not proof. The false-positive rate has not been measured on real mailboxes; the test suite covers the 24 sandbox scenarios.
- Brand and lookalike checks cover a fixed list (GCash, BDO, BPI, Maya, PayPal, Google, Microsoft). Add more in `src/engine/domainRep.ts`.
- Keyword rules are English-centric.
- GitHub Pages cannot set HTTP headers, so the CSP is delivered via `<meta>` and clickjacking protection (`frame-ancestors`) is not enforced.
- The Gemini key lives in the browser tab. Restrict it in Google Cloud.

## What I learned

- Defending an LLM call against prompt injection works best with layers: fencing, redaction, and rules the model cannot overrule.
- Least-privilege OAuth scopes make safety a property of the design: without the delete scope, destructive bugs are impossible.
- A CSP delivered by `<meta>` on static hosting has real limits, and it is worth documenting them.

## License

MIT © Clyde Justine Nate
