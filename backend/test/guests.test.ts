import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { beforeEach, describe, expect, it } from 'vitest';
import { createMemoryStore } from '../dev/memoryStore.js';
import type { Settings } from '../src/core.js';
import { codeFrom, newTicketCode, parseGuestLines } from '../src/guests.js';
import { handle } from '../src/handler.js';
import type { Store } from '../src/store.js';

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

async function call(method: string, path: string, o: { body?: unknown; who?: 'anon' | 'admin' | 'member'; ip?: string } = {}) {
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
  const r = await handle(event, store, { settings: BASE });
  return { status: r.statusCode as number, json: r.body ? JSON.parse(r.body as string) : undefined };
}

const admin = (m: string, p: string, body?: unknown) => call(m, p, { who: 'admin', body });
async function addGuest(body: object) {
  const r = await admin('POST', '/admin/guests', body);
  expect(r.status).toBe(201);
  return r.json.guest as { code: string };
}
const door = (code: string, extra: object = {}) => admin('POST', '/admin/checkin', { code, ...extra });

describe('ticket codes', () => {
  it('are 12 unambiguous characters and do not repeat', () => {
    const codes = new Set(Array.from({ length: 500 }, newTicketCode));
    expect(codes.size).toBe(500);
    for (const c of codes) expect(c).toMatch(/^[2-9A-HJKMNP-Z]{12}$/);
  });
  it('are read from a bare code, a ticket link, or hand-typed text', () => {
    expect(codeFrom('abcd efgh jkmn')).toBe('ABCDEFGHJKMN');
    expect(codeFrom('https://example.org/ticket/ABCDEFGHJKMN')).toBe('ABCDEFGHJKMN');
    expect(codeFrom('https://example.org/ticket/ABCDEFGHJKMN?x=1#y')).toBe('ABCDEFGHJKMN');
    expect(codeFrom(undefined)).toBe('');
  });
});

describe('who may manage guests', () => {
  it('only administrators', async () => {
    expect((await call('GET', '/admin/guests')).status).toBe(401);
    expect((await call('GET', '/admin/guests', { who: 'member' })).status).toBe(403);
    expect((await call('POST', '/admin/guests', { who: 'member', body: { name: 'A' } })).status).toBe(403);
    expect((await call('POST', '/admin/checkin', { who: 'member', body: { code: 'X' } })).status).toBe(403);
    expect((await call('POST', '/admin/checkin', { body: { code: 'X' } })).status).toBe(401);
    expect((await admin('GET', '/admin/guests')).status).toBe(200);
  });
});

describe('adding and editing guests', () => {
  it('needs a name, and a real phone number if one is given', async () => {
    expect((await admin('POST', '/admin/guests', { name: '  ' })).status).toBe(400);
    expect((await admin('POST', '/admin/guests', { name: 'Ada', phone: '123' })).status).toBe(400);
    expect((await admin('POST', '/admin/guests', { name: 'Ada', ticket: 'gold' })).status).toBe(400);
  });
  it('defaults to an unpaid regular ticket and normalises the phone number', async () => {
    const r = await admin('POST', '/admin/guests', { name: 'Ada Okafor', phone: '0901 358 3779' });
    expect(r.json.guest).toMatchObject({ name: 'Ada Okafor', phone: '+2349013583779', ticket: 'regular', paid: false });
  });
  it('can be edited, paid and unpaid again', async () => {
    const { code } = await addGuest({ name: 'Ada' });
    let r = await admin('PATCH', `/admin/guests/${code}`, { paid: true, ticket: 'vip', table: ' 4 ', seat: '12' });
    expect(r.json.guest).toMatchObject({ paid: true, ticket: 'vip', table: '4', seat: '12' });
    expect(r.json.guest.paidAt).toBeTruthy();
    r = await admin('PATCH', `/admin/guests/${code}`, { paid: false });
    expect(r.json.guest).toMatchObject({ paid: false, paidAt: null });
    expect((await admin('PATCH', '/admin/guests/NOPE', { paid: true })).status).toBe(404);
  });
  it('cannot be deleted once checked in', async () => {
    const { code } = await addGuest({ name: 'Ada', paid: true });
    await door(code);
    expect((await admin('DELETE', `/admin/guests/${code}`)).status).toBe(409);
    await admin('PATCH', `/admin/guests/${code}`, { checkedIn: false });
    expect((await admin('DELETE', `/admin/guests/${code}`)).status).toBe(204);
    expect((await admin('GET', '/admin/guests')).json.guests).toHaveLength(0);
  });
});

describe('door check-in', () => {
  it('admits a paid guest once, then says already checked in', async () => {
    const { code } = await addGuest({ name: 'Ada', paid: true, ticket: 'vip', table: '2', seat: '5' });
    const first = await door(code);
    expect(first.json).toMatchObject({ result: 'allowed', guest: { name: 'Ada', table: '2', seat: '5', ticket: 'vip' } });
    expect(first.json.guest.checkedInAt).toBeTruthy();
    const second = await door(code);
    expect(second.json.result).toBe('already');
    expect(second.json.guest.checkedInAt).toBe(first.json.guest.checkedInAt);
  });
  it('turns away an unpaid ticket and does not mark it', async () => {
    const { code } = await addGuest({ name: 'Bola' });
    const r = await door(code);
    expect(r.json).toMatchObject({ result: 'unpaid', guest: { name: 'Bola' } });
    expect((await admin('GET', '/admin/guests')).json.stats.checkedIn).toBe(0);
  });
  it('can take payment at the door and admit in one step', async () => {
    const { code } = await addGuest({ name: 'Bola' });
    const r = await door(code, { markPaid: true });
    expect(r.json.result).toBe('allowed');
    expect((await admin('GET', '/admin/guests')).json.guests[0]).toMatchObject({ paid: true });
  });
  it('does not know a code it never issued', async () => {
    expect((await door('ZZZZZZZZZZZZ')).json).toEqual({ result: 'unknown' });
    expect((await door('')).json).toEqual({ result: 'unknown' });
  });
  it('accepts the whole ticket link the QR code holds', async () => {
    const { code } = await addGuest({ name: 'Ada', paid: true });
    expect((await door(`https://example.org/ticket/${code}`)).json.result).toBe('allowed');
  });
  it('the VIP area allows paid VIPs only and never marks anyone', async () => {
    const vip = await addGuest({ name: 'Vee', paid: true, ticket: 'vip' });
    const reg = await addGuest({ name: 'Reg', paid: true, ticket: 'regular' });
    const unpaid = await addGuest({ name: 'Nopay', paid: false, ticket: 'vip' });
    expect((await door(vip.code, { gate: 'vip' })).json.result).toBe('allowed');
    expect((await door(reg.code, { gate: 'vip' })).json.result).toBe('not-vip');
    expect((await door(unpaid.code, { gate: 'vip' })).json.result).toBe('unpaid');
    expect((await admin('GET', '/admin/guests')).json.stats.checkedIn).toBe(0);
  });
  it('when two scanners race for the same ticket, exactly one admits', async () => {
    const { code } = await addGuest({ name: 'Ada', paid: true });
    const results = await Promise.all(Array.from({ length: 6 }, () => door(code)));
    const outcomes = results.map((r) => r.json.result);
    expect(outcomes.filter((o) => o === 'allowed')).toHaveLength(1);
    expect(outcomes.filter((o) => o === 'already')).toHaveLength(5);
  });
  it('undoing a check-in lets the guest in again', async () => {
    const { code } = await addGuest({ name: 'Ada', paid: true });
    await door(code);
    await admin('PATCH', `/admin/guests/${code}`, { checkedIn: false });
    expect((await door(code)).json.result).toBe('allowed');
  });
});

describe('the guest’s own ticket (no sign-in)', () => {
  it('shows the seat once paid, with no phone number or notes', async () => {
    const { code } = await addGuest({ name: 'Ada', phone: '0901 358 3779', ticket: 'vip', table: '3', seat: '7', notes: 'private', paid: true });
    const r = await call('GET', `/public/tickets/${code}`);
    expect(r.status).toBe(200);
    expect(r.json.ticket).toEqual({ code, name: 'Ada', ticket: 'vip', paid: true, table: '3', seat: '7', checkedIn: false });
    expect(JSON.stringify(r.json)).not.toMatch(/private|2349013583779/);
  });
  it('hides table and seat until payment is confirmed', async () => {
    const { code } = await addGuest({ name: 'Ada', table: '3', seat: '7' });
    const t = (await call('GET', `/public/tickets/${code}`)).json.ticket;
    expect(t).toMatchObject({ paid: false, table: null, seat: null });
  });
  it('viewing a ticket never checks the guest in', async () => {
    const { code } = await addGuest({ name: 'Ada', paid: true });
    await call('GET', `/public/tickets/${code}`);
    expect((await admin('GET', '/admin/guests')).json.stats.checkedIn).toBe(0);
  });
  it('is not found for a wrong code, and repeated wrong guesses are slowed down', async () => {
    expect((await call('GET', '/public/tickets/ABCDEFGHJKMN')).status).toBe(404);
    for (let i = 0; i < 40; i++) await call('GET', '/public/tickets/ABCDEFGHJKMN', { ip: '198.51.100.9' });
    expect((await call('GET', '/public/tickets/ABCDEFGHJKMN', { ip: '198.51.100.9' })).status).toBe(429);
  });
  it('can be found again from the number it was booked with, in any format', async () => {
    const { code } = await addGuest({ name: 'Ada', phone: '+234 901 358 3779' });
    const r = await call('POST', '/public/tickets/find', { body: { phone: '09013583779' } });
    expect(r.json.tickets).toEqual([{ code, name: 'Ada', ticket: 'regular', paid: false }]);
    expect((await call('POST', '/public/tickets/find', { body: { phone: '0805 555 0000' } })).status).toBe(404);
    expect((await call('POST', '/public/tickets/find', { body: { phone: 'abc' } })).status).toBe(400);
  });
});

describe('pasting a guest list', () => {
  it('reads cells in any order and by what they are', () => {
    const { guests, invalid } = parseGuestLines(
      ['Ada Okafor, 0901 358 3779, VIP, paid, table 4, seat 2', '0805 555 0001\tTunde Bello\tregular\tunpaid', 'Chi, T7, S12, yes', '0901 234 5678', 'Plain Name'].join('\n'),
    );
    expect(invalid).toEqual(['0901 234 5678']);
    expect(guests).toEqual([
      { name: 'Ada Okafor', phone: '+2349013583779', ticket: 'vip', paid: true, table: '4', seat: '2', notes: undefined },
      { name: 'Tunde Bello', phone: '+2348055550001', ticket: 'regular', paid: false, table: undefined, seat: undefined, notes: undefined },
      { name: 'Chi', phone: undefined, ticket: 'regular', paid: true, table: '7', seat: '12', notes: undefined },
      { name: 'Plain Name', phone: undefined, ticket: 'regular', paid: false, table: undefined, seat: undefined, notes: undefined },
    ]);
  });
  it('does not mistake a name that starts with T or S for a table or seat', () => {
    const { guests } = parseGuestLines('Tola Adeyemi, Sade');
    expect(guests[0]).toMatchObject({ name: 'Tola Adeyemi', table: undefined, seat: undefined, notes: 'Sade' });
  });
  it('imports once: pasting the same list again adds nobody twice', async () => {
    const text = 'Ada, 0901 358 3779, VIP, paid\nTunde, 0805 555 0001';
    const a = await admin('POST', '/admin/guests/import', { text });
    expect(a.json).toMatchObject({ added: 2, alreadyOnList: 0, invalidCount: 0 });
    const b = await admin('POST', '/admin/guests/import', { text });
    expect(b.json).toMatchObject({ added: 0, alreadyOnList: 2 });
    const list = (await admin('GET', '/admin/guests')).json;
    expect(list.guests).toHaveLength(2);
    expect(list.stats).toMatchObject({ total: 2, paid: 1, unpaid: 1, vip: 1, regular: 1, checkedIn: 0 });
    expect(new Set(list.guests.map((g: { code: string }) => g.code)).size).toBe(2);
  });
  it('rejects an empty paste', async () => {
    expect((await admin('POST', '/admin/guests/import', { text: '  ' })).status).toBe(400);
  });
});
