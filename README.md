<div align="center">

# Auditech

**Phishing triage for your Gmail inbox. Reversible by design, with no backend.**

[Live Demo](https://glitchclyde.github.io/auditech/) · [Threat Model](docs/THREAT_MODEL.md) · [Report a Vulnerability](SECURITY.md)

![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-build-646CFF?logo=vite&logoColor=white)
![CI](https://github.com/GlitchClyde/auditech/actions/workflows/ci.yml/badge.svg)
![License](https://img.shields.io/badge/license-MIT-C59B5F)

</div>

![Auditech triage view](docs/screenshot-triage.png)

## What it does

Auditech reads your Gmail, flags likely phishing and scams, and sorts the rest
into useful categories. Suspicious mail goes to a **Quarantine Bin** (Gmail Trash
plus a label), so every decision can be undone.

## Features

- **Two-pass detection**
  1. *Local pass:* RFC header checks (SPF/DKIM/DMARC results, Reply-To mismatch) and URL heuristics, all in your browser
  2. *AI pass:* ambiguous messages are escalated to Gemini for a second opinion
- **Five categories:** Phishing & Scam, Transaction Receipts, Account Logins, Marketing Emails, Distribution & Access
- **Reversible quarantine:** uses only the `gmail.modify` scope, so it *cannot* permanently delete mail
- **Audit store with rollback** in IndexedDB
- **Three-pane forensic view** for reviewing evidence behind each verdict
- **Demo Mode** with a sandbox inbox, so you can try it without signing in

## Security design

| Concern | Mitigation |
|---|---|
| Accidental data loss | `gmail.modify` only; quarantine = Trash + label, never permanent delete |
| Malicious email content | Text-only rendering, no remote images, no HTML execution |
| Prompt injection via email body | Email content is fenced and treated as untrusted data in the model prompt |
| XSS / script injection | Strict Content Security Policy |
| Secret exposure | No secrets committed; [describe how the Gemini key is handled] |
| Server compromise | There is no server |

Full analysis: [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md)

## Privacy: what leaves your device

Be clear about this. The local pass never leaves your browser. When the AI pass
runs, **the content of escalated emails is sent to Google's Gemini API.** You can
disable the AI pass and use heuristics only. [Confirm and adjust this section to match the app.]

## Tech stack

TypeScript (strict) · Vite · IndexedDB · Gmail API · Gemini API · GitHub Actions · GitHub Pages

## Run it yourself

```bash
git clone https://github.com/GlitchClyde/auditech.git
cd auditech
npm install
cp .env.example .env   # add your own Google OAuth client ID
npm run dev
```

**Why self-host?** Gmail's `gmail.modify` is a restricted scope, so a public app needs
Google's verification before arbitrary users can sign in. Demo Mode shows the full
experience; for your real inbox, create your own OAuth client (steps in
[docs/SETUP.md](docs/SETUP.md)).

## Limitations

- Heuristics and LLM verdicts can be wrong. Treat results as triage, not proof.
- [Add 2-3 honest limits, e.g. languages tested, false-positive rate if you measured it.]

## What I learned

- [Real lessons: defending an LLM call against prompt injection, OAuth scope minimization, CSP in a Vite build.]

## License

MIT © Clyde Justine Nate

## Privacy & security controls
See [security.md](security.md) for the threat model. Highlights: opt-in redacted Gemini, memory-only token with revoke and idle lock, snippets off by default, wipe-all-data button, strict CSP.
Requires **Node 22+**.
