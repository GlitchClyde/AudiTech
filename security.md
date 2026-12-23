# Security Policy

## Reporting a vulnerability
Please use **Security > Report a vulnerability** on this repository (GitHub private vulnerability reporting).
Do not open public issues for security bugs. Reports are acknowledged within 7 days.

## Scope
The Auditech web client. Out of scope: Google's own services (Gmail API, Identity Services, Gemini).

## Threat model and controls
| Threat | Control |
|---|---|
| Account takeover via over-broad access | Single OAuth scope `gmail.modify`; no permanent-delete code path exists. Threats go to Trash and are restorable |
| Stolen or lingering token | Token kept in memory only; revoked with Google on disconnect and after 15 idle minutes; cleared on 401 |
| Hostile HTML (XSS, tracking pixels) | Parsed in a detached DOM; rendered with `textContent` only; links shown as inert text; body capped at 500 KB |
| Sender/subject spoofing | Hidden and bidirectional control characters stripped from display and scored as a risk; lookalike-domain checks |
| Prompt injection against the AI | Fenced `<untrusted_email_payload>`; fence tags stripped from input; Pass 1 score of 40+ cannot be downgraded; low-confidence AI phishing verdicts ignored |
| Data leaving the browser | Gemini is opt-in; sends only redacted text (no query strings, emails, phone, card or OTP numbers). No Auditech server exists |
| Data at rest | IndexedDB holds metadata only; snippets are off by default and redacted when on; one-click wipe |
| Content injection | Strict CSP (no inline scripts, `form-action 'none'`, `base-uri 'none'`, connections limited to Google endpoints); `no-referrer` |
| Spreadsheet formula injection | CSV export neutralizes cells starting with `= + - @` |
| Supply chain | Dependabot, CodeQL, `npm audit` gate in CI, least-privilege workflow permissions |

## Known limitations
- GitHub Pages cannot set HTTP headers, so `frame-ancestors` (clickjacking) and Trusted Types are not enforced; the CSP is delivered via `<meta>`.
- The Gemini API key lives in the browser tab. Restrict it to your site's HTTP referrer and to the Generative Language API in Google Cloud.
- Pass 1 heuristics cover a fixed set of brands and are not a substitute for Gmail's own spam filtering.
