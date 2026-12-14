import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { createMemoryStore } from '../dev/memoryStore.js';
import { AWARDS } from '../src/awards.js';
import type { Settings } from '../src/core.js';
import { handle } from '../src/handler.js';
import { normalizePhone } from '../src/phone.js';
import type { Store } from '../src/store.js';
import { parseVoterLines } from '../src/voting.js';

const BASE: Settings = {
  adminEmails: ['boss@example.org'],
  grantOpens: null,
  grantCloses: null,
  votingOpens: null,
  votingCloses: null,
  voteSecret: 'test-secret',
  remindersConfigured: false,
};

let store: Store;
beforeEach(() => {
  store = createMemoryStore();
});

interface Opts {
  body?: unknown;
  settings?: Partial<Settings>;
  ip?: string;
  /** 'anon' = no sign-in at all */
  who?: 'anon' | 'admin' | 'member';
}

async function call(method: string, path: string, o: Opts = {}) {
  const who = o.who ?? 'anon';
  const claims =
    who === 'admin'
      ? { sub: 'admin', name: 'Boss', email: 'boss@example.org', email_verified: 'true' }
      : who === 'member'
        ? { sub: 'member', name: 'Member', email: 'member@example.org', email_verified: 'true' }
        : undefined;
  const event = {
    rawPath: path,
    isBase64Encoded: false,
    body: o.body === undefined ? undefined : JSON.stringify(o.body),
    requestContext: {
      http: { method, sourceIp: o.ip ?? '203.0.113.7' },
      authorizer: claims ? { jwt: { claims } } : undefined,
    },
  } as unknown as APIGatewayProxyEventV2;
  const r = await handle(event, store, { settings: { ...BASE, ...o.settings } });
  return { status: r.statusCode as number, json: r.body ? JSON.parse(r.body as string) : undefined };
}

const admin = (m: string, p: string, body?: unknown) => call(m, p, { who: 'admin', body });
const importList = (text: string) => admin('POST', '/admin/voters', { text });
const check = (phone: string, o: Opts = {}) => call('POST', '/public/awards/check', { ...o, body: { phone } });
const vote = (phone: string, choices: object, o: Opts = {}) => call('POST', '/public/awards/vote', { ...o, body: { phone, choices } });

const A = AWARDS[0]!; // most active
const E = AWARDS[3]!; // entrepreneur

describe('phone numbers', () => {
  it('reads every common way of writing the same Nigerian number', () => {
    for (const s of ['0901 358 3779', '090-1358-3779', '+234 901 358 3779', '2349013583779', '9013583779', '(0901) 358.3779', '00234 901 358 3779', '+234 0901 358 3779', '+234 (0) 901 358 3779', '2340901 358 3779', ' +234-901-358-3779 ']) {
      expect(normalizePhone(s), s).toBe('+2349013583779');
    }
  });
  it('rejects things that are not phone numbers, and keeps foreign numbers intact', () => {
    for (const s of ['', 'abc', '12345', '0901 358', '+12', '09013583779999']) expect(normalizePhone(s), s).toBeNull();
    expect(normalizePhone('+44 7700 900123')).toBe('+447700900123');
  });
});

describe('one use per number, however it is written', () => {
  it('refuses every spelling of a number that has voted, and also when the list was pasted in the other format', async () => {
    await importList('+234 901 358 3779, Ada\n0805 555 0001, Tunde');
    expect((await vote('0901 358 3779', { [A.id]: A.nominees[0]!.id })).status).toBe(201);
    for (const s of ['+234 901 358 3779', '09013583779', '2349013583779', '9013583779', '+234 0901 358 3779', '00234 901 358 3779']) {
      expect((await vote(s, { [A.id]: A.nominees[1]!.id })).status, s).toBe(409);
      expect((await check(s)).status, s).toBe(409);
    }
    // a number pasted again in another format does not become a second voter
    const again = await importList('09013583779, Ada again');
    expect(again.json).toMatchObject({ added: 0, alreadyOnList: 1 });
    expect((await vote('0805 555 0001', { [A.id]: A.nominees[2]!.id })).status).toBe(201);
    const r = await admin('GET', '/admin/awards');
    expect(r.json.results[0].totalVotes).toBe(2);
  });
});

describe('pasting the voters list', () => {
  it('copes with names, odd separators, blank lines, duplicates and rubbish', () => {
    const { voters, invalid } = parseVoterLines(`
      0901 358 3779, Ada Okafor
      Tunde Bello 08055550001
      "Chioma", "+234 703 111 2222"
      09013583779
      not a number
      12345
    `);
    expect(voters.map((v) => v.phone)).toEqual(['+2349013583779', '+2348055550001', '+2347031112222']);
    expect(voters[0]!.name).toBe('Ada Okafor');
    expect(invalid).toEqual(['not a number', '12345']);
  });
});

describe('the awards data', () => {
  it('has the five awards, correct wording, unique ids, and a photo for every nominee', () => {
    expect(AWARDS.map((c) => c.nominees.length)).toEqual([3, 3, 3, 2, 2]);
    expect(AWARDS.map((c) => c.title)).toContain('Most Creative and Excellent Evincer of the Year');
    expect(AWARDS.map((c) => c.title)).toContain('Most Influential Evincer of the Year');
    const ids = AWARDS.flatMap((c) => c.nominees.map((n) => n.id));
    expect(new Set(ids).size).toBe(ids.length);
    const photos = resolve(__dirname, '../../web/public/nominees');
    for (const id of ids) expect(existsSync(`${photos}/${id}.jpg`), `missing photo for ${id}`).toBe(true);
  });
});

describe('voting without an account', () => {
  beforeEach(async () => {
    await importList('0901 358 3779, Ada\n0805 555 0001, Bola');
  });

  it('shows the awards to anyone, with no totals', async () => {
    const r = await call('GET', '/public/awards');
    expect(r.status).toBe(200);
    expect(r.json.categories).toHaveLength(5);
    expect(r.json.window).toBe('open');
    expect(r.json.grant).toMatchObject({ window: 'open' });
    expect((await call('GET', '/public/awards', { settings: { grantCloses: '2020-01-01T00:00:00Z' } })).json.grant.window).toBe('closed');
    expect(JSON.stringify(r.json)).not.toMatch(/votes|total/i);
  });

  it('checks a number in any format and reveals nothing else about it', async () => {
    const r = await check('+234 901-358-3779');
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ ok: true, window: 'open' }); // no name, no status details
    expect((await check('hello')).status).toBe(400);
    const unknown = await check('0803 999 9999');
    expect(unknown.status).toBe(404);
    expect(unknown.json.error).toContain("voters' list");
  });

  it('records a ballot (skipping awards is allowed) and then closes that number, however it is typed', async () => {
    const r = await vote('0901 358 3779', { [A.id]: A.nominees[1]!.id, [E.id]: E.nominees[0]!.id });
    expect(r.status).toBe(201);
    expect((await check('09013583779')).status).toBe(409);
    expect((await vote('+2349013583779', { [A.id]: A.nominees[0]!.id })).status).toBe(409);
    expect((await admin('GET', '/admin/awards')).json.ballots).toBe(1);
  });

  it('validates the choices and the number', async () => {
    expect((await vote('0901 358 3779', {})).status).toBe(400);
    expect((await vote('0901 358 3779', { 'best-hat': 'x' })).status).toBe(400);
    expect((await vote('0901 358 3779', { [A.id]: 'nobody' })).status).toBe(400);
    expect((await vote('0901 358 3779', { [A.id]: E.nominees[0]!.id })).status).toBe(400); // real nominee, wrong award
    expect((await vote('0803 999 9999', { [A.id]: A.nominees[0]!.id })).status).toBe(404); // not on the list
    expect((await check('0901 358 3779')).status).toBe(200); // nothing was recorded by the failed attempts
  });

  it('lets only one of two simultaneous votes on the same number through', async () => {
    const [a, b] = await Promise.all([vote('0901 358 3779', { [A.id]: A.nominees[0]!.id }), vote('09013583779', { [A.id]: A.nominees[2]!.id })]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect((await admin('GET', '/admin/awards')).json.ballots).toBe(1);
  });

  it('respects the voting window', async () => {
    const closed = { votingCloses: '2020-01-01T00:00:00Z' };
    expect((await check('09013583779', { settings: closed })).status).toBe(409);
    expect((await vote('09013583779', { [A.id]: A.nominees[0]!.id }, { settings: closed })).status).toBe(409);
    const upcoming = { votingOpens: '2999-01-01T00:00:00Z' };
    const early = await check('09013583779', { settings: upcoming });
    expect(early.json).toEqual({ ok: true, window: 'upcoming' }); // checking early is fine
    expect((await vote('09013583779', { [A.id]: A.nominees[0]!.id }, { settings: upcoming })).status).toBe(409);
  });

  it('is switched off, not open to all, if the secret was never configured', async () => {
    const off = { voteSecret: '' };
    expect((await check('09013583779', { settings: off })).status).toBe(503);
    expect((await vote('09013583779', { [A.id]: A.nominees[0]!.id }, { settings: off })).status).toBe(503);
  });
});

describe('the ballot is anonymous', () => {
  it('stores only the choices: no number, no account, no time', async () => {
    await importList('0901 358 3779, Ada');
    await vote('0901 358 3779', { [A.id]: A.nominees[2]!.id });
    const stored = await store.listBallots();
    expect(stored).toHaveLength(1);
    expect(Object.keys(stored[0]!).sort()).toEqual(['choices', 'voterKey']);
    const text = JSON.stringify(stored);
    expect(text).not.toContain('9013583779');
    expect(text).not.toMatch(/20\d\d-\d\d-\d\d/); // no timestamp
    expect(stored[0]!.voterKey).not.toContain('901');
  });

  it('never shows an administrator who chose whom', async () => {
    await importList('0901 358 3779, Ada');
    await vote('0901 358 3779', { [A.id]: A.nominees[2]!.id });
    for (const path of ['/admin/awards', '/admin/voters']) {
      const text = JSON.stringify((await admin('GET', path)).json);
      expect(text).not.toMatch(/voterKey|choices/);
    }
    // the voters' list says that Ada has voted, but nothing about what she chose
    const row = (await admin('GET', '/admin/voters')).json.voters[0];
    expect(row).toEqual({ phone: '+2349013583779', name: 'Ada', status: 'voted', votedAt: expect.any(String) });
  });
});

describe('guessing numbers', () => {
  it('slows down someone trying many wrong numbers, without affecting anyone else', async () => {
    await importList('0901 358 3779, Ada');
    const guesser = { ip: '198.51.100.9' };
    for (let i = 0; i < 30; i++) expect((await check(`0803 000 ${String(1000 + i)}`, guesser)).status).toBe(404);
    const blocked = await check('0901 358 3779', guesser); // even a correct number is refused for now
    expect(blocked.status).toBe(429);
    expect((await vote('0901 358 3779', { [A.id]: A.nominees[0]!.id }, guesser)).status).toBe(429);
    // another person (another IP) is unaffected
    expect((await check('0901 358 3779', { ip: '192.0.2.50' })).status).toBe(200);
  });

  it('does not count correct numbers against anyone', async () => {
    await importList('0901 358 3779, Ada');
    for (let i = 0; i < 40; i++) expect((await check('0901 358 3779', { ip: '198.51.100.20' })).status).toBe(200);
  });
});

describe('nothing else became public', () => {
  it('still requires a sign-in for everything that is not voting', async () => {
    for (const [m, p] of [['GET', '/visions'], ['GET', '/me'], ['GET', '/journey'], ['GET', '/grants/mine'], ['GET', '/admin/awards'], ['GET', '/admin/voters'], ['POST', '/admin/voters'], ['GET', '/admin/grants'], ['GET', '/community']] as const) {
      expect((await call(m, p)).status, `${m} ${p}`).toBe(401);
    }
    // the old account-based voting endpoints no longer exist
    expect((await call('POST', '/awards/verify', { who: 'member', body: { phone: '0901 358 3779' } })).status).toBe(404);
  });
});

describe('administrators', () => {
  it('keeps every admin endpoint to admins only', async () => {
    const tries: [string, string, unknown?][] = [
      ['GET', '/admin/awards'], ['GET', '/admin/voters'], ['POST', '/admin/voters', { text: '09013583779' }],
      ['PATCH', '/admin/voters/%2B2349013583779', { action: 'void' }], ['DELETE', '/admin/voters/%2B2349013583779'],
    ];
    for (const [m, p, b] of tries) expect((await call(m, p, { who: 'member', body: b })).status, `${m} ${p}`).toBe(403);
  });

  it('imports the list, reports duplicates and rubbish, and never double-adds', async () => {
    const first = await importList('0901 358 3779, Ada\n0805 555 0001, Bola\nnot a number');
    expect(first.json).toMatchObject({ added: 2, alreadyOnList: 0, invalidCount: 1, invalid: ['not a number'] });
    const second = await importList('09013583779\n0803 000 0000');
    expect(second.json).toMatchObject({ added: 1, alreadyOnList: 1 });
    expect((await admin('POST', '/admin/voters', { text: '  ' })).status).toBe(400);
    expect((await admin('GET', '/admin/voters')).json.voters).toHaveLength(3);
  });

  it('tallies votes and tracks turnout', async () => {
    await importList('0901 358 3779, Ada\n0805 555 0001, Bola\n0803 000 0000, Chi');
    await vote('09013583779', { [A.id]: A.nominees[0]!.id, [E.id]: E.nominees[1]!.id });
    await vote('08055550001', { [A.id]: A.nominees[0]!.id });
    const r = (await admin('GET', '/admin/awards')).json;
    expect(r.ballots).toBe(2);
    expect(r.voters).toEqual({ total: 3, voted: 2 });
    const active = r.results.find((x: { id: string }) => x.id === A.id);
    expect(active.nominees.map((n: { votes: number }) => n.votes)).toEqual([2, 0, 0]);
    expect(r.results.find((x: { id: string }) => x.id === E.id).nominees.map((n: { votes: number }) => n.votes)).toEqual([0, 1]);
    const list = (await admin('GET', '/admin/voters')).json.voters;
    expect(list.map((v: { name: string; status: string }) => [v.name, v.status])).toEqual([['Chi', 'not-voted'], ['Bola', 'voted'], ['Ada', 'voted']]);
  });

  it('can cancel a ballot by number so that person can vote again, and the totals drop', async () => {
    await importList('0901 358 3779, Ada');
    await vote('09013583779', { [A.id]: A.nominees[0]!.id });
    expect((await admin('PATCH', '/admin/voters/%2B2349013583779', { action: 'void' })).json.voter.status).toBe('not-voted');
    expect((await admin('GET', '/admin/awards')).json.ballots).toBe(0);
    expect((await vote('09013583779', { [A.id]: A.nominees[2]!.id })).status).toBe(201);
    expect((await admin('GET', '/admin/awards')).json.results[0].nominees.map((n: { votes: number }) => n.votes)).toEqual([0, 0, 1]);
    // not a thing you can do to a number that has not voted, or with an unknown action / number
    await importList('0805 555 0001, Bola');
    expect((await admin('PATCH', '/admin/voters/%2B2348055550001', { action: 'void' })).status).toBe(409);
    expect((await admin('PATCH', '/admin/voters/%2B2349013583779', { action: 'release' })).status).toBe(400);
    expect((await admin('PATCH', '/admin/voters/%2B2340000000000', { action: 'void' })).status).toBe(404);
  });

  it('can remove a number that has not voted, but not one that has', async () => {
    await importList('0901 358 3779, Ada\n0805 555 0001, Bola');
    await vote('09013583779', { [A.id]: A.nominees[0]!.id });
    expect((await admin('DELETE', '/admin/voters/%2B2349013583779')).status).toBe(409);
    expect((await admin('DELETE', '/admin/voters/%2B2348055550001')).status).toBe(204);
    expect((await check('08055550001')).status).toBe(404);
  });
});
