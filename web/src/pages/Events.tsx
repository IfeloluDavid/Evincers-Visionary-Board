import { CalendarDays, ClipboardCheck, HandCoins, MapPin, Phone, Shirt, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { DinnerHero, Ribbon } from '../components/Dinner';
import { useJourney } from '../JourneyContext';
import { EVENT, daysUntil, formatDateTime, money } from '../lib';
import type { AwardsInfo, GrantConfig, MyGrant } from '../types';

export default function Events() {
  const { me } = useJourney();
  const [grant, setGrant] = useState<GrantConfig | null>(null);
  const [mine, setMine] = useState<MyGrant | null | undefined>(undefined);
  const [awards, setAwards] = useState<AwardsInfo | null>(null);

  useEffect(() => {
    api.grantConfig().then(setGrant).catch(() => {});
    api.myGrant().then(setMine).catch(() => setMine(null));
    api.publicAwards().then(setAwards).catch(() => {});
  }, []);

  const days = daysUntil(EVENT.date);
  const dateLabel = new Date(EVENT.date + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  const grantText = !grant
    ? ''
    : mine?.status === 'submitted'
      ? mine.locked || grant.window !== 'open' || !grant.editsOpen
        ? 'Your application has been received and is under review.'
        : `Your application has been received. You can still edit it${grant.editsCloses ?? grant.closes ? ` until ${formatDateTime((grant.editsCloses ?? grant.closes)!)}` : ' until applications close'}.`
      : grant.window === 'closed'
        ? 'Applications are now closed.'
        : grant.window === 'upcoming' && grant.opens
          ? `Applications open ${formatDateTime(grant.opens)}.`
          : grant.closes
            ? `Applications close ${formatDateTime(grant.closes)}.`
            : 'Applications are open.';
  const canApply = grant?.window === 'open' || !!mine;

  const awardsText = !awards
    ? ''
    : awards.window === 'closed'
        ? 'Voting has closed.'
        : awards.window === 'upcoming' && awards.opens
          ? `Voting opens ${formatDateTime(awards.opens)}.`
          : awards.closes
            ? `Voting closes ${formatDateTime(awards.closes)}.`
            : 'Voting is open.';
  const canVote = awards && awards.window !== 'closed';

  return (
    <>
      <DinnerHero />

      <Ribbon>{days > 1 ? `${days} days to go` : days === 1 ? 'Tomorrow!' : days === 0 ? 'Tonight!' : 'See you next year'}</Ribbon>
      <p className="center-text muted">{dateLabel}</p>

      <div className="d-cards">
        <section className={`d-card ${canVote ? 'live' : ''}`}>
          <div className="band-icon"><Trophy size={22} aria-hidden /></div>
          <h2 className="dinner-h">Vote for your Evincer</h2>
          <p>Choose the Evincers who inspire you in each award category. No account needed: just the phone number you use in the church group chat. Everyone on the list gets one ballot.</p>
          <p className="muted small">{awardsText}</p>
          <div className="actions-left">
            {canVote ? <Link to="/vote" className="btn primary">Vote now</Link> : null}
          </div>
        </section>

        <section className={`d-card ${canApply ? 'live' : ''}`}>
          <div className="band-icon"><HandCoins size={22} aria-hidden /></div>
          <h2 className="dinner-h">Business Grant</h2>
          <p>
            We are supporting businesses that are ready to grow. Tell us your story, show us your capacity, and share your
            plans for expansion. Grants come in three tiers: ₦100,000, ₦70,000 and ₦50,000.
          </p>
          <p className="muted small">{grantText}</p>
          <div className="actions-left">
            {canApply ? (
              <Link to="/grants" className="btn primary">
                {mine ? (mine.status === 'draft' ? 'Continue my application' : mine.locked || grant?.window !== 'open' || !grant.editsOpen ? 'View my application' : 'View or edit my application') : 'Apply for the grant'}
              </Link>
            ) : null}
          </div>
        </section>

        {me?.isAdmin && (
          <section className="d-card">
            <div className="band-icon"><ClipboardCheck size={22} aria-hidden /></div>
            <h2 className="dinner-h">Administrators</h2>
            <p>Review and score grant applications, and manage the voters&rsquo; list and results.</p>
            <div className="actions-left">
              <Link to="/admin/grants" className="btn">Grant applications</Link>
              <Link to="/admin/awards" className="btn">Awards &amp; voters</Link>
            </div>
          </section>
        )}
      </div>

      <section className="d-card" aria-label="Event details">
        <h2 className="dinner-h">The night</h2>
        <div className="d-info">
          <div>
            <span className="disc"><CalendarDays size={22} aria-hidden /></span>
            <div><h3>When</h3><p>{dateLabel}<br />{EVENT.time}</p></div>
          </div>
          <div>
            <span className="disc"><MapPin size={22} aria-hidden /></span>
            <div><h3>Where</h3><p>{EVENT.venue.map((l, i) => <span key={l}>{l}{i < EVENT.venue.length - 1 && <br />}</span>)}</p></div>
          </div>
          <div>
            <span className="disc"><Shirt size={22} aria-hidden /></span>
            <div><h3>Dress code</h3><p>{EVENT.dressCode}</p></div>
          </div>
        </div>
      </section>

      <section className="d-card" aria-label="Tickets">
        <h2 className="dinner-h">Tickets</h2>
        <div className="tickets">
          <div className="ticket regular"><span className="tier">Regular</span><span className="price">₦{money(EVENT.tickets.regular)}</span><small>Dinner &amp; Awards Night</small></div>
          <div className="ticket"><span className="tier">VIP</span><span className="price">₦{money(EVENT.tickets.vip)}</span><small>Dinner &amp; Awards Night</small></div>
        </div>
        <p className="d-note"><Phone size={16} aria-hidden /> Send your payment receipt immediately after payment.</p>
        <p className="muted small">For enquiries and sponsorship, call:</p>
        <div className="pills">
          {EVENT.enquiries.map((n) => <a key={n} className="phone-pill" href={`tel:${n.replace(/\s/g, '')}`}>{n}</a>)}
        </div>
      </section>
    </>
  );
}
