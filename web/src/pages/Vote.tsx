import { Check, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { DinnerHero, ThankYou } from '../components/Dinner';
import { formatDateTime } from '../lib';
import type { AwardCategory, AwardsInfo, Nominee } from '../types';

const photo = (n: Nominee) => `/nominees/${n.id}.jpg`;

function Steps({ step }: { step: 1 | 2 | 3 }) {
  const items = ['Verify your number', 'Choose your winners', 'Done'];
  return (
    <ol className="v-steps" aria-label="Progress" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
      {items.map((label, i) => (
        <li key={label} className={`v-step ${step === i + 1 ? 'on' : step > i + 1 ? 'done' : ''}`} aria-current={step === i + 1 ? 'step' : undefined}>
          <b>{step > i + 1 ? <Check size={14} aria-hidden /> : i + 1}</b> {label}
        </li>
      ))}
    </ol>
  );
}

function Review({ categories, choices, onBack, onSubmit, busy }: {
  categories: AwardCategory[];
  choices: Record<string, string>;
  onBack: () => void;
  onSubmit: () => void;
  busy: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  const skipped = categories.filter((c) => !choices[c.id]).length;
  return (
    <dialog ref={dialog} className="modal" onClose={onBack}>
      <div className="stack">
        <h2 className="dinner-h">Check your votes</h2>
        <ul className="review-list">
          {categories.map((c) => {
            const n = c.nominees.find((x) => x.id === choices[c.id]);
            return (
              <li key={c.id} className={n ? '' : 'skipped'}>
                {n ? <img src={photo(n)} alt="" /> : <span style={{ width: '3.2rem' }} />}
                <div><small>{c.title}</small><strong>{n ? n.name : 'No vote (skipped)'}</strong></div>
              </li>
            );
          })}
        </ul>
        {skipped > 0 && <p className="muted small">{skipped} award{skipped === 1 ? ' is' : 's are'} skipped. Go back if you would like to choose.</p>}
        <p className="notice"><strong>You cannot change your votes after you submit.</strong></p>
        <div className="actions">
          <button className="btn ghost" onClick={() => dialog.current?.close()} disabled={busy}>Go back</button>
          <button className="btn primary" onClick={onSubmit} disabled={busy}>{busy ? 'Submitting…' : 'Submit my votes'}</button>
        </div>
      </div>
    </dialog>
  );
}

export default function Vote() {
  const [info, setInfo] = useState<AwardsInfo | null>(null);
  const [error, setError] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [reviewing, setReviewing] = useState(false);
  const [justVoted, setJustVoted] = useState(false);

  useEffect(() => {
    api.awards().then(setInfo).catch((e: Error) => setError(e.message));
  }, []);

  async function verify(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await api.verifyVoter(phone);
      setInfo((i) => (i ? { ...i, state: r.state, phone: r.phone } : i));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    setBusy(true);
    setError('');
    try {
      await api.castVotes(choices);
      setReviewing(false);
      setJustVoted(true);
      setInfo((i) => (i ? { ...i, state: 'voted' } : i));
    } catch (err) {
      setReviewing(false);
      setError((err as Error).message);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  }

  if (!info) {
    return (
      <>
        <DinnerHero compact />
        {error ? <p className="error banner" role="alert">{error}</p> : <p className="muted center-text">Loading…</p>}
      </>
    );
  }

  const chosen = Object.keys(choices).length;
  const step = info.state === 'unverified' ? 1 : info.state === 'verified' ? 2 : 3;
  const closedNoVote = info.window === 'closed' && info.state !== 'voted';

  return (
    <article className="stack-lg">
      <DinnerHero compact />
      <h2 className="dinner-h center-text">Vote for your Evincer</h2>
      <Steps step={step} />

      {error && <p className="error banner" role="alert">{error}</p>}

      {info.state === 'voted' && justVoted && (
        <ThankYou title="Thank you for voting!">
          <p>Your votes have been recorded. The winners will be announced at the Dinner &amp; Awards Night on 20 December.</p>
        </ThankYou>
      )}

      {info.state === 'voted' && !justVoted && (
        <section className="thanks">
          <h2>You have already voted</h2>
          <div className="thanks-body"><p>Thank you! The winners will be announced at the Dinner &amp; Awards Night.</p></div>
          <div className="actions-left"><Link to="/" className="btn primary">Go to my Vision Board</Link></div>
        </section>
      )}

      {closedNoVote && (
        <section className="empty">
          <h2 className="script-h">Voting has closed</h2>
          <p>Thank you to everyone who took part. The winners will be announced at the dinner.</p>
        </section>
      )}

      {!closedNoVote && info.state === 'unverified' && (
        <section className="d-card verify">
          <div className="band-icon"><ShieldCheck size={22} aria-hidden /></div>
          <h2 className="dinner-h">Verify to vote</h2>
          <p>
            To keep the vote fair, each person votes once. Enter the phone number you use in the church group chat and we
            will check it against our list.
          </p>
          {info.window === 'upcoming' && info.opens && <p className="notice">Voting opens {formatDateTime(info.opens)}. You can verify now.</p>}
          <form onSubmit={(e) => void verify(e)}>
            <input
              required
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="e.g. 0901 234 5678"
              aria-label="Your phone number"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
            <button className="btn primary" disabled={busy}>{busy ? 'Checking…' : 'Verify my number'}</button>
          </form>
          <p className="muted small">Not on the list? Ask the team to add your number.</p>
        </section>
      )}

      {info.state === 'verified' && (
        <>
          <p className="center-text muted">
            Verified: <strong>{info.phone}</strong>.{' '}
            {info.window === 'upcoming' && info.opens ? <>Voting opens {formatDateTime(info.opens)}.</> : 'Tap a nominee to choose, then review and submit. You may skip any award.'}
          </p>

          <div className="awards-list">
            {info.categories.map((c) => (
              <section key={c.id} className="award" aria-label={c.title}>
                <div className="award-head">
                  <h2>{c.title}</h2>
                  <span>{choices[c.id] ? 'Chosen' : 'Choose one'}</span>
                </div>
                <div className="nominees" role="group" aria-label={c.title}>
                  {c.nominees.map((n) => {
                    const on = choices[c.id] === n.id;
                    return (
                      <button
                        key={n.id}
                        type="button"
                        className={`nominee ${on ? 'on' : ''}`}
                        aria-pressed={on}
                        disabled={info.window === 'upcoming'}
                        onClick={() => setChoices((s) => { const next = { ...s }; if (on) delete next[c.id]; else next[c.id] = n.id; return next; })}
                      >
                        <img src={photo(n)} alt="" loading="lazy" />
                        <span className="tick"><Check size={18} aria-hidden /></span>
                        <span className="name">{n.name}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>

          <div className="vote-bar">
            <span><strong>{chosen}</strong> of {info.categories.length} awards chosen</span>
            <button className="btn primary" disabled={chosen === 0 || info.window !== 'open'} onClick={() => setReviewing(true)}>Review &amp; submit</button>
          </div>
        </>
      )}

      {reviewing && <Review categories={info.categories} choices={choices} busy={busy} onBack={() => setReviewing(false)} onSubmit={() => void submit()} />}
    </article>
  );
}
