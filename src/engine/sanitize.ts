/** Control, zero-width and bidirectional-override characters used to disguise senders, subjects and links. Tab/LF/CR are kept. */
const UNSAFE_G = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;
const UNSAFE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/;
export const stripUnsafe = (s: string): string => s.replace(UNSAFE_G, '');
export const hasHidden = (s: string): boolean => UNSAFE.test(s);
