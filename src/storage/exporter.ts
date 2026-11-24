import { getVerdicts } from './auditStore';
// Guards against CSV formula injection from hostile email text.
const cell = (v: unknown): string => { let t = String(v).replace(/"/g, '""'); if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; return `"${t}"`; };
function download(name: string, mime: string, body: string): void {
  const url = URL.createObjectURL(new Blob([body], { type: mime }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}
export async function exportHistory(kind: 'csv' | 'json'): Promise<number> {
  const v = await getVerdicts();
  const stamp = new Date().toISOString().slice(0, 10);
  if (kind === 'json') download(`auditech-${stamp}.json`, 'application/json', JSON.stringify(v, null, 2));
  else {
    const head = ['id', 'category', 'riskScore', 'engine', 'status', 'humanVerified', 'indicators', 'labelsBefore', 'labelsAfter', 'snippet', 'time'];
    const rows = v.map((x) => [x.id, x.category, x.riskScore, x.engine, x.status, x.humanVerified, x.indicators.join('; '), x.labelsBefore.join(' '), x.labelsAfter.join(' '), x.snippet, new Date(x.ts).toISOString()].map(cell).join(','));
    download(`auditech-${stamp}.csv`, 'text/csv', [head.join(','), ...rows].join('\n'));
  }
  return v.length;
}
