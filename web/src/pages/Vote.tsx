import { Check, HandCoins, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import * as auth from '../auth';
import { useAuth } from '../AuthContext';
import { DinnerHero, ThankYou } from '../components/Dinner';
import { PhaseLine, VoteSchedule } from '../components/Schedule';
import { formatFull } from '../lib';
import type { AwardCategory, AwardsInfo, Nominee } from '../types';

const photo = (n: Nominee) => `/nominees/${n.id}.jpg`;

/** Said to every voter, before they enter their number and again before they submit. */
const PRIVACY =
  'Your votes are confidential. Nobody can see who you chose; only the totals are counted. Your number is used only to check you are on the list and to allow one vote each.';

function Steps({ step }: { step: 1 | 2 | 3 }) {
  const items = ['Your number', 'Choose', 'Done'];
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
        <p className="muted small">{PRIVACY}</p>
        <div className="actions">
          <button className="btn ghost" onClick={() => dialog.current?.close()} disabled={busy}>Go back</button>
          <button className="btn primary" onClick={onSubmit} disabled={busy}>{busy ? 'Submitting…' : 'Submit my votes'}</button>
        </div>
      </div>
    </dialog>
  );
}

/** After voting: points people to the business grant while it is still open. */
function GrantPointer({ grant, signedIn }: { grant: NonNullable<AwardsInfo['grant']>; signedIn: boolean }) {
  return (
    <section className="d-card grant-pointer" aria-label="Business grant">
      <div className="band-icon"><HandCoins size={22} aria-hidden /></div>
      <h2 className="dinner-h">Run a business? Apply for the grant</h2>
      <p>
        We are supporting businesses that are ready to grow. Grants come in three tiers: ₦100,000, ₦70,000 and ₦50,000.
        {!signedIn && ' You will need a free account to apply; it takes about 30 seconds.'}
      </p>
      <p className="muted small">
        <PhaseLine opens={grant.opens} closes={grant.closes} opensText="Applications open" closesText="Applications close" closedText="Applications are closed" />
      </p>
      <div className="actions-left">
        <Link to="/grants" className="btn primary">Apply for the business grant</Link>
        {signedIn && <Link to="/" className="btn ghost">Go to my Vision Board</Link>}
      </div>
    </section>
  );
}

/** Offered once the votes are in: one short form that also opens their personal Vision Board. */
function AccountInvite() {
  const { setSession } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [needsCode, setNeedsCode] = useState(false);

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (await auth.signUp(email, password, name)) {
        setSession(await auth.signIn(email, password));
        navigate('/');
      } else {
        setNeedsCode(true);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (needsCode) {
    return (
      <section className="d-card">
        <h2 className="dinner-h">Check your email</h2>
        <p>We sent a code to {email}. <Link to="/login">Sign in</Link> to enter it and open your Vision Board.</p>
      </section>
    );
  }
  return (
    <section className="d-card invite" aria-label="Create your Vision Board account">
      <h2 className="dinner-h">Your own Vision Board</h2>
      <p>Write down your goals, break them into steps and track your progress through the season. It is free, takes about 30 seconds, and you will not have to sign up again later.</p>
      <form className="stack" onSubmit={(e) => void create(e)}>
        <label>Your name<input required maxLength={60} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Email<input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>
          Password
          <input required type="password" minLength={10} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <small className="muted">At least 10 characters, with upper and lower case letters and a number.</small>
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions-left">
          <button className="btn primary" disabled={busy}>{busy ? 'One moment…' : 'Create my account'}</button>
          <Link to="/login" className="btn ghost">I already have an account</Link>
        </div>
      </form>
    </section>
  );
}

/** Public page: anyone can open it, and a phone number on the church group list is all that is needed to vote. */
export default function Vote() {
  const [info, setInfo] = useState<AwardsInfo | null>(null);
  const [error, setError] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  /** The number the voter proved. Kept only in this page's memory. */
  const [phone, setPhone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [reviewing, setReviewing] = useState(false);
  const [done, setDone] = useState(false);
  const { session } = useAuth();
  /** Signed-in members who have already applied do not need the reminder. */
  const [applied, setApplied] = useState(false);
  useEffect(() => {
    if (done && session) api.myGrant().then((g) => setApplied(!!g && g.status !== 'draft')).catch(() => {});
  }, [done, session]);

  useEffect(() => {
    api.publicAwards().then(setInfo).catch((e: Error) => setError(e.message));
  }, []);

  async function enter(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await api.checkNumber(phoneInput);
      setInfo((i) => (i ? { ...i, window: r.window } : i));
      setPhone(phoneInput);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!phone) return;
    setBusy(true);
    setError('');
    try {
      await api.castVotes(phone, choices);
      setReviewing(false);
      setDone(true);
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

  const showGrant = done && info.grant?.window === 'open' && !applied;
  const chosen = Object.keys(choices).length;
  const step = done ? 3 : phone ? 2 : 1;
  const closed = info.window === 'closed' && !done;

  return (
    <article className="stack-lg">
      <DinnerHero compact />
      <h2 className="dinner-h center-text">Vote for your Evincer</h2>
      <VoteSchedule opens={info.opens} closes={info.closes} onPhaseChange={() => void api.publicAwards().then(setInfo).catch(() => {})} />
      {!closed && <Steps step={step} />}

      {error && <p className="error banner" role="alert">{error}</p>}

      {done && (
        <ThankYou title="Thank you for voting!" auto={!!session && !showGrant}>
          <p>Your votes have been recorded. Thank you for helping us celebrate excellence among the Evincers.</p>
          <p>The winners will be announced at the Dinner &amp; Awards Night on Sunday 20th December 2026.</p>
          <p className="muted small">While you are here, why not write down your own vision for the season ahead?</p>
        </ThankYou>
      )}
      {done && showGrant && info.grant && <GrantPointer grant={info.grant} signedIn={!!session} />}
      {done && !session && <AccountInvite />}

      {closed && (
        <section className="empty">
          <h2 className="script-h">Voting has closed</h2>
          <p>Thank you to everyone who took part. The winners will be announced at the dinner.</p>
          <Link to="/" className="btn">Go to my Vision Board</Link>
        </section>
      )}

      {!closed && !done && !phone && (
        <section className="d-card verify">
          <div className="band-icon"><ShieldCheck size={22} aria-hidden /></div>
          <h2 className="dinner-h">Enter your phone number</h2>
          <p>No account needed. Enter the phone number you use in the church group chat, and we will check it against our list. Each number can vote once.</p>
          {info.window === 'upcoming' && info.opens && <p className="notice">Voting has not opened yet, but you can check your number now.</p>}
          <form onSubmit={(e) => void enter(e)}>
            <input
              required
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="e.g. 0901 234 5678"
              aria-label="Your phone number"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
            />
            <button className="btn primary" disabled={busy}>{busy ? 'Checking…' : 'Continue'}</button>
          </form>
          <p className="privacy">{PRIVACY}</p>
          <p className="muted small">Not on the list? Ask the team to add your number.</p>
        </section>
      )}

      {!closed && !done && phone && (
        <>
          <p className="center-text muted">
            Your number is on the list. {info.window === 'upcoming' && info.opens ? <>Voting opens {formatFull(info.opens)}.</> : 'Tap a nominee to choose, then review and submit. You may skip any award.'}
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
          <p className="privacy">{PRIVACY}</p>
        </>
      )}

      {reviewing && <Review categories={info.categories} choices={choices} busy={busy} onBack={() => setReviewing(false)} onSubmit={() => void submit()} />}
    </article>
  );
}
