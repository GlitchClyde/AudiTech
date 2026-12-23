/** Data minimization for anything leaving the browser (Gemini Pass 2). Sender/auth headers are kept; secrets and personal data are not. */
export function redactUrl(u: string): string {
  try { const x = new URL(u); return `${x.protocol}//${x.host}${x.pathname.length > 1 ? '/…' : ''}`; } catch { return '[link]'; }
}
export function redactText(s: string): string {
  return s
    .replace(/https?:\/\/[^\s<>"')]+/gi, (u) => redactUrl(u)) // drops query strings: reset tokens, tracking IDs
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/\b(?:\d[ -]?){13,19}\b/g, '[card]')
    .replace(/\+?\d[\d -]{7,}\d/g, '[phone]')
    .replace(/\b\d{6,}\b/g, '[number]'); // OTP codes, account numbers
}
