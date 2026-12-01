# Auditech
Zero-backend, local-first Gmail phishing triage (TypeScript + Vite).
```
npm install && npm run dev      # sandbox demo works with no credentials
npm run build
```
## Security model
Client-side only; OAuth scope `gmail.modify` only (no permanent delete, ever); threats go to Gmail Trash + label (reversible);
email HTML is parsed in a detached DOM and shown as plain text; links are inert text; token in memory; strict CSP in `index.html`.
Gemini Pass 2 fences email text in `<untrusted_email_payload>`; a Pass 1 score of 40+ can't be downgraded by the model.
## Architecture
- `src/engine` heuristics (Pass 1), Gemini verifier (Pass 2), pipeline
- `src/connectors/mailConnector.ts` provider-neutral interface (Gmail + Sandbox); add Outlook/IMAP by implementing it
- `src/storage` IndexedDB store (verdicts, rollback snapshots, whitelist, telemetry) and CSV/JSON exporter
- `src/data/mockEmails.ts` editable sandbox scenarios
## Google Cloud setup
Create an OAuth Web client, enable the Gmail API, add your origin (e.g. `http://localhost:5173` or your GitHub Pages URL) as an authorized JavaScript origin, add yourself as a test user.
## Deploy to GitHub Pages
`npm run build`, then publish `dist/` (e.g. via the `gh-pages` branch or a Pages workflow).
## Tests & CI
`npm test` runs the Pass 1 heuristic suite against every sandbox scenario. `.github/workflows/deploy.yml` tests, builds and deploys to GitHub Pages on every push to `main` (repo Settings > Pages > Source: GitHub Actions).
## Domain reputation (Pass 1)
`src/engine/domainRep.ts` catches lookalike domains (`paypa1`, `micr0soft`, `rnicrosoft`), brand names inside unofficial domains, and institutional titles sent from free-mail. Auth passing (SPF/DKIM/DMARC) is not treated as trust.
