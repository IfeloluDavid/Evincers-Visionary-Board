import { CalendarDays, CircleCheck, Clock, MapPin, Search, Shirt, TriangleAlert } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { DinnerHero } from '../components/Dinner';
import QrCode, { ticketUrl } from '../components/QrCode';
import { EVENT } from '../lib';
import type { TicketView } from '../types';

const TIER = { vip: 'VIP', regular: 'Regular' } as const;

/** A guest's ticket: no sign-in. Opening it never checks anyone in; only the door's scanner does. */
export default function Ticket() {
  const { code = '' } = useParams();
  const [ticket, setTicket] = useState<TicketView | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    setTicket(null);
    setError('');
    api.ticket(code).then(
      (t) => live && setTicket(t),
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [code]);

  if (error) {
    return (
      <>
        <DinnerHero compact />
        <section className="d-card ticket-card" role="alert">
          <h2 className="dinner-h">We couldn&rsquo;t open this ticket</h2>
          <p>{error}</p>
          <Link to="/ticket" className="btn primary">Find my ticket</Link>
        </section>
      </>
    );
  }
  if (!ticket) return <p className="muted center">Loading your ticket…</p>;

  const vip = ticket.ticket === 'vip';
  return (
    <>
      <DinnerHero compact />
      <section className={`d-card ticket-card ${vip ? 'vip' : ''}`} aria-label="Your ticket">
        <p className="tk-tier">{TIER[ticket.ticket]} ticket</p>
        <h2 className="tk-name">{ticket.name}</h2>

        {ticket.paid ? (
          <>
            <div className="tk-seat">
              <div><span>Table</span><strong>{ticket.table ?? '—'}</strong></div>
              <div><span>Seat</span><strong>{ticket.seat ?? '—'}</strong></div>
            </div>
            {!ticket.table && !ticket.seat && <p className="muted small">Your table and seat will appear here once they are assigned.</p>}
            {ticket.checkedIn ? (
              <p className="tk-state ok"><CircleCheck size={18} aria-hidden /> You&rsquo;re checked in. Enjoy the night!</p>
            ) : (
              <>
                <QrCode value={ticketUrl(ticket.code)} label={`QR code for ${ticket.name}'s ${TIER[ticket.ticket]} ticket`} />
                <p className="tk-state"><CircleCheck size={18} aria-hidden /> Paid. Show this code at the door.</p>
                <p className="muted small">Tip: turn your screen brightness up, and take a screenshot in case your signal is weak.</p>
              </>
            )}
            <p className="tk-code muted small">Ticket code <b>{ticket.code}</b></p>
          </>
        ) : (
          <div className="notice" role="status">
            <p className="tk-state warn"><TriangleAlert size={18} aria-hidden /> Payment not confirmed yet</p>
            <p>
              Your QR code and seat appear here as soon as the organisers confirm your payment. Send your receipt on WhatsApp to{' '}
              {EVENT.enquiries.join(' or ')} and refresh this page.
            </p>
          </div>
        )}
      </section>

      <section className="d-card" aria-label="Event details">
        <div className="d-info">
          <div><span className="disc"><CalendarDays size={22} aria-hidden /></span><div><h3>When</h3><p>Sunday 20th December 2026</p></div></div>
          <div><span className="disc"><Clock size={22} aria-hidden /></span><div><h3>Time</h3><p>{EVENT.time}</p></div></div>
          <div><span className="disc"><MapPin size={22} aria-hidden /></span><div><h3>Where</h3><p>{EVENT.venue.join(', ')}</p></div></div>
          <div><span className="disc"><Shirt size={22} aria-hidden /></span><div><h3>Dress code</h3><p>{EVENT.dressCode}</p></div></div>
        </div>
      </section>
    </>
  );
}

/** "Lost your ticket?": the phone number it was booked with finds it again. */
export function FindTicket() {
  const navigate = useNavigate();
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [found, setFound] = useState<{ code: string; name: string; ticket: 'regular' | 'vip'; paid: boolean }[] | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const tickets = await api.findTickets(phone);
      if (tickets.length === 1) navigate(`/ticket/${tickets[0]!.code}`);
      else setFound(tickets);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DinnerHero compact />
      <section className="d-card ticket-card">
        <h2 className="dinner-h">Find my ticket</h2>
        <p className="muted">Enter the phone number you booked with. We&rsquo;ll bring up your ticket and QR code.</p>
        <form onSubmit={(e) => void submit(e)} className="stack">
          <label className="field">
            <span>Phone number</span>
            <input type="tel" inputMode="tel" autoComplete="tel" placeholder="0901 234 5678" value={phone} onChange={(e) => setPhone(e.target.value)} required />
          </label>
          {error && <p className="error banner" role="alert">{error}</p>}
          <button className="btn primary" disabled={busy || !phone.trim()}><Search size={16} aria-hidden /> {busy ? 'Looking…' : 'Find my ticket'}</button>
        </form>
        {found && (
          <ul className="tk-list">
            {found.map((t) => (
              <li key={t.code}>
                <Link to={`/ticket/${t.code}`} className="btn">{t.name} · {TIER[t.ticket]}{t.paid ? '' : ' (payment pending)'}</Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
