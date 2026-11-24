import type { MailMsg } from '../types/audit';
import { fetchUnread } from '../gmail/fetch';
import { archiveWithLabel, labelOnly, quarantine, restore, toInbox } from '../gmail/actions';
/** Provider-neutral mail interface. To add Outlook/IMAP later, implement this and register it below. No method may permanently delete. */
export interface MailConnector {
  name: string;
  fetchUnread(max: number): Promise<MailMsg[]>;
  quarantine(id: string, labelId: string): Promise<void>;
  restore(id: string): Promise<void>;
  toInbox(id: string): Promise<void>;
  archive(id: string, labelId: string): Promise<void>;
  tag(id: string, labelId: string): Promise<void>;
}
export const gmailConnector: MailConnector = { name: 'Gmail', fetchUnread, quarantine, restore, toInbox, archive: archiveWithLabel, tag: labelOnly };
const noop = async (): Promise<void> => undefined;
export const sandboxConnector: MailConnector = { name: 'Sandbox', fetchUnread: async () => [], quarantine: noop, restore: noop, toInbox: noop, archive: noop, tag: noop };
