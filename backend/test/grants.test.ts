import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { beforeEach, describe, expect, it } from 'vitest';
import { createMemoryStore } from '../dev/memoryStore.js';
import type { Settings } from '../src/core.js';
import type { Files } from '../src/files.js';
import { handle } from '../src/handler.js';
import { quickScore } from '../src/quickscore.js';
import type { Store } from '../src/store.js';

const OPEN: Settings = {
  adminEmails: ['boss@example.org', 'second@example.org'],
  grantOpens: null,
  grantCloses: null,
  votingOpens: null,
  votingCloses: null,
  voteSecret: 'test-secret',
  remindersConfigured: false,
};

let store: Store;
let uploaded: Set<string>;
let files: Files;

beforeEach(() => {
  store = createMemoryStore();
  uploaded = new Set();
  files = {
    async createUpload({ key, maxBytes }) {
      return { url: 'https://uploads.test/', fields: { key, max: String(maxBytes) } };
    },
    async createDownload(key, name) {
      return `https://uploads.test/get/${key}?name=${encodeURIComponent(name)}`;
    },
    async exists(key) {
      return uploaded.has(key);
    },
  };
});

interface Opts {
  user?: string;
  email?: string;
  verified?: boolean;
  body?: unknown;
  settings?: Partial<Settings>;
}

async function call(method: string, path: string, o: Opts = {}) {
  const user = o.user ?? 'applicant-1';
  const event = {
    rawPath: path,
    isBase64Encoded: false,
    body: o.body === undefined ? undefined : JSON.stringify(o.body),
    requestContext: {
      http: { method },
      authorizer: {
        jwt: {
          claims: {
            sub: user,
            name: o.email === 'boss@example.org' ? 'The Boss' : 'Ada Okafor',
            email: o.email ?? `${user}@example.org`,
            email_verified: o.verified === false ? 'false' : 'true',
          },
        },
      },
    },
  } as unknown as APIGatewayProxyEventV2;
  const r = await handle(event, store, { files, settings: { ...OPEN, ...o.settings } });
  return { status: r.statusCode as number, json: r.body ? JSON.parse(r.body as string) : undefined };
}

const boss = (method: string, path: string, body?: unknown, user = 'admin-1', email = 'boss@example.org') =>
  call(method, path, { user, email, body });

/** Uploads a file the way the browser does: ask for a ticket, then "POST" to S3 (simulated). */
async function upload(user = 'applicant-1', kind: 'proposal' | 'records' = 'proposal', name = 'My Proposal.pdf') {
  const t = await call('POST', '/grants/uploads', {
    user,
    body: { name, contentType: 'application/pdf', size: 120_000, kind },
  });
  expect(t.status).toBe(200);
  uploaded.add(t.json.key);
  return { key: t.json.key as string, name, size: 120_000, kind };
}

const complete = (file: unknown) => ({
  phone: '0803 000 0000',
  businessName: 'Ada’s Kitchen',
  sector: 'Catering',
  location: 'Ibadan',
  description: 'We cook and deliver meals for offices and events across the city.',
  yearsInBusiness: 3,
  customerCount: 140,
  customerNotes: 'Mostly repeat office customers',
  numbersNotes: 'The jobs would be a second tailor and a rider',
  teamSize: 5,
  monthlySales: 800_000,
  salesGrowthPct: 60,
  repeatCustomerPct: 55,
  capacityUsedPct: 75,
  recordKeeping: 'spreadsheet',
  registration: 'registered',
  bankAccount: 'yes',
  newJobs: 3,
  ownContribution: 100_000,
  capacity: 'We can serve 300 plates a day from our current kitchen.',
  progress: 'Customers doubled in the last 12 months.',
  expansion: 'Buy a second oven and rent a bigger kitchen.',
  fundUse: 'Equipment and three months of rent.',
  references: [
    { name: 'Mr Bello', contact: '0801 111 1111', relationship: 'Office customer' },
    { name: 'Mrs Eze', contact: 'eze@example.org', relationship: 'Event client' },
  ],
  videoUrl: 'https://youtu.be/abc123',
  moreVideos: [{ url: 'https://youtu.be/products', label: 'Our products' }],
  files: [file],
  confirmed: true,
  submit: true,
});

describe('application window', () => {
  it('is open when no dates are set, and reports who is an admin', async () => {
    const cfg = (await call('GET', '/grants/config')).json;
    expect(cfg).toMatchObject({ window: 'open', isAdmin: false, maxUploadMb: 25 });
    expect(cfg).not.toHaveProperty('minYears'); // the trading-history check is a reviewer matter, never advertised
    expect((await boss('GET', '/grants/config')).json.isAdmin).toBe(true);
  });

  it('refuses edits and uploads before it opens and after it closes', async () => {
    const closed = { grantCloses: '2020-01-01T00:00:00Z' };
    expect((await call('GET', '/grants/config', { settings: closed })).json.window).toBe('closed');
    expect((await call('PUT', '/grants/mine', { body: { businessName: 'x' }, settings: closed })).status).toBe(409);
    expect((await call('POST', '/grants/uploads', { settings: closed, body: { name: 'a.pdf', contentType: 'application/pdf', size: 5, kind: 'proposal' } })).status).toBe(409);

    const upcoming = { grantOpens: '2999-01-01T00:00:00Z' };
    expect((await call('GET', '/grants/config', { settings: upcoming })).json.window).toBe('upcoming');
    expect((await call('PUT', '/grants/mine', { body: { businessName: 'x' }, settings: upcoming })).status).toBe(409);
  });
});

describe('uploads', () => {
  it('only issues tickets for allowed types and sizes, scoped to the member', async () => {
    const good = await call('POST', '/grants/uploads', { body: { name: 'Books 2026.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', size: 1000, kind: 'records' } });
    expect(good.status).toBe(200);
    expect(good.json.key).toMatch(/^grants\/applicant-1\/.+-books-2026\.xlsx$/);
    expect(good.json.fields.max).toBe(String(25 * 1024 * 1024));

    const bad = (b: object) => call('POST', '/grants/uploads', { body: { name: 'a.pdf', contentType: 'application/pdf', size: 10, kind: 'proposal', ...b } });
    expect((await bad({ contentType: 'application/x-msdownload' })).status).toBe(400);
    expect((await bad({ size: 26 * 1024 * 1024 })).status).toBe(400);
    expect((await bad({ size: 0 })).status).toBe(400);
    expect((await bad({ kind: 'selfie' })).status).toBe(400);
    expect((await bad({ name: undefined })).status).toBe(400);
  });
});

describe('applying', () => {
  it('saves a draft piece by piece without submitting it', async () => {
    const a = await call('PUT', '/grants/mine', { body: { businessName: 'Ada’s Kitchen', yearsInBusiness: 3 } });
    expect(a.status).toBe(200);
    expect(a.json.application).toMatchObject({ status: 'draft', locked: false, businessName: 'Ada’s Kitchen', applicantName: 'Ada Okafor', submittedAt: null });
    const b = await call('PUT', '/grants/mine', { body: { sector: 'Catering' } });
    expect(b.json.application).toMatchObject({ businessName: 'Ada’s Kitchen', sector: 'Catering' });
    expect((await call('GET', '/grants/mine')).json.application.businessName).toBe('Ada’s Kitchen');
    // drafts are invisible to reviewers
    expect((await boss('GET', '/admin/grants')).json.grants).toHaveLength(0);
    expect((await boss('GET', '/admin/grants/applicant-1')).status).toBe(404);
  });

  it('lists everything still missing when submitting an incomplete application', async () => {
    const r = await call('PUT', '/grants/mine', { body: { businessName: 'Half done', submit: true } });
    expect(r.status).toBe(400);
    for (const word of ['phone number', 'main video', 'proposal document', 'customer references', 'years you have been', 'monthly sales', 'records', 'registered']) {
      expect(r.json.error).toContain(word);
    }
    expect(r.json.error).not.toContain('amount');
  });

  it('does not turn applicants away for being new: that is left to the reviewers', async () => {
    const file = await upload();
    const r = await call('PUT', '/grants/mine', { body: { ...complete(file), yearsInBusiness: 0.4 } });
    expect(r.status).toBe(200);
    expect(r.json.application.status).toBe('submitted');
    // the figure is simply there for the reviewers to weigh
    expect((await boss('GET', '/admin/grants')).json.grants[0].yearsInBusiness).toBe(0.4);
  });

  it('still needs the years figure itself', async () => {
    const file = await upload();
    const { yearsInBusiness: _omit, ...without } = complete(file);
    const r = await call('PUT', '/grants/mine', { body: without });
    expect(r.status).toBe(400);
    expect(r.json.error).toContain('years you have been');
  });

  it('takes a main video plus up to four extra ones, each a real web link', async () => {
    const file = await upload();
    const ok = await call('PUT', '/grants/mine', { body: { ...complete(file), moreVideos: [
      { url: 'https://youtu.be/p', label: 'Products' }, { url: 'https://drive.google.com/x', label: 'Location' },
      { url: '', label: 'ignored blank row' },
    ] } });
    expect(ok.status).toBe(200);
    expect(ok.json.application.moreVideos).toEqual([
      { url: 'https://youtu.be/p', label: 'Products' }, { url: 'https://drive.google.com/x', label: 'Location' },
    ]);
    const five = Array.from({ length: 5 }, (_, i) => ({ url: `https://youtu.be/${i}`, label: '' }));
    expect((await call('PUT', '/grants/mine', { body: { moreVideos: five } })).status).toBe(400);
    expect((await call('PUT', '/grants/mine', { body: { moreVideos: [{ url: 'javascript:alert(1)', label: '' }] } })).status).toBe(400);
    // reviewers see all of them
    const d = (await boss('GET', '/admin/grants/applicant-1')).json.application;
    expect(d.videoUrl).toBe('https://youtu.be/abc123');
    expect(d.moreVideos).toHaveLength(2);
  });

  it('submits a complete application, then keeps it editable until review starts', async () => {
    const file = await upload();
    const r = await call('PUT', '/grants/mine', { body: complete(file) });
    expect(r.status).toBe(200);
    expect(r.json.application).toMatchObject({ status: 'submitted', businessName: 'Ada’s Kitchen' });
    expect(r.json.application.submittedAt).toBeTruthy();
    const first = r.json.application.submittedAt;

    // edits while submitted must still be complete, and keep the original submission time
    expect((await call('PUT', '/grants/mine', { body: { description: 'short' } })).status).toBe(400);
    const edit = await call('PUT', '/grants/mine', { body: { customerCount: 150 } });
    expect(edit.json.application).toMatchObject({ customerCount: 150, status: 'submitted', submittedAt: first });

    // once a reviewer shortlists it, the applicant can no longer change it...
    await boss('PATCH', '/admin/grants/applicant-1', { status: 'shortlisted' });
    expect((await call('PUT', '/grants/mine', { body: { customerCount: 999 } })).status).toBe(409);
    // ...but is not told the decision: the member's view only ever says "submitted"
    const mine = (await call('GET', '/grants/mine')).json.application;
    expect(mine).toMatchObject({ status: 'submitted', locked: true });
    await boss('PATCH', '/admin/grants/applicant-1', { status: 'selected' });
    expect((await call('GET', '/grants/mine')).json.application.status).toBe('submitted');
    await boss('PATCH', '/admin/grants/applicant-1', { status: 'declined' });
    expect((await call('GET', '/grants/mine')).json.application.status).toBe('submitted');
    // reviewers still see the truth
    expect((await boss('GET', '/admin/grants')).json.grants[0].status).toBe('declined');
  });

  it('refuses attachments that never finished uploading, or that belong to someone else', async () => {
    const t = await call('POST', '/grants/uploads', { body: { name: 'p.pdf', contentType: 'application/pdf', size: 10, kind: 'proposal' } });
    const ghost = { key: t.json.key, name: 'p.pdf', size: 10, kind: 'proposal' };
    const notUploaded = await call('PUT', '/grants/mine', { body: complete(ghost) });
    expect(notUploaded.status).toBe(400);
    expect(notUploaded.json.error).toContain('did not finish uploading');

    const theirs = await upload('someone-else');
    const stolen = await call('PUT', '/grants/mine', { body: complete(theirs) });
    expect(stolen.status).toBe(400);
    expect(stolen.json.error).toContain('Unknown file');
  });

  it('keeps each member’s application private to them', async () => {
    await call('PUT', '/grants/mine', { user: 'a', body: { businessName: 'A Ltd' } });
    await call('PUT', '/grants/mine', { user: 'b', body: { businessName: 'B Ltd' } });
    expect((await call('GET', '/grants/mine', { user: 'a' })).json.application.businessName).toBe('A Ltd');
    expect((await call('GET', '/grants/mine', { user: 'b' })).json.application.businessName).toBe('B Ltd');
    expect((await call('GET', '/grants/mine', { user: 'c' })).json.application).toBeNull();
  });

  it('rejects malformed links and over-long text', async () => {
    expect((await call('PUT', '/grants/mine', { body: { videoUrl: 'javascript:alert(1)' } })).status).toBe(400);
    expect((await call('PUT', '/grants/mine', { body: { videoUrl: 'not a url' } })).status).toBe(400);
    expect((await call('PUT', '/grants/mine', { body: { description: 'x'.repeat(2001) } })).status).toBe(400);
  });
});

describe('administrator access', () => {
  it('locks everything admin-only to verified emails on the list', async () => {
    const stranger = (m: string, p: string, body?: unknown) => call(m, p, { user: 'x', body });
    expect((await stranger('GET', '/admin/grants')).status).toBe(403);
    expect((await stranger('GET', '/admin/grants/applicant-1')).status).toBe(403);
    expect((await stranger('PUT', '/admin/grants/applicant-1/review', {})).status).toBe(403);
    expect((await stranger('PATCH', '/admin/grants/applicant-1', { status: 'selected' })).status).toBe(403);

    // right address but not verified, or address merely similar
    expect((await call('GET', '/admin/grants', { user: 'y', email: 'boss@example.org', verified: false })).status).toBe(403);
    expect((await call('GET', '/admin/grants', { user: 'y', email: 'boss@example.org.evil.com' })).status).toBe(403);
    // case-insensitive match for the real thing
    expect((await call('GET', '/admin/grants', { user: 'z', email: 'BOSS@Example.org' })).status).toBe(200);
  });
});

describe('review and scoring', () => {
  async function submitted() {
    const file = await upload();
    await call('PUT', '/grants/mine', { body: complete(file) });
    return file;
  }
  const scores = (n: number) => ({ capacity: n, progress: n, expansion: n, customers: n, references: n });

  it('shows reviewers the application, short-lived file links and the running score', async () => {
    const file = await submitted();
    const detail = await boss('GET', '/admin/grants/applicant-1');
    expect(detail.status).toBe(200);
    expect(detail.json.application.businessName).toBe('Ada’s Kitchen');
    expect(detail.json.files[0].url).toContain(file.key);
    expect(detail.json.maxScore).toBe(50);
  });

  it('averages scores across reviewers, and each reviewer can revise their own', async () => {
    await submitted();
    expect((await boss('PUT', '/admin/grants/applicant-1/review', { scores: scores(8), notes: 'Strong' })).json.review.total).toBe(40);
    await boss('PUT', '/admin/grants/applicant-1/review', { scores: scores(6) }, 'admin-2', 'second@example.org');

    let list = (await boss('GET', '/admin/grants')).json;
    expect(list.grants[0]).toMatchObject({ businessName: 'Ada’s Kitchen', reviewCount: 2, averageScore: 35, myScore: 40, status: 'submitted' });

    await boss('PUT', '/admin/grants/applicant-1/review', { scores: scores(10) }); // revise, not duplicate
    list = (await boss('GET', '/admin/grants')).json;
    expect(list.grants[0]).toMatchObject({ reviewCount: 2, averageScore: 40, myScore: 50 });
    expect((await boss('GET', '/admin/grants/applicant-1')).json.myReview.notes).toBe('');
  });

  it('validates scores and status changes', async () => {
    await submitted();
    expect((await boss('PUT', '/admin/grants/applicant-1/review', { scores: { ...scores(5), capacity: 11 } })).status).toBe(400);
    expect((await boss('PUT', '/admin/grants/applicant-1/review', { scores: { capacity: 5 } })).status).toBe(400);
    expect((await boss('PATCH', '/admin/grants/applicant-1', { status: 'draft' })).status).toBe(400);
    expect((await boss('PATCH', '/admin/grants/applicant-1', { status: 'selected' })).json.application.status).toBe('selected');
    expect((await boss('GET', '/admin/grants')).json.grants[0].status).toBe('selected');
  });

  it('lets reviewers keep working after applications close', async () => {
    await submitted();
    const closed = { grantCloses: '2020-01-01T00:00:00Z' };
    const r = await call('PATCH', '/admin/grants/applicant-1', { user: 'admin-1', email: 'boss@example.org', body: { status: 'shortlisted' }, settings: closed });
    expect(r.status).toBe(200);
  });
});

describe('edit deadline for submitted applications', () => {
  const afterEdits = { grantEditsClose: '2020-01-01T00:00:00Z' }; // edits closed, applications still open
  it('freezes a submitted application after the edit deadline, but still accepts first submissions', async () => {
    const file = await upload();
    await call('PUT', '/grants/mine', { body: complete(file) });
    const edit = await call('PUT', '/grants/mine', { body: { description: 'A brand new description of the business.' }, settings: afterEdits });
    expect(edit.status).toBe(409);
    expect(edit.json.error).toMatch(/closed/i);
    expect((await call('POST', '/grants/uploads', { body: { name: 'x.pdf', contentType: 'application/pdf', size: 10, kind: 'records' }, settings: afterEdits })).status).toBe(409);
    // before the deadline it is editable; a different applicant (still a draft) can still submit after it
    expect((await call('PUT', '/grants/mine', { body: { description: 'A brand new description of the business.' }, settings: { grantEditsClose: '2999-01-01T00:00:00Z' } })).status).toBe(200);
    const late = await call('PUT', '/grants/mine', { user: 'applicant-2', email: 'two@example.org', body: { ...complete(await upload('applicant-2')), submit: true }, settings: afterEdits });
    expect(late.status, JSON.stringify(late.json)).toBe(200);
    expect(late.json.application.status).toBe('submitted');
  });
  it('reports the edit window in the config', async () => {
    const open = await call('GET', '/grants/config', { settings: { grantEditsClose: '2999-01-01T00:00:00Z' } });
    expect(open.json).toMatchObject({ editsOpen: true, editsCloses: '2999-01-01T00:00:00Z' });
    expect((await call('GET', '/grants/config', { settings: afterEdits })).json.editsOpen).toBe(false);
  });
});

describe('grant tiers (100k / 70k / 50k)', () => {
  async function submittedApp() {
    const file = await upload();
    await call('PUT', '/grants/mine', { body: complete(file) });
  }

  it('lets the panel assign a tier, keeps it hidden from the applicant, and validates it', async () => {
    await submittedApp();
    const r = await boss('PATCH', '/admin/grants/applicant-1', { tier: 70000 });
    expect(r.status).toBe(200);
    expect(r.json.application).toMatchObject({ tier: 70000, status: 'submitted' }); // tier alone leaves the decision untouched
    expect((await boss('GET', '/admin/grants')).json.grants[0].tier).toBe(70000);

    const both = await boss('PATCH', '/admin/grants/applicant-1', { status: 'selected', tier: 100000 });
    expect(both.json.application).toMatchObject({ status: 'selected', tier: 100000 });
    expect((await boss('PATCH', '/admin/grants/applicant-1', { tier: null })).json.application.tier).toBeNull();

    expect((await boss('PATCH', '/admin/grants/applicant-1', { tier: 90000 })).status).toBe(400);
    expect((await boss('PATCH', '/admin/grants/applicant-1', {})).status).toBe(400);

    await boss('PATCH', '/admin/grants/applicant-1', { tier: 50000 });
    const mine = (await call('GET', '/grants/mine')).json.application;
    expect(mine).not.toHaveProperty('tier');
    expect(JSON.stringify(mine)).not.toContain('"tier"');
  });
});

describe('measurable answers and the quick score', () => {
  async function submitted(over: object = {}) {
    const file = await upload();
    const r = await call('PUT', '/grants/mine', { body: { ...complete(file), ...over } });
    expect(r.status).toBe(200);
  }

  it('is worked out from the numbers, with a breakdown for reviewers', async () => {
    await submitted();
    const d = (await boss('GET', '/admin/grants/applicant-1')).json;
    // years 3 -> 13, growth 60% -> 12, 140 customers -> 8, 55% repeat -> 7, 75% capacity -> 8,
    // spreadsheet -> 8, 3 jobs -> 7, team of 5 -> 5, registered -> 5, bank account -> 5, own money -> 5
    expect(d.quick.total).toBe(83);
    expect(d.quick.max).toBe(100);
    expect(d.quick.parts).toHaveLength(11);
    expect(d.quick.parts.reduce((n: number, p: { max: number }) => n + p.max, 0)).toBe(100);
    expect(d.quick.parts.find((p: { key: string }) => p.key === 'growth')).toMatchObject({ points: 12, detail: '+60%' });
    expect((await boss('GET', '/admin/grants')).json.grants[0].quickScore).toBe(83);
  });

  it('gives the best possible answers exactly 100, and rewards completeness', async () => {
    expect(quickScore({
      yearsInBusiness: 6, salesGrowthPct: 150, customerCount: 500, repeatCustomerPct: 90, capacityUsedPct: 95,
      recordKeeping: 'software', newJobs: 8, teamSize: 12, registration: 'registered', bankAccount: 'yes', ownContribution: 1,
    }).total).toBe(100);
    expect(quickScore({}).total).toBe(0); // an old record with none of the new fields must not crash
    const base = { yearsInBusiness: 3, customerCount: 140 };
    expect(quickScore({ ...base, bankAccount: 'yes' }).total).toBeGreaterThan(quickScore(base).total);
  });

  it('treats shrinking sales as zero growth points, not an error', async () => {
    await submitted({ salesGrowthPct: -20 });
    const d = (await boss('GET', '/admin/grants/applicant-1')).json;
    expect(d.quick.parts.find((p: { key: string }) => p.key === 'growth')).toMatchObject({ points: 0, detail: '-20%' });
  });

  it('only needs the core numbers to submit; the rest are optional', async () => {
    const file = await upload();
    const { repeatCustomerPct: _a, capacityUsedPct: _b, bankAccount: _c, newJobs: _d, ownContribution: _e, ...core } = complete(file);
    const r = await call('PUT', '/grants/mine', { body: core });
    expect(r.status).toBe(200);
    expect((await boss('GET', '/admin/grants/applicant-1')).json.quick.total).toBe(13 + 12 + 8 + 8 + 5 + 5);
  });

  it('rejects impossible values', async () => {
    const bad = (b: object) => call('PUT', '/grants/mine', { body: b });
    expect((await bad({ repeatCustomerPct: 150 })).status).toBe(400);
    expect((await bad({ capacityUsedPct: -5 })).status).toBe(400);
    expect((await bad({ salesGrowthPct: -250 })).status).toBe(400);
    expect((await bad({ recordKeeping: 'abacus' })).status).toBe(400);
    expect((await bad({ registration: 'maybe' })).status).toBe(400);
    expect((await bad({ newJobs: 1.5 })).status).toBe(400);
    expect((await bad({ monthlySales: -1 })).status).toBe(400);
  });

  it('is never shown to the applicant', async () => {
    await submitted();
    const mine = (await call('GET', '/grants/mine')).json.application;
    for (const key of ['quick', 'quickScore', 'parts', 'tier']) expect(mine).not.toHaveProperty(key);
    expect(JSON.stringify(mine)).not.toMatch(/quick|"parts"/);
  });
});

