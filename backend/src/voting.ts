import { now, ok, requireAdmin, windowState, type Ctx, type Handler } from './core.js';
import { AWARDS } from './awards.js';
import { maskPhone, normalizePhone } from './phone.js';
import type { Voter } from './types.js';
import { ApiError, asBody } from './validate.js';

const MAX_IMPORT_LINES = 2000;

const votingWindow = (ctx: Ctx) => windowState(ctx.settings.votingOpens, ctx.settings.votingCloses, new Date());

type VoterState = 'unverified' | 'verified' | 'voted';

async function stateOf(ctx: Ctx): Promise<{ state: VoterState; phone: string | null }> {
  const phone = await ctx.store.getVoterLink(ctx.userId);
  if (!phone) return { state: 'unverified', phone: null };
  const voter = await ctx.store.getVoter(phone);
  // The list entry may have been removed or released by an administrator since.
  if (!voter || voter.claimedBy !== ctx.userId) return { state: 'unverified', phone: null };
  return { state: voter.votedAt ? 'voted' : 'verified', phone };
}

// ------------------------------------------------------------------- members

export const awardsInfo: Handler = async (ctx) => {
  const { state, phone } = await stateOf(ctx);
  return ok({
    categories: AWARDS,
    window: votingWindow(ctx),
    opens: ctx.settings.votingOpens,
    closes: ctx.settings.votingCloses,
    state,
    phone: phone ? maskPhone(phone) : null,
  });
};

/**
 * Checks a phone number against the voters' list (the church group chat) and ties it to this account.
 * The number can then only ever be used by this account, and only once.
 */
export const verifyVoter: Handler = async (ctx) => {
  if (votingWindow(ctx) === 'closed') throw new ApiError(409, 'Voting has closed');
  const raw = asBody(ctx.body()).phone;
  const phone = typeof raw === 'string' ? normalizePhone(raw) : null;
  if (!phone) throw new ApiError(400, 'Please enter a valid phone number, for example 0901 234 5678.');

  const result = await ctx.store.claimVoter(ctx.userId, { name: ctx.ownerName, email: ctx.email }, phone);
  if (result === 'unknown') {
    throw new ApiError(404, "We couldn't find this number on the voters' list. Use the number you have in the church group chat, or ask the team to add you.");
  }
  if (result === 'taken') {
    throw new ApiError(409, "This number has already been used by another account. If that wasn't you, please contact the team.");
  }
  if (result === 'linked-elsewhere') {
    throw new ApiError(409, 'Your account is already verified with a different number.');
  }
  const { state } = await stateOf(ctx);
  return ok({ state, phone: maskPhone(phone) });
};

export const castVotes: Handler = async (ctx) => {
  const w = votingWindow(ctx);
  if (w === 'upcoming') throw new ApiError(409, 'Voting has not opened yet');
  if (w === 'closed') throw new ApiError(409, 'Voting has closed');

  const choices = asBody(asBody(ctx.body()).choices);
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

  const result = await ctx.store.submitBallot({ userId: ctx.userId, choices: clean, submittedAt: now() });
  if (result === 'not-verified') throw new ApiError(403, "Please verify your phone number first.");
  if (result === 'already-voted') throw new ApiError(409, 'Your votes have already been submitted. Thank you!');
  return ok({ state: 'voted' as const }, 201);
};

// -------------------------------------------------------------------- admin

const status = (v: Voter) => (v.votedAt ? ('voted' as const) : v.claimedBy ? ('verified' as const) : ('not-verified' as const));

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
    voters: {
      total: voters.length,
      verified: voters.filter((v) => status(v) !== 'not-verified').length,
      voted: voters.filter((v) => v.votedAt).length,
    },
  });
};

export const adminListVoters: Handler = async (ctx) => {
  requireAdmin(ctx);
  const voters = await ctx.store.listVoters();
  return ok({
    voters: voters.map((v) => ({
      phone: v.phone,
      name: v.name,
      status: status(v),
      claimedName: v.claimedName ?? null,
      claimedEmail: v.claimedEmail ?? null,
      claimedAt: v.claimedAt ?? null,
      votedAt: v.votedAt ?? null,
    })),
  });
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
  if (!voter) throw new ApiError(404, 'That number is not on the voters\' list');
  return voter;
}

/** release = free a verified number that has not voted (e.g. someone used the wrong account); void = cancel a cast ballot. */
export const adminVoterAction: Handler = async (ctx) => {
  requireAdmin(ctx);
  const voter = await requireVoter(ctx);
  const action = asBody(ctx.body()).action;
  if (action === 'release') {
    if (!(await ctx.store.releaseVoter(voter.phone))) throw new ApiError(409, 'This number has already voted. Void the ballot first.');
  } else if (action === 'void') {
    if (!(await ctx.store.voidBallot(voter.phone))) throw new ApiError(409, 'This number has not voted');
  } else {
    throw new ApiError(400, '"action" must be release or void');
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
