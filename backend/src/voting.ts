import { hmac, now, ok, requireAdmin, windowState, type Ctx, type Handler } from './core.js';
import { AWARDS } from './awards.js';
import { normalizePhone } from './phone.js';
import type { Voter } from './types.js';
import { ApiError, asBody } from './validate.js';

const MAX_IMPORT_LINES = 2000;

/** Guessing protection on the public endpoints: this many wrong numbers per caller per window, then a short wait. */
const ATTEMPT_WINDOW_MINUTES = 15;
const MAX_FAILED_ATTEMPTS = 30;

const votingWindow = (ctx: Ctx) => windowState(ctx.settings.votingOpens, ctx.settings.votingCloses, new Date());

function requireConfigured(ctx: Ctx): void {
  if (!ctx.settings.voteSecret) throw new ApiError(503, 'Voting is not set up yet');
}

const windowId = () => Math.floor(Date.now() / (ATTEMPT_WINDOW_MINUTES * 60_000));
const callerKey = (ctx: Ctx) => hmac(ctx.settings.voteSecret, `ip:${ctx.ip || 'unknown'}`);

export async function guard(ctx: Ctx): Promise<void> {
  requireConfigured(ctx);
  if ((await ctx.store.countAttempts(callerKey(ctx), windowId())) >= MAX_FAILED_ATTEMPTS) {
    throw new ApiError(429, 'Too many wrong attempts. Please wait a few minutes and try again.');
  }
}

/** Records a failed guess, then fails the request. */
export async function fail(ctx: Ctx, status: number, message: string): Promise<never> {
  await ctx.store.addAttempt(callerKey(ctx), windowId());
  throw new ApiError(status, message);
}

const UNKNOWN = "We couldn't find this number on the voters' list. Use the number you have in the church group chat, or ask the team to add you.";

async function numberFrom(ctx: Ctx, raw: unknown): Promise<string> {
  const phone = typeof raw === 'string' ? normalizePhone(raw) : null;
  if (!phone) return fail(ctx, 400, 'Please enter a valid phone number, for example 0901 234 5678.');
  return phone;
}

// ------------------------------------------------- public (no account, no sign-in)

export const publicAwards: Handler = async (ctx) =>
  ok({
    categories: AWARDS,
    window: votingWindow(ctx),
    opens: ctx.settings.votingOpens,
    closes: ctx.settings.votingCloses,
    // so the thank-you page can point voters to the business grant while it is open
    grant: {
      window: windowState(ctx.settings.grantOpens, ctx.settings.grantCloses, new Date()),
      opens: ctx.settings.grantOpens,
      closes: ctx.settings.grantCloses,
    },
  });

/** Is this number on the voters' list, and still unused? Reveals nothing else about the number. */
export const checkNumber: Handler = async (ctx) => {
  await guard(ctx);
  if (votingWindow(ctx) === 'closed') throw new ApiError(409, 'Voting has closed');
  const phone = await numberFrom(ctx, asBody(ctx.body()).phone);
  const voter = await ctx.store.getVoter(phone);
  if (!voter) return fail(ctx, 404, UNKNOWN);
  if (voter.votedAt) throw new ApiError(409, 'This number has already been used to vote. Thank you!');
  return ok({ ok: true, window: votingWindow(ctx) });
};

export const castVotes: Handler = async (ctx) => {
  await guard(ctx);
  const w = votingWindow(ctx);
  if (w === 'upcoming') throw new ApiError(409, 'Voting has not opened yet');
  if (w === 'closed') throw new ApiError(409, 'Voting has closed');

  const body = asBody(ctx.body());
  const phone = await numberFrom(ctx, body.phone);
  const choices = asBody(body.choices);
  const clean: Record<string, string> = {};
  for (const [categoryId, nomineeId] of Object.entries(choices)) {
    const category = AWARDS.find((c) => c.id === categoryId);
    if (!category) throw new ApiError(400, `Unknown award "${categoryId}"`);
    if (typeof nomineeId !== 'string' || !category.nominees.some((n) => n.id === nomineeId)) {
      throw new ApiError(400, `That is not a nominee for "${category.title}"`);
    }
    clean[categoryId] = nomineeId;
  }
  if (Object.keys(clean).length === 0) throw new ApiError(400, 'Choose at least one nominee before submitting');

  const result = await ctx.store.submitBallot(phone, hmac(ctx.settings.voteSecret, `phone:${phone}`), clean, now());
  if (result === 'unknown') return fail(ctx, 404, UNKNOWN);
  if (result === 'already-voted') throw new ApiError(409, 'This number has already been used to vote. Thank you!');
  return ok({ ok: true }, 201);
};

// -------------------------------------------------------------------- admin

const status = (v: Voter) => (v.votedAt ? ('voted' as const) : ('not-voted' as const));

export const adminAwards: Handler = async (ctx) => {
  requireAdmin(ctx);
  const [ballots, voters] = await Promise.all([ctx.store.listBallots(), ctx.store.listVoters()]);
  const results = AWARDS.map((c) => {
    const nominees = c.nominees.map((n) => ({ ...n, votes: ballots.filter((b) => b.choices[c.id] === n.id).length }));
    return { id: c.id, title: c.title, totalVotes: nominees.reduce((s, n) => s + n.votes, 0), nominees };
  });
  return ok({
    results,
    ballots: ballots.length,
    voters: { total: voters.length, voted: voters.filter((v) => v.votedAt).length },
  });
};

export const adminListVoters: Handler = async (ctx) => {
  requireAdmin(ctx);
  const voters = await ctx.store.listVoters();
  return ok({ voters: voters.map((v) => ({ phone: v.phone, name: v.name, status: status(v), votedAt: v.votedAt ?? null })) });
};

/** Accepts a pasted list: one person per line, a phone number with an optional name, in any common format. */
export function parseVoterLines(text: string): { voters: { phone: string; name: string }[]; invalid: string[] } {
  const seen = new Set<string>();
  const voters: { phone: string; name: string }[] = [];
  const invalid: string[] = [];
  for (const line of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const found = line.match(/\+?\d[\d\s\-().]{8,}\d/);
    const phone = found ? normalizePhone(found[0]) : null;
    if (!phone) {
      invalid.push(line.slice(0, 80));
      continue;
    }
    if (seen.has(phone)) continue; // the same number twice in one paste
    seen.add(phone);
    const name = line.replace(found![0], ' ').replace(/[,;\t"|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
    voters.push({ phone, name });
  }
  return { voters, invalid };
}

export const adminImportVoters: Handler = async (ctx) => {
  requireAdmin(ctx);
  const text = asBody(ctx.body()).text;
  if (typeof text !== 'string' || !text.trim()) throw new ApiError(400, 'Paste at least one phone number');
  if (text.split(/\r?\n/).length > MAX_IMPORT_LINES) throw new ApiError(400, `Import at most ${MAX_IMPORT_LINES} lines at a time`);
  const { voters, invalid } = parseVoterLines(text);
  const { added, existing } = await ctx.store.importVoters(voters);
  return ok({ added, alreadyOnList: existing, invalid: invalid.slice(0, 20), invalidCount: invalid.length });
};

async function requireVoter(ctx: Ctx): Promise<Voter> {
  const phone = normalizePhone(ctx.params.phone ?? '');
  const voter = phone ? await ctx.store.getVoter(phone) : null;
  if (!voter) throw new ApiError(404, "That number is not on the voters' list");
  return voter;
}

/** void = cancel a cast ballot so that number can vote again (the ballot is found by the number's keyed hash). */
export const adminVoterAction: Handler = async (ctx) => {
  requireAdmin(ctx);
  requireConfigured(ctx);
  const voter = await requireVoter(ctx);
  if (asBody(ctx.body()).action !== 'void') throw new ApiError(400, '"action" must be void');
  if (!(await ctx.store.voidBallot(voter.phone, hmac(ctx.settings.voteSecret, `phone:${voter.phone}`)))) {
    throw new ApiError(409, 'This number has not voted');
  }
  return ok({ voter: { phone: voter.phone, status: status((await ctx.store.getVoter(voter.phone))!) } });
};

export const adminDeleteVoter: Handler = async (ctx) => {
  requireAdmin(ctx);
  const voter = await requireVoter(ctx);
  if (voter.votedAt) throw new ApiError(409, 'This number has already voted. Void the ballot first.');
  await ctx.store.deleteVoter(voter.phone);
  return { status: 204 };
};
