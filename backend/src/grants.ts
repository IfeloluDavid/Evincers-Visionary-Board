import { createHash } from 'node:crypto';
import { newId, now, ok, requireAdmin, windowState, type Ctx, type Handler, type Settings } from './core.js';
import { UPLOAD_RULES } from './files.js';
import { quickScore } from './quickscore.js';
import {
  GRANT_CRITERIA,
  GRANT_TIERS,
  RECORD_KEEPING,
  REGISTRATION,
  YES_NO,
  type GrantApplication,
  type GrantCriterion,
  type GrantFile,
  type GrantReference,
  type GrantReview,
  type GrantStatus,
  type GrantTier,
  type GrantVideo,
} from './types.js';
import { ApiError, asBody } from './validate.js';

const MAX_FILES = 6;
const MAX_MORE_VIDEOS = 4;
const MAX_REFERENCES = 3;

export type GrantWindow = 'upcoming' | 'open' | 'closed';

export function grantWindow(settings: Settings, at: Date): GrantWindow {
  return windowState(settings.grantOpens, settings.grantCloses, at);
}

function requireOpen(ctx: Ctx): void {
  const w = grantWindow(ctx.settings, new Date());
  if (w === 'upcoming') throw new ApiError(409, 'Grant applications have not opened yet');
  if (w === 'closed') throw new ApiError(409, 'Grant applications are now closed');
}

/** Whether applicants may still change an application they have already submitted. */
export function submittedEditsOpen(settings: Settings, at: Date): boolean {
  return !settings.grantEditsClose || at <= new Date(settings.grantEditsClose);
}

const EDITS_CLOSED = 'Changes to submitted applications have closed, so the panel can review one final version';

// ------------------------------------------------------------------ parsing

type Body = Record<string, unknown>;

function str(b: Body, key: string, max: number): string | undefined {
  const v = b[key];
  if (v === undefined) return undefined;
  if (typeof v !== 'string') throw new ApiError(400, `"${key}" must be text`);
  const t = v.trim();
  if (t.length > max) throw new ApiError(400, `"${key}" must be at most ${max} characters`);
  return t;
}

function num(b: Body, key: string, min: number, max: number, int = false): number | null | undefined {
  const v = b[key];
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) {
    throw new ApiError(400, `"${key}" must be a ${int ? 'whole ' : ''}number between ${min} and ${max}`);
  }
  return n;
}

function choice<T extends string>(b: Body, key: string, allowed: readonly T[]): T | null | undefined {
  const v = b[key];
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  if (typeof v !== 'string' || !(allowed as readonly string[]).includes(v)) {
    throw new ApiError(400, `"${key}" must be one of: ${allowed.join(', ')}`);
  }
  return v as T;
}

function parseReferences(v: unknown): GrantReference[] {
  if (!Array.isArray(v) || v.length > MAX_REFERENCES) throw new ApiError(400, `Give at most ${MAX_REFERENCES} references`);
  return v
    .map((r) => {
      const o = asBody(r);
      return {
        name: str(o, 'name', 80) ?? '',
        contact: str(o, 'contact', 80) ?? '',
        relationship: str(o, 'relationship', 80) ?? '',
      };
    })
    .filter((r) => r.name || r.contact || r.relationship);
}

function parseFiles(v: unknown, userId: string): GrantFile[] {
  if (!Array.isArray(v) || v.length > MAX_FILES) throw new ApiError(400, `Attach at most ${MAX_FILES} files`);
  return v.map((f) => {
    const o = asBody(f);
    const key = typeof o.key === 'string' ? o.key : '';
    // A member may only attach files that were uploaded for their own application.
    if (!key.startsWith(`grants/${userId}/`)) throw new ApiError(400, 'Unknown file attachment');
    if (o.kind !== 'proposal' && o.kind !== 'records') throw new ApiError(400, 'File kind must be proposal or records');
    const size = typeof o.size === 'number' && Number.isInteger(o.size) && o.size >= 0 ? o.size : 0;
    return { key, name: (str(o, 'name', 200) ?? 'file').trim() || 'file', size, kind: o.kind };
  });
}

function checkedUrl(v: string): string {
  try {
    const u = new URL(v);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error();
    return u.toString();
  } catch {
    throw new ApiError(400, 'Video links must be web addresses, e.g. https://youtu.be/…');
  }
}

function parseUrl(b: Body, key: string): string | undefined {
  const v = str(b, key, 500);
  return v ? checkedUrl(v) : v;
}

function parseMoreVideos(v: unknown): GrantVideo[] {
  if (!Array.isArray(v) || v.length > MAX_MORE_VIDEOS) throw new ApiError(400, `Add at most ${MAX_MORE_VIDEOS} extra videos`);
  return v
    .map((r) => {
      const o = asBody(r);
      return { url: str(o, 'url', 500) ?? '', label: str(o, 'label', 60) ?? '' };
    })
    .filter((r) => r.url)
    .map((r) => ({ ...r, url: checkedUrl(r.url) }));
}

/** Only the fields present in the request are changed, so a draft can be saved piece by piece. */
export function parseGrantPatch(b: Body, userId: string): Partial<GrantApplication> {
  const patch: Partial<GrantApplication> = {};
  const set = <K extends keyof GrantApplication>(k: K, v: GrantApplication[K] | undefined) => {
    if (v !== undefined) patch[k] = v;
  };
  set('phone', str(b, 'phone', 30));
  set('businessName', str(b, 'businessName', 120));
  set('sector', str(b, 'sector', 80));
  set('location', str(b, 'location', 120));
  set('description', str(b, 'description', 2000));
  set('yearsInBusiness', num(b, 'yearsInBusiness', 0, 100));
  set('customerCount', num(b, 'customerCount', 0, 100_000_000, true));
  set('customerNotes', str(b, 'customerNotes', 1000));
  set('numbersNotes', str(b, 'numbersNotes', 1500));
  set('teamSize', num(b, 'teamSize', 0, 100_000, true));
  set('monthlySales', num(b, 'monthlySales', 0, 1e12));
  set('salesGrowthPct', num(b, 'salesGrowthPct', -100, 10_000));
  set('repeatCustomerPct', num(b, 'repeatCustomerPct', 0, 100));
  set('capacityUsedPct', num(b, 'capacityUsedPct', 0, 100));
  set('recordKeeping', choice(b, 'recordKeeping', RECORD_KEEPING));
  set('registration', choice(b, 'registration', REGISTRATION));
  set('bankAccount', choice(b, 'bankAccount', YES_NO));
  set('newJobs', num(b, 'newJobs', 0, 10_000, true));
  set('ownContribution', num(b, 'ownContribution', 0, 1e12));
  set('capacity', str(b, 'capacity', 2000));
  set('progress', str(b, 'progress', 2000));
  set('expansion', str(b, 'expansion', 2000));
  set('fundUse', str(b, 'fundUse', 1500));
  set('videoUrl', parseUrl(b, 'videoUrl'));
  if (b.moreVideos !== undefined) patch.moreVideos = parseMoreVideos(b.moreVideos);
  if (b.references !== undefined) patch.references = parseReferences(b.references);
  if (b.files !== undefined) patch.files = parseFiles(b.files, userId);
  if (b.confirmed !== undefined) {
    if (typeof b.confirmed !== 'boolean') throw new ApiError(400, '"confirmed" must be true or false');
    patch.confirmed = b.confirmed;
  }
  return patch;
}

/** What must be true before an application can be submitted. Returns human-readable problems. */
export function submissionProblems(a: GrantApplication): string[] {
  const p: string[] = [];
  const need = (ok: boolean, msg: string) => ok || p.push(msg);
  need(!!a.businessName, 'business name');
  need(!!a.phone, 'phone number');
  need(a.description.length >= 20, 'a description of the business (at least a sentence or two)');
  // Whether the business has been trading long enough is judged by the reviewers, not enforced here.
  need(a.yearsInBusiness !== null, 'how many years you have been in this business');
  need(a.customerCount !== null && a.customerCount >= 1, 'your current number of customers');
  need(a.monthlySales != null, 'your average monthly sales');
  need(a.salesGrowthPct != null, 'how your monthly sales have changed over the last 12 months');
  need(!!a.recordKeeping, 'how you keep your business records');
  need(!!a.registration, 'whether your business is registered');
  need(!!a.capacity, 'a description of your capacity');
  need(!!a.progress, 'your progress in the current business');
  need(!!a.expansion, 'your expansion plans');
  need(!!a.fundUse, 'what the funds would be used for');
  need(
    a.references.filter((r) => r.name && r.contact).length >= 2,
    'at least two customer references (name and phone or email) we can contact',
  );
  need(!!a.videoUrl, 'a link to your main video (you speaking to the camera about your business)');
  need(a.files.some((f) => f.kind === 'proposal'), 'your proposal document');
  need(a.confirmed, 'the confirmation that the information is true');
  return p;
}

// ------------------------------------------------------------ member handlers

const blank = (ctx: Ctx): GrantApplication => {
  const t = now();
  return {
    userId: ctx.userId,
    applicantName: ctx.ownerName,
    email: ctx.email,
    phone: '',
    businessName: '',
    sector: '',
    location: '',
    description: '',
    yearsInBusiness: null,
    customerCount: null,
    customerNotes: '',
    numbersNotes: '',
    teamSize: null,
    monthlySales: null,
    salesGrowthPct: null,
    repeatCustomerPct: null,
    capacityUsedPct: null,
    recordKeeping: null,
    registration: null,
    bankAccount: null,
    newJobs: null,
    ownContribution: null,
    capacity: '',
    progress: '',
    expansion: '',
    fundUse: '',
    references: [],
    videoUrl: '',
    moreVideos: [],
    files: [],
    confirmed: false,
    status: 'draft',
    tier: null,
    createdAt: t,
    updatedAt: t,
    submittedAt: null,
  };
};

export const grantConfig: Handler = async (ctx) => {
  const labels = [...new Set(Object.values(UPLOAD_RULES.types))];
  return ok({
    window: grantWindow(ctx.settings, new Date()),
    opens: ctx.settings.grantOpens,
    closes: ctx.settings.grantCloses,
    editsCloses: ctx.settings.grantEditsClose ?? null,
    editsOpen: submittedEditsOpen(ctx.settings, new Date()),
    maxUploadMb: UPLOAD_RULES.maxBytes / 1024 / 1024,
    allowedTypes: labels,
    isAdmin: ctx.isAdmin,
  });
};

/** A short code the applicant can quote in any enquiry, e.g. EVG-7K3QX. Derived from their id, so nothing extra is stored. */
export function grantReference(userId: string): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O/1/I/L
  const h = createHash('sha256').update('grant:' + userId).digest();
  let out = '';
  for (let i = 0; i < 5; i++) out += alphabet[h[i]! % alphabet.length];
  return 'EVG-' + out;
}

/**
 * What the applicant is allowed to see. Reviewers' decisions (shortlisted / selected / declined) stay hidden until
 * the church announces them, so every submitted application simply reads "submitted"; `locked` tells the form
 * whether it can still be edited.
 */
export function memberView(app: GrantApplication) {
  const { tier: _hidden, ...visible } = app;
  const locked = app.status !== 'draft' && app.status !== 'submitted';
  return {
    ...visible,
    // applications saved before extra videos existed have no list
    moreVideos: app.moreVideos ?? [],
    status: app.status === 'draft' ? ('draft' as const) : ('submitted' as const),
    reference: app.status === 'draft' ? null : grantReference(app.userId),
    locked,
  };
}

export const getMyGrant: Handler = async (ctx) => {
  const app = await ctx.store.getGrant(ctx.userId);
  return ok({ application: app ? memberView(app) : null });
};

export const saveMyGrant: Handler = async (ctx) => {
  requireOpen(ctx);
  const existing = await ctx.store.getGrant(ctx.userId);
  if (existing && existing.status !== 'draft' && existing.status !== 'submitted') {
    throw new ApiError(409, 'Your application is already being reviewed and can no longer be edited');
  }
  if (existing?.status === 'submitted' && !submittedEditsOpen(ctx.settings, new Date())) throw new ApiError(409, EDITS_CLOSED);
  const body = asBody(ctx.body());
  const submit = body.submit === true;
  const merged: GrantApplication = {
    ...blank(ctx),
    ...(existing ?? {}),
    ...parseGrantPatch(body, ctx.userId),
    applicantName: ctx.ownerName,
    email: ctx.email,
    updatedAt: now(),
  };

  // Once submitted, every later save must still be a complete application.
  if (submit || existing?.status === 'submitted') {
    const problems = submissionProblems(merged);
    for (const f of merged.files) {
      if (!(await ctx.files.exists(f.key))) problems.push(`the file “${f.name}” did not finish uploading`);
    }
    if (problems.length) throw new ApiError(400, `Before submitting, please add: ${problems.join('; ')}.`);
    merged.status = 'submitted';
    merged.submittedAt = existing?.submittedAt ?? now();
  }
  await ctx.store.putGrant(merged);
  return ok({ application: memberView(merged) });
};

export const createGrantUpload: Handler = async (ctx) => {
  requireOpen(ctx);
  const current = await ctx.store.getGrant(ctx.userId);
  if (current?.status === 'submitted' && !submittedEditsOpen(ctx.settings, new Date())) throw new ApiError(409, EDITS_CLOSED);
  const b = asBody(ctx.body());
  const name = str(b, 'name', 200);
  if (!name) throw new ApiError(400, '"name" is required');
  const contentType = typeof b.contentType === 'string' ? b.contentType : '';
  if (!(contentType in UPLOAD_RULES.types)) {
    throw new ApiError(400, 'Please upload a PDF, Word, Excel, CSV or image file');
  }
  const size = typeof b.size === 'number' ? b.size : 0;
  if (!Number.isInteger(size) || size < 1 || size > UPLOAD_RULES.maxBytes) {
    throw new ApiError(400, `Files must be smaller than ${UPLOAD_RULES.maxBytes / 1024 / 1024} MB`);
  }
  if (b.kind !== 'proposal' && b.kind !== 'records') throw new ApiError(400, 'File kind must be proposal or records');

  const safe = name.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'file';
  const key = `grants/${ctx.userId}/${newId()}-${safe}`;
  const ticket = await ctx.files.createUpload({ key, contentType, maxBytes: UPLOAD_RULES.maxBytes });
  return ok({ key, name, size, kind: b.kind, contentType, ...ticket });
};

// ------------------------------------------------------------- admin handlers

const total = (scores: Record<GrantCriterion, number>) => GRANT_CRITERIA.reduce((n, c) => n + scores[c], 0);
const average = (reviews: GrantReview[]) =>
  reviews.length ? Math.round((reviews.reduce((n, r) => n + total(r.scores), 0) / reviews.length) * 10) / 10 : null;

export const adminListGrants: Handler = async (ctx) => {
  requireAdmin(ctx);
  const apps = await ctx.store.listSubmittedGrants();
  const grants = await Promise.all(
    apps.map(async (a) => {
      const reviews = await ctx.store.listGrantReviews(a.userId);
      return {
        userId: a.userId,
        reference: grantReference(a.userId),
        businessName: a.businessName,
        applicantName: a.applicantName,
        email: a.email,
        phone: a.phone,
        sector: a.sector,
        location: a.location,
        yearsInBusiness: a.yearsInBusiness,
        customerCount: a.customerCount,
        status: a.status,
        tier: a.tier ?? null,
        quickScore: quickScore(a).total,
        submittedAt: a.submittedAt,
        reviewCount: reviews.length,
        averageScore: average(reviews),
        myScore: (() => {
          const mine = reviews.find((r) => r.reviewerId === ctx.userId);
          return mine ? total(mine.scores) : null;
        })(),
      };
    }),
  );
  return ok({ grants, maxScore: GRANT_CRITERIA.length * 10 });
};

async function requireSubmitted(ctx: Ctx): Promise<GrantApplication> {
  const app = await ctx.store.getGrant(ctx.params.userId!);
  if (!app || app.status === 'draft') throw new ApiError(404, 'Application not found');
  return app;
}

export const adminGetGrant: Handler = async (ctx) => {
  requireAdmin(ctx);
  const application = await requireSubmitted(ctx);
  const reviews = await ctx.store.listGrantReviews(application.userId);
  const files = await Promise.all(
    application.files.map(async (f) => ({ ...f, url: await ctx.files.createDownload(f.key, f.name) })),
  );
  return ok({
    application: { ...application, reference: grantReference(application.userId), moreVideos: application.moreVideos ?? [], tier: application.tier ?? null },
    files,
    quick: quickScore(application),
    reviews: reviews.map((r) => ({ ...r, total: total(r.scores) })),
    myReview: reviews.find((r) => r.reviewerId === ctx.userId) ?? null,
    averageScore: average(reviews),
    maxScore: GRANT_CRITERIA.length * 10,
  });
};

export const adminReviewGrant: Handler = async (ctx) => {
  requireAdmin(ctx);
  const application = await requireSubmitted(ctx);
  const b = asBody(ctx.body());
  const s = asBody(b.scores);
  const scores = {} as Record<GrantCriterion, number>;
  for (const c of GRANT_CRITERIA) {
    const v = s[c];
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 10) {
      throw new ApiError(400, `Score for "${c}" must be a whole number from 0 to 10`);
    }
    scores[c] = v;
  }
  const review: GrantReview = {
    applicantId: application.userId,
    reviewerId: ctx.userId,
    reviewerEmail: ctx.email,
    scores,
    notes: str(b, 'notes', 1000) ?? '',
    updatedAt: now(),
  };
  await ctx.store.putGrantReview(review);
  return ok({ review: { ...review, total: total(scores) } });
};

const REVIEWABLE: GrantStatus[] = ['submitted', 'shortlisted', 'selected', 'declined'];

/** Set the decision and/or the tier (100k / 70k / 50k). Both stay hidden from the applicant. */
export const adminSetGrantStatus: Handler = async (ctx) => {
  requireAdmin(ctx);
  const application = await requireSubmitted(ctx);
  const b = asBody(ctx.body());
  const updated = { ...application, updatedAt: now() };

  if (b.status !== undefined) {
    if (typeof b.status !== 'string' || !(REVIEWABLE as string[]).includes(b.status)) {
      throw new ApiError(400, `"status" must be one of: ${REVIEWABLE.join(', ')}`);
    }
    updated.status = b.status as GrantStatus;
  }
  if (b.tier !== undefined) {
    if (b.tier !== null && !(GRANT_TIERS as readonly unknown[]).includes(b.tier)) {
      throw new ApiError(400, `"tier" must be one of: ${GRANT_TIERS.join(', ')}, or null`);
    }
    updated.tier = b.tier as GrantTier | null;
  }
  if (b.status === undefined && b.tier === undefined) throw new ApiError(400, 'Nothing to change');
  await ctx.store.putGrant(updated);
  return ok({ application: updated });
};
