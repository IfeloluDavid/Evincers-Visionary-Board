import { ClipboardCheck, HandCoins, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import Band from '../components/Band';
import { useJourney } from '../JourneyContext';
import { EVENT, daysUntil, formatDateTime } from '../lib';
import type { GrantConfig, MyGrant } from '../types';

export default function Events() {
  const { me } = useJourney();
  const [config, setConfig] = useState<GrantConfig | null>(null);
  const [mine, setMine] = useState<MyGrant | null | undefined>(undefined);

  useEffect(() => {
    api.grantConfig().then(setConfig).catch(() => {});
    api.myGrant().then(setMine).catch(() => setMine(null));
  }, []);

  const days = daysUntil(EVENT.date);
  const dateLabel = new Date(EVENT.date + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  const grantText = !config
    ? 'Loading…'
    : mine?.status === 'submitted'
      ? 'Your application has been received and is under review.'
      : config.window === 'closed'
        ? 'Applications are now closed.'
        : config.window === 'upcoming' && config.opens
          ? `Applications open ${formatDateTime(config.opens)}.`
          : config.closes
            ? `Applications close ${formatDateTime(config.closes)}.`
            : 'Applications are open.';

  const canApply = config?.window === 'open' || !!mine;

  return (
    <>
      <header className="page-head">
        <h1 className="script-title">{EVENT.name.split(' & ')[0]} <span>&amp; {EVENT.name.split(' & ')[1]}</span></h1>
        <p className="muted">{dateLabel}</p>
      </header>

      <section className="event-hero" aria-label="Countdown">
        <div className="countdown">
          <strong>{days > 0 ? days : days === 0 ? 'Today' : '—'}</strong>
          <span>{days > 1 ? 'days to go' : days === 1 ? 'day to go' : days === 0 ? 'is the big night' : 'see you next year'}</span>
        </div>
        <p>
          On the night we present this year&rsquo;s awards and announce the businesses selected for the grant. Apply for
          the grant, and cast your votes for the Evincers who inspire you.
        </p>
      </section>

      <div className="event-cards">
        <section className="card-plain">
          <Band icon={HandCoins} title="Business Grant" hint="For businesses already trading" />
          <p>
            We are supporting established businesses that are ready to grow. Tell us about your track record, show us your
            capacity, and share your plans for expansion.
          </p>
          <p className="muted small">{grantText}</p>
          <div className="actions-left">
            {canApply ? (
              <Link to="/grants" className="btn primary">
                {mine ? (mine.status === 'draft' ? 'Continue my application' : 'View my application') : 'Apply for the grant'}
              </Link>
            ) : (
              <span className="muted small">Check back soon.</span>
            )}
          </div>
        </section>

        <section className="card-plain soon">
          <Band icon={Trophy} title="Awards" hint="Vote for your Evincer" />
          <p>Voting for the awards is opening soon. You will choose your candidate for each award right here.</p>
          <p className="muted small">Coming soon</p>
        </section>

        {me?.isAdmin && (
          <section className="card-plain">
            <Band icon={ClipboardCheck} title="Administrators" hint="Only you can see this" />
            <p>Read grant applications, score them, and prepare the shortlist for the dinner.</p>
            <div className="actions-left">
              <Link to="/admin/grants" className="btn">Review grant applications</Link>
            </div>
          </section>
        )}
      </div>
    </>
  );
}
