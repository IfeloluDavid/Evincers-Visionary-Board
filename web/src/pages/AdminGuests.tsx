import { Check, Download, ExternalLink, MessageCircle, Pencil, QrCode as QrIcon, RefreshCw, Trash2, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import AdminNav from '../components/AdminNav';
import QrCode, { ticketUrl } from '../components/QrCode';
import { useJourney } from '../JourneyContext';
import { EVENT, formatDateTime, money } from '../lib';
import { useToast } from '../Toast';
import type { GuestInput, GuestRow, GuestStats, TicketType } from '../types';

const FILTERS = ['all', 'unpaid', 'paid', 'checked-in', 'not-in', 'vip', 'regular'] as const;
type Filter = (typeof FILTERS)[number];
const FILTER_LABEL: Record<Filter, string> = {
  all: 'Everyone',
  unpaid: 'Not paid',
  paid: 'Paid',
  'checked-in': 'Checked in',
  'not-in': 'Paid, not yet in',
  vip: 'VIP',
  regular: 'Regular',
};
const TIER = { vip: 'VIP', regular: 'Regular' } as const;

const csvCell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
function download(name: string, rows: string[][]) {
  const blob = new Blob(['﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Opens WhatsApp with the ticket link ready to send to the guest (only for paid tickets, which have a working QR). */
function whatsappLink(g: GuestRow): string | null {
  if (!g.phone || !g.paid) return null;
  const msg = `Hello ${g.name}, your ${TIER[g.ticket]} ticket for the Evincers Dinner & Awards Night (Sunday 20th December 2026) is confirmed. Open it here to see your table and seat and your QR code for the door: ${ticketUrl(g.code)}`;
  return `https://wa.me/${g.phone.replace(/\D/g, '')}?text=${encodeURIComponent(msg)}`;
}

const blank = { name: '', phone: '', ticket: 'regular' as TicketType, paid: false, table: '', seat: '', notes: '' };

function Form({ initial, submitLabel, onSubmit, onCancel }: { initial: typeof blank; submitLabel: string; onSubmit: (v: typeof blank) => Promise<void>; onCancel?: () => void }) {
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof blank>(k: K, value: (typeof blank)[K]) => setV((p) => ({ ...p, [k]: value }));
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await onSubmit(v);
      if (!onCancel) setV(blank);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={(e) => void submit(e)} className="guest-form">
      <label className="field"><span>Name *</span><input value={v.name} onChange={(e) => set('name', e.target.value)} required maxLength={80} autoComplete="off" /></label>
      <label className="field"><span>Phone</span><input type="tel" inputMode="tel" value={v.phone} onChange={(e) => set('phone', e.target.value)} placeholder="0901 234 5678" autoComplete="off" /></label>
      <label className="field">
        <span>Ticket</span>
        <select value={v.ticket} onChange={(e) => set('ticket', e.target.value as TicketType)}>
          <option value="regular">Regular · ₦{money(EVENT.tickets.regular)}</option>
          <option value="vip">VIP · ₦{money(EVENT.tickets.vip)}</option>
        </select>
      </label>
      <label className="field"><span>Table</span><input value={v.table} onChange={(e) => set('table', e.target.value)} maxLength={20} autoComplete="off" /></label>
      <label className="field"><span>Seat</span><input value={v.seat} onChange={(e) => set('seat', e.target.value)} maxLength={20} autoComplete="off" /></label>
      <label className="field"><span>Note (door staff see it)</span><input value={v.notes} onChange={(e) => set('notes', e.target.value)} maxLength={200} autoComplete="off" /></label>
      <label className="check"><input type="checkbox" checked={v.paid} onChange={(e) => set('paid', e.target.checked)} /> Payment confirmed</label>
      <div className="actions-left">
        <button className="btn primary" disabled={busy || !v.name.trim()}>{busy ? 'Saving…' : submitLabel}</button>
        {onCancel && <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

const toInput = (v: typeof blank): GuestInput => ({ name: v.name, phone: v.phone, ticket: v.ticket, paid: v.paid, table: v.table, seat: v.seat, notes: v.notes });

export default function AdminGuests() {
  const { me } = useJourney();
  const toast = useToast();
  const [guests, setGuests] = useState<GuestRow[] | null>(null);
  const [stats, setStats] = useState<GuestStats | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [paste, setPaste] = useState('');
  const [importing, setImporting] = useState(false);
  const [report, setReport] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [showQr, setShowQr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api.adminGuests();
      setGuests(r.guests);
      setStats(r.stats);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    if (me?.isAdmin) void load();
  }, [me, load]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    return (guests ?? []).filter((g) => {
      const f =
        filter === 'all' ||
        (filter === 'unpaid' && !g.paid) ||
        (filter === 'paid' && g.paid) ||
        (filter === 'checked-in' && g.checkedInAt) ||
        (filter === 'not-in' && g.paid && !g.checkedInAt) ||
        g.ticket === filter;
      return (
        f &&
        (!q ||
          g.name.toLowerCase().includes(q) ||
          g.code.toLowerCase().startsWith(q) ||
          (digits.length >= 4 && (g.phone ?? '').includes(digits.replace(/^0/, ''))) ||
          (g.table ?? '').toLowerCase() === q)
      );
    });
  }, [guests, filter, query]);

  if (!me) return <p className="muted">Loading…</p>;
  if (!me.isAdmin) {
    return (
      <section className="empty">
        <h2 className="script-h">Administrators only</h2>
        <Link to="/events" className="btn">Back</Link>
      </section>
    );
  }

  async function run(action: () => Promise<unknown>, done?: string) {
    try {
      await action();
      if (done) toast({ kind: 'info', title: done });
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function doImport() {
    setImporting(true);
    setReport('');
    try {
      const r = await api.importGuests(paste);
      setReport(
        `Added ${r.added} guest${r.added === 1 ? '' : 's'}. ${r.alreadyOnList} already on the list.` +
          (r.invalidCount ? ` ${r.invalidCount} line${r.invalidCount === 1 ? '' : 's'} had no name: ${r.invalid.join(' | ')}` : ''),
      );
      if (r.added > 0 && r.invalidCount === 0) setPaste('');
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setImporting(false);
    }
  }

  const received = stats ? stats.paidRegular * EVENT.tickets.regular + stats.paidVip * EVENT.tickets.vip : 0;
  const rowOf = (g: GuestRow) => ({ name: g.name, phone: g.phone ?? '', ticket: g.ticket, paid: g.paid, table: g.table ?? '', seat: g.seat ?? '', notes: g.notes ?? '' });

  return (
    <>
      <header className="page-head">
        <h1 className="script-title">Guests <span>&amp; Tickets</span></h1>
        <p className="muted">
          Every guest gets a private QR ticket. Mark a guest as paid once you have seen their receipt, and their QR code and seat appear
          on their ticket page. The door scanner only admits paid tickets, once each.
        </p>
      </header>
      <AdminNav />
      {error && <p className="error banner" role="alert">{error}</p>}

      <section className="stat-row" aria-label="Guest numbers">
        <div className="stat"><strong>{stats?.total ?? '–'}</strong><span>guests</span><small>{stats ? `${stats.regular} regular · ${stats.vip} VIP` : ''}</small></div>
        <div className="stat"><strong>{stats?.paid ?? '–'}</strong><span>paid</span><small>{stats ? `${stats.unpaid} not yet` : ''}</small></div>
        <div className="stat"><strong>{stats?.checkedIn ?? '–'}</strong><span>checked in</span><small>{stats ? `${Math.max(0, stats.paid - stats.checkedIn)} paid, still to arrive` : ''}</small></div>
        <div className="stat"><strong>{stats ? `₦${money(received)}` : '–'}</strong><span>received</span><small>from confirmed tickets</small></div>
      </section>

      <section className="card-plain">
        <h2>Add a guest</h2>
        <Form
          initial={blank}
          submitLabel="Add guest"
          onSubmit={async (v) => {
            await run(() => api.addGuest(toInput(v)), 'Guest added');
          }}
        />
      </section>

      <section className="card-plain">
        <h2>Paste a list</h2>
        <p className="muted small">
          One guest per line, in any order: name, phone, <b>VIP</b> or <b>Regular</b>, <b>paid</b>, <b>table 4</b>, <b>seat 2</b>. Anyone already on
          the list (same name and number) is skipped, so pasting twice is safe.
        </p>
        <textarea rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} aria-label="Guests to add" placeholder={'Ada Okafor, 0901 234 5678, VIP, paid, table 4, seat 2\nTunde Bello, 0805 555 0001, Regular'} />
        <div className="actions-left">
          <button className="btn primary" disabled={importing || !paste.trim()} onClick={() => void doImport()}>{importing ? 'Adding…' : 'Add to the list'}</button>
        </div>
        {report && <p className="notice" role="status">{report}</p>}
      </section>

      <section className="stack-lg">
        <div className="filters">
          <div className="chips" role="group" aria-label="Filter guests">
            {FILTERS.map((f) => (
              <button key={f} className={`chip-btn ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>{FILTER_LABEL[f]}</button>
            ))}
          </div>
          <div className="voter-tools">
            <input type="search" placeholder="Search name, phone, table or code" aria-label="Search guests" value={query} onChange={(e) => setQuery(e.target.value)} />
            <button className="btn ghost sm" onClick={() => void load()}><RefreshCw size={14} aria-hidden /> Refresh</button>
            <button
              className="btn"
              disabled={!guests?.length}
              onClick={() =>
                download('dinner-guests.csv', [
                  ['Name', 'Phone', 'Ticket', 'Paid', 'Table', 'Seat', 'Checked in', 'Ticket link'],
                  ...(guests ?? []).map((g) => [g.name, g.phone ?? '', TIER[g.ticket], g.paid ? 'yes' : 'no', g.table ?? '', g.seat ?? '', g.checkedInAt ? formatDateTime(g.checkedInAt) : '', ticketUrl(g.code)]),
                ])
              }
            >
              <Download size={16} aria-hidden /> Export list
            </button>
          </div>
        </div>

        {guests === null ? (
          <p className="muted">Loading…</p>
        ) : shown.length === 0 ? (
          <section className="empty"><p>{guests.length === 0 ? 'No guests yet. Add one above or paste your list.' : 'No one matches.'}</p></section>
        ) : (
          <ul className="guest-list">
            {shown.map((g) => {
              const wa = whatsappLink(g);
              return (
                <li key={g.code} className={`guest ${g.checkedInAt ? 'in' : ''}`}>
                  {editing === g.code ? (
                    <Form
                      initial={rowOf(g)}
                      submitLabel="Save"
                      onCancel={() => setEditing(null)}
                      onSubmit={async (v) => {
                        await run(() => api.updateGuest(g.code, toInput(v)), 'Saved');
                        setEditing(null);
                      }}
                    />
                  ) : (
                    <>
                      <div className="guest-main">
                        <strong>{g.name}</strong>
                        <span className={`badge tk-${g.ticket}`}>{TIER[g.ticket]}</span>
                        <span className={`badge ${g.paid ? 'gp-paid' : 'gp-unpaid'}`}>{g.paid ? 'Paid' : 'Not paid'}</span>
                        {g.checkedInAt && <span className="badge gp-in">In · {formatDateTime(g.checkedInAt)}</span>}
                      </div>
                      <p className="muted small guest-meta">
                        {g.phone ?? 'no phone'} · Table {g.table ?? '–'} · Seat {g.seat ?? '–'}
                        {g.notes ? ` · ${g.notes}` : ''} · <span title="Ticket code">{g.code}</span>
                      </p>
                      <div className="cell-actions">
                        <button className={`btn sm ${g.paid ? 'ghost' : 'primary'}`} onClick={() => void run(() => api.updateGuest(g.code, { paid: !g.paid }), g.paid ? 'Marked as not paid' : 'Marked as paid')}>
                          {g.paid ? <><Undo2 size={14} aria-hidden /> Not paid</> : <><Check size={14} aria-hidden /> Mark paid</>}
                        </button>
                        <button className="btn sm" onClick={() => setEditing(g.code)}><Pencil size={14} aria-hidden /> Edit</button>
                        <button className="btn sm" onClick={() => setShowQr(showQr === g.code ? null : g.code)}><QrIcon size={14} aria-hidden /> QR</button>
                        <a className="btn sm" href={ticketUrl(g.code)} target="_blank" rel="noreferrer"><ExternalLink size={14} aria-hidden /> Ticket</a>
                        {wa && <a className="btn sm" href={wa} target="_blank" rel="noreferrer"><MessageCircle size={14} aria-hidden /> WhatsApp</a>}
                        {g.checkedInAt && (
                          <button className="btn sm" onClick={() => window.confirm(`Undo ${g.name}'s check-in? They will be able to scan in again.`) && void run(() => api.updateGuest(g.code, { checkedIn: false }), 'Check-in undone')}>
                            <Undo2 size={14} aria-hidden /> Undo check-in
                          </button>
                        )}
                        {!g.checkedInAt && (
                          <button className="btn ghost sm" onClick={() => window.confirm(`Remove ${g.name} from the guest list? Their ticket will stop working.`) && void run(() => api.deleteGuest(g.code), 'Guest removed')}>
                            <Trash2 size={14} aria-hidden /> Remove
                          </button>
                        )}
                      </div>
                      {showQr === g.code && (
                        <div className="guest-qr">
                          <QrCode value={ticketUrl(g.code)} size={220} label={`QR code for ${g.name}`} />
                          <p className="muted small">Same code the guest sees on their ticket page{g.paid ? '' : ' (it only works at the door once payment is confirmed)'}.</p>
                        </div>
                      )}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
