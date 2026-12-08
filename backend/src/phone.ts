/**
 * Turns the many ways people write a Nigerian phone number into one canonical form (+234XXXXXXXXXX), so the
 * voters' list and what a voter types always compare equal. Returns null if it does not look like a phone number.
 *   "0901 358 3779" / "090-1358-3779" / "+234 901 358 3779" / "2349013583779" / "9013583779"  ->  "+2349013583779"
 */
export function normalizePhone(input: string): string | null {
  let s = input.trim().replace(/[\s\-().]/g, '');
  if (!s) return null;
  if (s.startsWith('00')) s = '+' + s.slice(2);
  if (s.startsWith('+')) {
    let digits = s.slice(1);
    if (/^2340\d{10}$/.test(digits)) digits = '234' + digits.slice(4); // "+234 (0) 901…": the 0 is not part of the number
    return /^\d{10,14}$/.test(digits) ? '+' + digits : null;
  }
  if (!/^\d+$/.test(s)) return null;
  if (s.startsWith('2340') && s.length === 14) return '+234' + s.slice(4);
  if (s.startsWith('234') && s.length === 13) return '+' + s;
  if (s.startsWith('0') && s.length === 11) return '+234' + s.slice(1);
  if (s.length === 10 && /^[789]/.test(s)) return '+234' + s; // typed without the leading 0
  return null;
}

/** "+2349013583779" -> "+234••••••3779": enough for a member to recognise their own number. */
export const maskPhone = (phone: string) => phone.slice(0, 4) + '•'.repeat(Math.max(0, phone.length - 8)) + phone.slice(-4);
