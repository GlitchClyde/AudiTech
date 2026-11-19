import type { Analysis, Category, MailMsg, Status } from '../types/audit';
import { geminiVerify } from './geminiClassifier';
export const statusFor = (c: Category): Status => (c === 'Phishing & Scam' ? 'IN QUARANTINE BIN' : c === 'Keep in Inbox' || c === 'Distribution & Access' ? 'INBOX' : 'ARCHIVED');
/** Pass 2 runs only for ambiguous mail or Pass 1 score >= 25 (or when forced from the inspector). */
export async function escalate(m: MailMsg, a: Analysis, key: string, force = false): Promise<Analysis> {
  if (!force && !(a.riskScore >= 25 || a.category === 'Keep in Inbox')) return a;
  try { return await geminiVerify(m, a, key); } catch (e) { if (force) throw e; return a; }
}
