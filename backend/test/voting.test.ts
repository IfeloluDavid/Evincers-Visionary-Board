import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { createMemoryStore } from '../dev/memoryStore.js';
import { AWARDS } from '../src/awards.js';
import type { Settings } from '../src/core.js';
import { handle } from '../src/handler.js';
import { maskPhone, normalizePhone } from '../src/phone.js';
import type { Store } from '../src/store.js';
import { parseVoterLines } from '../src/voting.js';

const BASE: Settings = {
  adminEmails: ['boss@example.org'],
  grantOpens: null,
  grantCloses: null,
  votingOpens: null,
  votingCloses: null,
  remindersConfigured: false,
};

let store: Store;
beforeEach(() => {
  store = createMemoryStore();
});

async function call(method: string, path: string, user: string, body?: unknown, settings: Partial<Settings> = {}) {
  const email = user === 'admin' ? 'boss@example.org' : `${user}@example.org`;
  const event = {
    rawPath: path,
    isBase64Encoded: false,
    body: body === undefined ? undefined : JSON.stringify(body),
    requestContext: {
      http: { method },
      authorizer: { jwt: { claims: { sub: user, name: `Member ${user}`, email, email_verified: 'true' } } },
    },
  } as unknown as APIGatewayProxyEventV2;
  const r = await handle(event, store, { settings: { ...BASE, ...settings } });
  return { status: r.statusCode as number, json: r.body ? JSON.parse(r.body as string) : undefined };
}

const admin = (m: string, p: string, body?: unknown) => call(m, p, 'admin', body);
const importList = (text: string) => admin('POST', '/admin/voters', { text });
const verify = (user: string, phone: string, s?: Partial<Settings>) => call('POST', '/awards/verify', user, { phone }, s);
const vote = (user: string, choices: object, s?: Partial<Settings>) => call('POST', '/awards/vote', user, { choices }, s);

const ACTIVE = AWARDS[0]!;
const ENTREP = AWARDS[3]!;

describe('phone numbers', () => {
  it('reads every common way of writing the same Nigerian number', () => {
    for (const s of ['0901 358 3779', '090-1358-3779', '+234 901 358 3779', '2349013583779', '9013583779', '(0901) 358.3779', '00234 901 358 3779']) {
      expect(normalizePhone(s), s).toBe('+2349013583779');
    }
  });
  it('rejects things that are not phone numbers, and keeps foreign numbers intact', () => {
    for (const s of ['', 'abc', '12345', '0901 358', '+12', '09013583779999']) expect(normalizePhone(s), s).toBeNull();
    expect(normalizePhone('+44 7700 900123')).toBe('+447700900123');
  });
  it('masks all but the end', () => expect(maskPhone('+2349013583779')).toBe('+234••••••3779'));
});

describe('pasting the voters list', () => {
  it('copes with names, odd separators, blank lines, duplicates and rubbish', () => {
    const { voters, invalid } = parseVoterLines(`
      0901 358 3779, Ada Okafor
      Tunde Bello - 08012345678
      "Chioma", "+234 703 111 2222"
      09013583779
      not a number
      12345
    `);
    expect(voters).toEqual([
      { phone: '+2349013583779', name: 'Ada Okafor' },
      { phone: '+2348012345678', name: 'Tunde Bello -' },
      { phone: '+2347031112222', name: 'Chioma' },
    ]);
    expect(invalid).toEqual(['not a number', '12345']);
  });
});

describe('the awards data', () => {
  it('has the five awards, unique ids, and a photo for every nominee', () => {
    expect(AWARDS.map((c) => c.nominees.length)).toEqual([3, 3, 3, 2, 2]);
    const ids = AWARDS.flatMap((c) => c.nominees.map((n) => n.id));
    expect(new Set(ids).size).toBe(ids.length);
    const photos = resolve(__dirname, '../../web/public/nominees');
    for (const id of ids) expect(existsSync(`${photos}/${id}.jpg`), `missing photo for ${id}`).toBe(true);
  });
});

describe('verifying a voter', () => {
  beforeEach(async () => {
    await importList('0901 358 3779, Ada\n0805 555 0001, Bola');
  });

  it('starts everyone unverified, without exposing any totals', async () => {
    const r = await call('GET', '/awards', 'ada');
    expect(r.json).toMatchObject({ state: 'unverified', phone: null, window: 'open' });
    expect(r.json.categories).toHaveLength(5);
    expect(JSON.stringify(r.json)).not.toMatch(/votes|total/i);
  });

  it('accepts a number on the list in any format and shows only a masked version', async () => {
    const r = await verify('ada', '+234 (0)901-358-3779'.replace('(0)', ''));
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ state: 'verified', phone: '+234••••••3779' });
    expect((await call('GET', '/awards', 'ada')).json).toMatchObject({ state: 'verified', phone: '+234••••••3779' });
    expect((await verify('ada', '09013583779')).status).toBe(200); // doing it again is harmless
  });

  it('explains the problem for bad, unknown and already-used numbers', async () => {
    expect((await verify('ada', 'hello')).status).toBe(400);
    const unknown = await verify('ada', '0803 999 9999');
    expect(unknown.status).toBe(404);
    expect(unknown.json.error).toContain("voters' list");

    await verify('ada', '09013583779');
    const stolen = await verify('mallory', '0901 358 3779');
    expect(stolen.status).toBe(409);
    expect(stolen.json.error).toContain('already been used');
    expect((await call('GET', '/awards', 'mallory')).json.state).toBe('unverified');
  });

  it('ties one number to one account', async () => {
    await verify('ada', '09013583779');
    const second = await verify('ada', '08055550001');
    expect(second.status).toBe(409);
    expect(second.json.error).toContain('different number');
  });

  it('lets only one of two simultaneous claims win', async () => {
    const [a, b] = await Promise.all([verify('ada', '09013583779'), verify('mallory', '09013583779')]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
  });
});

describe('voting', () => {
  beforeEach(async () => {
    await importList('0901 358 3779, Ada\n0805 555 0001, Bola');
  });

  it('needs verification first, and a real choice', async () => {
    expect((await vote('ada', { [ACTIVE.id]: ACTIVE.nominees[0]!.id })).status).toBe(403);
    await verify('ada', '09013583779');
    expect((await vote('ada', {})).status).toBe(400);
    expect((await vote('ada', { 'best-hat': 'x' })).status).toBe(400);
    expect((await vote('ada', { [ACTIVE.id]: 'nobody' })).status).toBe(400);
    // a real nominee, but from a different award
    expect((await vote('ada', { [ACTIVE.id]: ENTREP.nominees[0]!.id })).status).toBe(400);
    expect((await call('GET', '/awards', 'ada')).json.state).toBe('verified'); // nothing was recorded
  });

  it('records a ballot (skipping awards is allowed) and then locks the number', async () => {
    await verify('ada', '09013583779');
    const r = await vote('ada', { [ACTIVE.id]: ACTIVE.nominees[1]!.id, [ENTREP.id]: ENTREP.nominees[0]!.id });
    expect(r.status).toBe(201);
    expect((await call('GET', '/awards', 'ada')).json.state).toBe('voted');

    const again = await vote('ada', { [ACTIVE.id]: ACTIVE.nominees[0]!.id });
    expect(again.status).toBe(409);
    // the number is used up: nobody else can claim it either
    expect((await verify('mallory', '09013583779')).status).toBe(409);
  });

  it('respects the voting window', async () => {
    const closed = { votingCloses: '2020-01-01T00:00:00Z' };
    expect((await verify('ada', '09013583779', closed)).status).toBe(409);
    expect((await vote('ada', { [ACTIVE.id]: ACTIVE.nominees[0]!.id }, closed)).status).toBe(409);

    const upcoming = { votingOpens: '2999-01-01T00:00:00Z' };
    expect((await verify('ada', '09013583779', upcoming)).status).toBe(200); // verifying early is fine
    expect((await vote('ada', { [ACTIVE.id]: ACTIVE.nominees[0]!.id }, upcoming)).status).toBe(409);
    expect((await call('GET', '/awards', 'ada', undefined, upcoming)).json.window).toBe('upcoming');
  });
});

describe('administrators', () => {
  it('keeps every admin endpoint to admins only', async () => {
    const tries: [string, string, unknown?][] = [
      ['GET', '/admin/awards'], ['GET', '/admin/voters'], ['POST', '/admin/voters', { text: '09013583779' }],
      ['PATCH', '/admin/voters/%2B2349013583779', { action: 'release' }], ['DELETE', '/admin/voters/%2B2349013583779'],
    ];
    for (const [m, p, b] of tries) expect((await call(m, p, 'ada', b)).status, `${m} ${p}`).toBe(403);
  });

  it('imports the list, reports duplicates and rubbish, and never double-adds', async () => {
    const first = await importList('0901 358 3779, Ada\n0805 555 0001, Bola\nnot a number');
    expect(first.json).toMatchObject({ added: 2, alreadyOnList: 0, invalidCount: 1, invalid: ['not a number'] });
    const second = await importList('09013583779\n0803 000 0000');
    expect(second.json).toMatchObject({ added: 1, alreadyOnList: 1 });
    expect((await admin('POST', '/admin/voters', { text: '  ' })).status).toBe(400);
    expect((await admin('GET', '/admin/voters')).json.voters).toHaveLength(3);
  });

  it('tallies votes, tracks turnout, and shows who is verified or has voted', async () => {
    await importList('0901 358 3779, Ada\n0805 555 0001, Bola\n0803 000 0000, Chi');
    await verify('ada', '09013583779');
    await verify('bola', '08055550001');
    await vote('ada', { [ACTIVE.id]: ACTIVE.nominees[0]!.id, [ENTREP.id]: ENTREP.nominees[1]!.id });
    await vote('bola', { [ACTIVE.id]: ACTIVE.nominees[0]!.id });

    const r = (await admin('GET', '/admin/awards')).json;
    expect(r.ballots).toBe(2);
    expect(r.voters).toEqual({ total: 3, verified: 2, voted: 2 });
    const active = r.results.find((x: { id: string }) => x.id === ACTIVE.id);
    expect(active.nominees.map((n: { votes: number }) => n.votes)).toEqual([2, 0, 0]);
    expect(active.totalVotes).toBe(2);
    expect(r.results.find((x: { id: string }) => x.id === ENTREP.id).nominees.map((n: { votes: number }) => n.votes)).toEqual([0, 1]);

    const list = (await admin('GET', '/admin/voters')).json.voters;
    // sorted by phone number
    expect(list.map((v: { name: string; status: string }) => [v.name, v.status])).toEqual([['Chi', 'not-verified'], ['Bola', 'voted'], ['Ada', 'voted']]);
  });

  it('can free a wrongly-claimed number, but not one that has voted', async () => {
    await importList('0901 358 3779, Ada');
    await verify('mallory', '09013583779'); // someone used a number that is not theirs
    expect((await verify('ada', '09013583779')).status).toBe(409);

    const v = (await admin('GET', '/admin/voters')).json.voters[0];
    expect(v).toMatchObject({ status: 'verified', claimedEmail: 'mallory@example.org' }); // admins can see who claimed it
    expect((await admin('PATCH', '/admin/voters/%2B2349013583779', { action: 'release' })).json.voter.status).toBe('not-verified');
    expect((await verify('ada', '09013583779')).status).toBe(200); // the real owner can now verify
    expect((await call('GET', '/awards', 'mallory')).json.state).toBe('unverified');

    await vote('ada', { [ACTIVE.id]: ACTIVE.nominees[0]!.id });
    expect((await admin('PATCH', '/admin/voters/%2B2349013583779', { action: 'release' })).status).toBe(409);
    expect((await admin('DELETE', '/admin/voters/%2B2349013583779')).status).toBe(409);
  });

  it('can void a ballot so the same person votes again, and the count drops', async () => {
    await importList('0901 358 3779, Ada');
    await verify('ada', '09013583779');
    await vote('ada', { [ACTIVE.id]: ACTIVE.nominees[0]!.id });
    expect((await admin('PATCH', '/admin/voters/%2B2349013583779', { action: 'void' })).json.voter.status).toBe('verified');
    expect((await admin('GET', '/admin/awards')).json.ballots).toBe(0);
    expect((await call('GET', '/awards', 'ada')).json.state).toBe('verified');
    expect((await vote('ada', { [ACTIVE.id]: ACTIVE.nominees[2]!.id })).status).toBe(201);
    expect((await admin('PATCH', '/admin/voters/%2B2349013583779', { action: 'dance' })).status).toBe(400);
    expect((await admin('PATCH', '/admin/voters/%2B2340000000000', { action: 'void' })).status).toBe(404);
  });

  it('can remove a number that has not voted', async () => {
    await importList('0901 358 3779, Ada');
    expect((await admin('DELETE', '/admin/voters/%2B2349013583779')).status).toBe(204);
    expect((await admin('GET', '/admin/voters')).json.voters).toHaveLength(0);
    expect((await verify('ada', '09013583779')).status).toBe(404);
  });
});
