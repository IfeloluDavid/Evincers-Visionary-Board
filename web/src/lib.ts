import {
  BookOpen, Briefcase, Brain, Compass, GraduationCap, HandHeart, HeartHandshake, HeartPulse, House,
  Palette, Sparkles, Store, Wallet, type LucideIcon,
} from 'lucide-react';
import type { Category, Horizon, Status } from './types';

export const CATEGORY_META: Record<Category, { label: string; icon: LucideIcon; hint: string }> = {
  spiritual: { label: 'Spiritual growth', icon: BookOpen, hint: 'Prayer, the Word, devotion' },
  family: { label: 'Family & home', icon: House, hint: 'Marriage, children, parents' },
  relationships: { label: 'Relationships', icon: HeartHandshake, hint: 'Friendship, courtship, community' },
  health: { label: 'Health & wellbeing', icon: HeartPulse, hint: 'Body, fitness, rest' },
  mind: { label: 'Mind & emotions', icon: Brain, hint: 'Mindset, healing, peace' },
  career: { label: 'Work & calling', icon: Briefcase, hint: 'Career, skills, promotion' },
  business: { label: 'Business', icon: Store, hint: 'Start, grow or scale' },
  finance: { label: 'Finances', icon: Wallet, hint: 'Saving, giving, debt-freedom' },
  ministry: { label: 'Ministry & service', icon: HandHeart, hint: 'Serving church and community' },
  education: { label: 'Learning', icon: GraduationCap, hint: 'Study, certifications, reading' },
  creativity: { label: 'Creativity', icon: Palette, hint: 'Art, music, writing, design' },
  lifestyle: { label: 'Lifestyle & travel', icon: Compass, hint: 'Adventure, home, experiences' },
  other: { label: 'Other', icon: Sparkles, hint: 'Anything else on your heart' },
};

export const CATEGORY_ORDER = Object.keys(CATEGORY_META) as Category[];

export const STATUS_LABEL: Record<Status, string> = {
  active: 'In progress',
  achieved: 'Achieved',
  paused: 'On hold',
};

export const HORIZON_META: Record<Horizon, { label: string; hint: string }> = {
  immediate: { label: 'Immediate goal', hint: 'In the next few weeks or months' },
  long: { label: 'Long-term goal', hint: 'A season or more away' },
};

/** Parse a YYYY-MM-DD string as a local date (new Date('2027-01-01') would be UTC). */
function parseDay(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}

export function formatDay(iso: string): string {
  return parseDay(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function daysUntil(iso: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((parseDay(iso).getTime() - today.getTime()) / 86_400_000);
}

export function relativeDay(iso: string): { text: string; tone: 'late' | 'soon' | 'ok' } {
  const d = daysUntil(iso);
  if (d < 0) return { text: `${-d} day${d === -1 ? '' : 's'} overdue`, tone: 'late' };
  if (d === 0) return { text: 'Due today', tone: 'soon' };
  if (d === 1) return { text: 'Due tomorrow', tone: 'soon' };
  if (d <= 7) return { text: `Due in ${d} days`, tone: 'soon' };
  if (d < 60) return { text: `${d} days left`, tone: 'ok' };
  return { text: `${Math.round(d / 30)} months left`, tone: 'ok' };
}

export const percent = (done: number, total: number) => (total === 0 ? 0 : Math.round((done / total) * 100));

export function greeting(now = new Date()): string {
  const h = now.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/** The dinner and awards night. Details are from the official flyers. */
export const EVENT = {
  name: 'Dinner & Awards Night',
  date: '2026-12-20',
  time: '4PM to 10PM',
  venue: ['RCCG Rhema Chapel', 'No 4, Righteousness Road,', 'Canaan Land, Redemption City'],
  dressCode: 'Corporate Chic',
  tickets: { regular: 10_000, vip: 15_000 },
  enquiries: ['0901 358 3779', '0905 619 8491'],
} as const;

export const money = (n: number | null | undefined) => (n == null ? '' : n.toLocaleString());

/** The events are in Nigeria, so every date is shown in West Africa Time (UTC+1) whatever the viewer's phone says. */
const TZ = 'Africa/Lagos';
const dtf = (d: Date, opts: Intl.DateTimeFormatOptions) =>
  Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hourCycle: 'h23', ...opts }).formatToParts(d).map((p) => [p.type, p.value]));

export function ordinal(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${(['th', 'st', 'nd', 'rd'] as const)[n % 10] ?? 'th'}`;
}

/** "Monday 14th December 2026" */
export function formatLongDay(iso: string): string {
  const p = dtf(new Date(iso), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return `${p.weekday} ${ordinal(Number(p.day))} ${p.month} ${p.year}`;
}

/** "08:00" on the 24-hour clock */
export function formatClock(iso: string): string {
  const p = dtf(new Date(iso), { hour: '2-digit', minute: '2-digit' });
  return `${p.hour}:${p.minute}`;
}

/** "Monday 14th December 2026, 08:00 WAT" */
export function formatFull(iso: string): string {
  return `${formatLongDay(iso)}, ${formatClock(iso)} WAT`;
}

/** Compact, for tables: "Mon 14 Dec, 08:00" */
export function formatDateTime(iso: string): string {
  const p = dtf(new Date(iso), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return `${p.weekday} ${p.day} ${p.month}, ${p.hour}:${p.minute}`;
}

export function countdownParts(ms: number) {
  const t = Math.max(0, Math.floor(ms / 1000));
  return { days: Math.floor(t / 86400), hours: Math.floor((t % 86400) / 3600), minutes: Math.floor((t % 3600) / 60), seconds: t % 60 };
}

/** "1 day 20 hours 5 minutes", "3 hours 2 minutes", "less than a minute" */
export function humanCountdown(ms: number): string {
  const { days, hours, minutes } = countdownParts(ms);
  const bit = (n: number, w: string) => (n ? `${n} ${w}${n === 1 ? '' : 's'}` : '');
  const out = [bit(days, 'day'), bit(hours, 'hour'), days ? '' : bit(minutes, 'minute')].filter(Boolean);
  return out.length ? out.join(' ') : 'less than a minute';
}

export type Phase = 'upcoming' | 'open' | 'closed';
export function phaseAt(now: number, opens: string | null, closes: string | null): Phase {
  if (opens && now < Date.parse(opens)) return 'upcoming';
  if (closes && now >= Date.parse(closes)) return 'closed';
  return 'open';
}
