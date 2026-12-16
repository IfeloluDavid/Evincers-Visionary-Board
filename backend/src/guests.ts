import { randomBytes } from 'node:crypto';
import { now, ok, requireAdmin, type Ctx, type Handler } from './core.js';
import { normalizePhone } from './phone.js';
import type { Guest, TicketType } from './types.js';
import { ApiError, asBody } from './validate.js';
import { fail, guard } from './voting.js';

const MAX_IMPORT_LINES = 1000;
const GATES = ['main', 'vip'] as const;
type Gate = (typeof GATES)[number];

/** No 0/O/1/I/L, so a code read aloud or typed from a printout is hard to get wrong. */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

/** 12 characters of 31 = about 59 bits, drawn from the system's secure random source. */
export function newTicketCode(): string {
  const bytes = randomBytes(12);
  let out = '';
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return out;
}

/** Accepts a bare code, a ticket link (what the QR holds) or a code typed with spaces/dashes in any case. */
export function codeFrom(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const last = raw.trim().split(/[?#]/)[0]!.split('/').filter(Boolean).pop() ?? '';
  return last.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

const text = (v: unknown, max: number): string | undefined => {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'string') throw new ApiError(400, 'Expected text');
  const t = v.replace(/\s+/g, ' ').trim().slice(0, max);
  return t || undefined;
};

const ticketType = (v: unknown): TicketType => {
  if (v === 'regular' || v === 'vip') return v;
  throw new ApiError(400, 'Ticket must be "regular" or "vip"');
};

function phoneOf(v: unknown): string | undefined {
  const raw = text(v, 30);
  if (!raw) return undefined;
  const phone = normalizePhone(raw);
  if (!phone) throw new ApiError(400, 'That phone number does not look right. Use a Nigerian number such as 0901 234 5678.');
  return phone;
}

// ---------------------------------------------------------------- what the guest and the door see

/** What a ticket page shows. The table and seat appear only once payment is confirmed. */
function ticketView(g: Guest) {
  return {
    code: g.code,
    name: g.name,
    ticket: g.ticket,
    paid: g.paid,
    table: g.paid ? g.table ?? null : null,
    seat: g.paid ? g.seat ?? null : null,
    checkedIn: Boolean(g.checkedInAt),
  };
}

/** The door's view: enough to greet and seat the guest. */
const doorView = (g: Guest) => ({
  code: g.code,
  name: g.name,
  ticket: g.ticket,
  paid: g.paid,
  table: g.table ?? null,
  seat: g.seat ?? null,
  notes: g.notes ?? null,
  checkedInAt: g.checkedInAt ?? null,
  checkedInGate: g.checkedInGate ?? null,
});

const adminView = (g: Guest) => ({
  ...doorView(g),
  phone: g.phone ?? null,
  paidAt: g.paidAt ?? null,
  checkedInBy: g.checkedInBy ?? null,
  addedAt: g.addedAt,
});

// ------------------------------------------------- public (no sign-in): the guest's own ticket

export const publicTicket: Handler = async (ctx) => {
  await guard(ctx);
  const code = codeFrom(ctx.params.code);
  const guest = code ? await ctx.store.getGuest(code) : null;
  if (!guest) return fail(ctx, 404, "We couldn't find this ticket. Check the link, or ask the team for help.");
  return ok({ ticket: ticketView(guest) });
};

/** "Lost your ticket?": the number a ticket was booked with finds it again. */
export const findTickets: Handler = async (ctx) => {
  await guard(ctx);
  const raw = asBody(ctx.body()).phone;
  const phone = typeof raw === 'string' ? normalizePhone(raw) : null;
  if (!phone) return fail(ctx, 400, 'Please enter a valid phone number, for example 0901 234 5678.');
  const found = (await ctx.store.listGuests()).filter((g) => g.phone === phone);
  if (found.length === 0) {
    return fail(ctx, 404, "We couldn't find a ticket for this number. Use the number you booked with, or message the organisers.");
  }
  return ok({ tickets: found.map((g) => ({ code: g.code, name: g.name, ticket: g.ticket, paid: g.paid })) });
};

// -------------------------------------------------------------------- admin: the guest list

export const adminListGuests: Handler = async (ctx) => {
  requireAdmin(ctx);
  const guests = await ctx.store.listGuests();
  return ok({ guests: guests.map(adminView), stats: stats(guests) });
};

function stats(guests: Guest[]) {
  const count = (f: (g: Guest) => boolean) => guests.filter(f).length;
  return {
    total: guests.length,
    paid: count((g) => g.paid),
    unpaid: count((g) => !g.paid),
    vip: count((g) => g.ticket === 'vip'),
    regular: count((g) => g.ticket === 'regular'),
    paidVip: count((g) => g.paid && g.ticket === 'vip'),
    paidRegular: count((g) => g.paid && g.ticket === 'regular'),
    checkedIn: count((g) => Boolean(g.checkedInAt)),
  };
}

export const adminAddGuest: Handler = async (ctx) => {
  requireAdmin(ctx);
  const b = asBody(ctx.body());
  const name = text(b.name, 80);
  if (!name) throw new ApiError(400, 'Please enter the guest’s name');
  const paid = b.paid === true;
  const guest: Guest = {
    code: newTicketCode(),
    name,
    phone: phoneOf(b.phone),
    ticket: b.ticket === undefined ? 'regular' : ticketType(b.ticket),
    paid,
    paidAt: paid ? now() : undefined,
    table: text(b.table, 20),
    seat: text(b.seat, 20),
    notes: text(b.notes, 200),
    addedAt: now(),
  };
  await ctx.store.putGuest(guest);
  return ok({ guest: adminView(guest) }, 201);
};

export const adminUpdateGuest: Handler = async (ctx) => {
  requireAdmin(ctx);
  const code = codeFrom(ctx.params.code);
  const guest = code ? await ctx.store.getGuest(code) : null;
  if (!guest) throw new ApiError(404, 'Guest not found');
  const b = asBody(ctx.body());

  if (b.name !== undefined) {
    const name = text(b.name, 80);
    if (!name) throw new ApiError(400, 'The name cannot be empty');
    guest.name = name;
  }
  if (b.phone !== undefined) guest.phone = phoneOf(b.phone);
  if (b.ticket !== undefined) guest.ticket = ticketType(b.ticket);
  if (b.table !== undefined) guest.table = text(b.table, 20);
  if (b.seat !== undefined) guest.seat = text(b.seat, 20);
  if (b.notes !== undefined) guest.notes = text(b.notes, 200);
  if (b.paid !== undefined) {
    if (typeof b.paid !== 'boolean') throw new ApiError(400, '"paid" must be true or false');
    if (b.paid && !guest.paid) guest.paidAt = now();
    if (!b.paid) delete guest.paidAt;
    guest.paid = b.paid;
  }
  await ctx.store.putGuest(guest);

  // Clearing a check-in is its own atomic step, so a racing scan cannot be overwritten by this save.
  if (b.checkedIn === false) await ctx.store.undoCheckIn(guest.code);
  return ok({ guest: adminView((await ctx.store.getGuest(guest.code))!) });
};

export const adminDeleteGuest: Handler = async (ctx) => {
  requireAdmin(ctx);
  const code = codeFrom(ctx.params.code);
  const guest = code ? await ctx.store.getGuest(code) : null;
  if (!guest) throw new ApiError(404, 'Guest not found');
  if (guest.checkedInAt) throw new ApiError(409, 'This guest has already checked in. Undo the check-in first.');
  await ctx.store.deleteGuest(guest.code);
  return { status: 204 };
};

// ------------------------------------------------------------------- admin: paste a list

const PAID_WORDS = /^(paid|yes|y|true|confirmed|done|✓|✔)$/i;
const UNPAID_WORDS = /^(unpaid|no|n|false|pending|not paid)$/i;
const TICKET_WORDS = /^(vip|regular|reg|standard)$/i;
const TABLE_CELL = /^(?:table|tbl)\s*[-:#]?\s*(\w{1,10})$|^t\s*[-:#]?\s*(\d{1,3}[a-z]?)$/i;
const SEAT_CELL = /^seat\s*[-:#]?\s*(\w{1,10})$|^s\s*[-:#]?\s*(\d{1,3}[a-z]?)$/i;

export interface ParsedGuest {
  name: string;
  phone?: string;
  ticket: TicketType;
  paid: boolean;
  table?: string;
  seat?: string;
  notes?: string;
}

/**
 * One guest per line, cells separated by commas, tabs or "|", in any order:
 *   Ada Okafor, 0901 234 5678, VIP, paid, table 4, seat 2
 * Words are recognised by what they are (a phone number, "vip", "paid", "table 4", "seat 2"); the first leftover cell is the name.
 */
export function parseGuestLines(input: string): { guests: ParsedGuest[]; invalid: string[] } {
  const guests: ParsedGuest[] = [];
  const invalid: string[] = [];
  for (const line of input.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const g: Partial<ParsedGuest> = { ticket: 'regular', paid: false };
    const leftovers: string[] = [];
    for (const cell of line.split(/[,\t|;]+/).map((c) => c.replace(/^"|"$/g, '').trim()).filter(Boolean)) {
      const digits = cell.replace(/\D/g, '');
      const phone = digits.length >= 10 ? normalizePhone(cell) : null;
      let m: RegExpMatchArray | null;
      if (phone && !g.phone) g.phone = phone;
      else if (TICKET_WORDS.test(cell)) g.ticket = /^vip$/i.test(cell) ? 'vip' : 'regular';
      else if (PAID_WORDS.test(cell)) g.paid = true;
      else if (UNPAID_WORDS.test(cell)) g.paid = false;
      else if ((m = cell.match(TABLE_CELL))) g.table = (m[1] ?? m[2])!.toUpperCase();
      else if ((m = cell.match(SEAT_CELL))) g.seat = (m[1] ?? m[2])!.toUpperCase();
      else leftovers.push(cell);
    }
    const name = (leftovers.shift() ?? '').replace(/\s+/g, ' ').slice(0, 80);
    if (!name) {
      invalid.push(line.slice(0, 80));
      continue;
    }
    guests.push({
      name,
      phone: g.phone,
      ticket: g.ticket!,
      paid: g.paid!,
      table: g.table,
      seat: g.seat,
      notes: leftovers.join(', ').slice(0, 200) || undefined,
    });
  }
  return { guests, invalid };
}

export const adminImportGuests: Handler = async (ctx) => {
  requireAdmin(ctx);
  const input = asBody(ctx.body()).text;
  if (typeof input !== 'string' || !input.trim()) throw new ApiError(400, 'Paste at least one guest');
  if (input.split(/\r?\n/).length > MAX_IMPORT_LINES) throw new ApiError(400, `Import at most ${MAX_IMPORT_LINES} lines at a time`);
  const { guests, invalid } = parseGuestLines(input);

  // Pasting the same list again must not issue a second ticket to the same person.
  const existing = await ctx.store.listGuests();
  const key = (g: { name: string; phone?: string }) => `${g.phone ?? ''}|${g.name.toLowerCase()}`;
  const have = new Set(existing.map(key));
  let added = 0;
  let skipped = 0;
  for (const g of guests) {
    if (have.has(key(g))) {
      skipped++;
      continue;
    }
    have.add(key(g));
    await ctx.store.putGuest({ ...g, code: newTicketCode(), paidAt: g.paid ? now() : undefined, addedAt: now() });
    added++;
  }
  return ok({ added, alreadyOnList: skipped, invalid: invalid.slice(0, 20), invalidCount: invalid.length }, 201);
};

// -------------------------------------------------------------------- the door

export type DoorResult = 'allowed' | 'already' | 'unpaid' | 'not-vip' | 'unknown';

/**
 * The check-in decision. All of it happens here on the server so that every phone at the door gets the same answer.
 *   main gate: paid tickets are admitted (and marked), once.
 *   vip area:  read-only. Only paid VIP tickets are allowed; nothing is marked.
 * `markPaid` lets a door volunteer take payment on the spot: it records the payment and admits in one step.
 */
export const adminCheckIn: Handler = async (ctx: Ctx) => {
  requireAdmin(ctx);
  const b = asBody(ctx.body());
  const gate: Gate = b.gate === 'vip' ? 'vip' : 'main';
  const code = codeFrom(b.code);
  let guest = code ? await ctx.store.getGuest(code) : null;
  if (!guest) return ok({ result: 'unknown' satisfies DoorResult });

  if (b.markPaid === true && !guest.paid) {
    guest.paid = true;
    guest.paidAt = now();
    await ctx.store.putGuest(guest);
  }
  if (!guest.paid) return ok({ result: 'unpaid' satisfies DoorResult, guest: doorView(guest) });

  if (gate === 'vip') {
    const allowed = guest.ticket === 'vip';
    return ok({ result: (allowed ? 'allowed' : 'not-vip') satisfies DoorResult, guest: doorView(guest) });
  }

  const outcome = await ctx.store.checkInGuest(guest.code, now(), ctx.email || ctx.userId, gate);
  guest = (await ctx.store.getGuest(guest.code))!;
  const result: DoorResult = outcome === 'ok' ? 'allowed' : 'already';
  return ok({ result, guest: doorView(guest) });
};
