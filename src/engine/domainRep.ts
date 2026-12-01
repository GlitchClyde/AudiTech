/** Local domain-reputation checks: lookalike domains, brand names in unofficial domains, titles sent from free-mail. No network calls. */
export interface Finding { pts: number; why: string }
const BRAND_DOMAINS: Record<string, string[]> = {
  gcash: ['gcash.com', 'gcash.com.ph'], bdo: ['bdo.com.ph'], bpi: ['bpi.com.ph'], maya: ['maya.ph'],
  paypal: ['paypal.com'], google: ['google.com'], microsoft: ['microsoft.com', 'microsoftonline.com'],
};
const FREE = new Set(['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'proton.me', 'protonmail.com', 'icloud.com']);
const TITLES = /\b(dean|registrar|hr|finance|ceo|cfo|director|admin(istrator)?|it support|helpdesk|president)\b/i;
const SLD = new Set(['com', 'co', 'org', 'net', 'edu', 'gov', 'ac']);

export function registrable(domain: string): { label: string; reg: string } {
  const p = domain.toLowerCase().split('.');
  if (p.length < 2) return { label: domain.toLowerCase(), reg: domain.toLowerCase() };
  const n = p.length >= 3 && SLD.has(p[p.length - 2] ?? '') ? 3 : 2;
  return { label: p[p.length - n] ?? '', reg: p.slice(-n).join('.') };
}
/** Undoes common homoglyph tricks: paypa1 -> paypal, micr0soft -> microsoft, rnicrosoft -> microsoft. */
export const normalize = (s: string): string => s.toLowerCase().replace(/rn/g, 'm').replace(/vv/g, 'w').replace(/0/g, 'o').replace(/1/g, 'l').replace(/3/g, 'e').replace(/5/g, 's');
export function distance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) (d[0] as number[])[j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    (d[i] as number[])[j] = Math.min((d[i - 1]?.[j] ?? 0) + 1, (d[i]?.[j - 1] ?? 0) + 1, (d[i - 1]?.[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return d[a.length]?.[b.length] ?? 99;
}

export function domainFindings(from: string, fromName: string): Finding[] {
  const out: Finding[] = [];
  const domain = (from.split('@')[1] ?? '').toLowerCase();
  if (!domain) return out;
  const { label, reg } = registrable(domain);
  for (const [brand, official] of Object.entries(BRAND_DOMAINS)) {
    if (official.includes(reg)) continue;
    for (const token of label.split('-')) {
      const norm = normalize(token);
      if (token === brand) { out.push({ pts: 20, why: `Brand "${brand}" used in unofficial domain ${reg}` }); break; }
      if (norm === brand || (brand.length >= 5 && token.length >= 5 && distance(norm, brand) === 1)) { out.push({ pts: 35, why: `Lookalike domain: "${token}" imitates ${brand}` }); break; }
    }
  }
  if (FREE.has(domain) && TITLES.test(fromName)) out.push({ pts: 15, why: `Institutional title "${fromName}" sent from free-mail (${domain})` });
  return out;
}
