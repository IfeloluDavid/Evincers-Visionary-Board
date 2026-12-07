import { randomBytes } from 'node:crypto';
import type { Files } from './files.js';
import type { Store } from './store.js';
import { ApiError } from './validate.js';

/** Deployment settings, supplied by Terraform through environment variables. */
export interface Settings {
  /** Verified emails allowed to review grant applications and see vote results. */
  adminEmails: string[];
  /** ISO timestamps bounding the grant application window (null = unbounded). */
  grantOpens: string | null;
  grantCloses: string | null;
  /** ISO timestamps bounding awards voting (null = unbounded). */
  votingOpens: string | null;
  votingCloses: string | null;
  remindersConfigured: boolean;
}

export type Window = 'upcoming' | 'open' | 'closed';

export function windowState(opens: string | null, closes: string | null, at: Date): Window {
  if (opens && at < new Date(opens)) return 'upcoming';
  if (closes && at > new Date(closes)) return 'closed';
  return 'open';
}

export function settingsFromEnv(env: NodeJS.ProcessEnv = process.env): Settings {
  const iso = (v?: string) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);
  return {
    adminEmails: (env.ADMIN_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean),
    grantOpens: iso(env.GRANT_OPENS),
    grantCloses: iso(env.GRANT_CLOSES),
    votingOpens: iso(env.VOTING_OPENS),
    votingCloses: iso(env.VOTING_CLOSES),
    remindersConfigured: env.REMINDERS_ENABLED === 'true',
  };
}

export interface Ctx {
  store: Store;
  files: Files;
  settings: Settings;
  userId: string;
  email: string;
  ownerName: string;
  isAdmin: boolean;
  params: Record<string, string>;
  body: () => unknown;
}

export type Handler = (ctx: Ctx) => Promise<{ status: number; body?: unknown }>;

/** Time-sortable id: base36 millis (zero-padded) + 8 random hex chars. */
export const newId = () => Date.now().toString(36).padStart(9, '0') + randomBytes(4).toString('hex');
export const now = () => new Date().toISOString();
export const ok = (body: unknown, status = 200) => ({ status, body });

export function requireAdmin(ctx: Ctx): void {
  if (!ctx.isAdmin) throw new ApiError(403, 'This area is for church administrators only');
}
