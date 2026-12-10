import { Check } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { EVENT, countdownParts, formatClock, formatFull, formatLongDay, humanCountdown, phaseAt, type Phase } from '../lib';

/** A clock that re-renders every `ms` milliseconds. */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** Calls `onChange` once each time the window moves to a new phase (so the page can ask the server again). */
function usePhaseChange(phase: Phase, onChange?: () => void) {
  const last = useRef(phase);
  useEffect(() => {
    if (last.current !== phase) {
      last.current = phase;
      onChange?.();
    }
  }, [phase, onChange]);
}

/** One line: "Voting closes in 1 day 20 hours · Monday 14th December 2026, 08:00 WAT". */
export function PhaseLine({ opens, closes, opensText, closesText, closedText }: {
  opens: string | null;
  closes: string | null;
  opensText: string;
  closesText: string;
  closedText: string;
}) {
  const now = useNow(30_000);
  const phase = phaseAt(now, opens, closes);
  if (phase === 'closed') return <>{closedText}</>;
  if (phase === 'upcoming' && opens) return <>{opensText} in <strong>{humanCountdown(Date.parse(opens) - now)}</strong> · {formatFull(opens)}</>;
  if (closes) return <>{closesText} in <strong>{humanCountdown(Date.parse(closes) - now)}</strong> · {formatFull(closes)}</>;
  return <>{closedText === 'Voting has closed' ? 'Voting is open.' : 'Open now.'}</>;
}

function Boxes({ ms }: { ms: number }) {
  const { days, hours, minutes, seconds } = countdownParts(ms);
  const two = (n: number) => String(n).padStart(2, '0');
  return (
    <div className="cd" aria-hidden>
      {[[days, 'days'], [hours, 'hours'], [minutes, 'minutes'], [seconds, 'seconds']].map(([n, l]) => (
        <div key={l}><b>{typeof n === 'number' && l === 'days' ? n : two(n as number)}</b><span>{l}</span></div>
      ))}
    </div>
  );
}

/** The voting timeline: where we are now, a live countdown, and the three dates that matter, in full. */
export function VoteSchedule({ opens, closes, onPhaseChange }: { opens: string | null; closes: string | null; onPhaseChange?: () => void }) {
  const now = useNow(1000);
  const phase = phaseAt(now, opens, closes);
  usePhaseChange(phase, onPhaseChange);
  if (!opens && !closes) return null;
  const hours = opens && closes ? Math.round((Date.parse(closes) - Date.parse(opens)) / 3_600_000) : null;
  const target = phase === 'upcoming' ? opens : phase === 'open' ? closes : null;
  const announce = EVENT.date + 'T16:00:00+01:00';
  const state = (step: 'open' | 'close' | 'win') => {
    if (step === 'open') return phase === 'upcoming' ? 'next' : 'done';
    if (step === 'close') return phase === 'closed' ? 'done' : phase === 'open' ? 'next' : 'later';
    return 'later';
  };

  return (
    <section className="sched" aria-label="Voting timeline">
      <div className={`sched-now ${phase}`}>
        <p className="sched-label">
          {phase === 'upcoming' ? 'Voting opens in' : phase === 'open' ? 'Voting is open. It closes in' : 'Voting has closed'}
        </p>
        {target && <Boxes ms={Date.parse(target) - now} />}
        {target && <p className="sr-only" role="status">{humanCountdown(Date.parse(target) - now)}</p>}
      </div>

      <ol className="tl">
        {opens && (
          <li className={state('open')}>
            <i aria-hidden>{state('open') === 'done' ? <Check size={14} /> : null}</i>
            <div>
              <small>Voting opens</small>
              <strong>{formatLongDay(opens)}</strong>
              <span>at {formatClock(opens)} (WAT)</span>
            </div>
          </li>
        )}
        {closes && (
          <li className={state('close')}>
            <i aria-hidden>{state('close') === 'done' ? <Check size={14} /> : null}</i>
            <div>
              <small>Voting closes</small>
              <strong>{formatLongDay(closes)}</strong>
              <span>at {formatClock(closes)} (WAT){hours ? ` · open for ${hours} hours` : ''}</span>
            </div>
          </li>
        )}
        <li className="later">
          <i aria-hidden />
          <div>
            <small>Winners announced</small>
            <strong>{formatLongDay(announce)}</strong>
            <span>at the Dinner &amp; Awards Night</span>
          </div>
        </li>
      </ol>
      <p className="muted small sched-foot">All times are Nigerian time (WAT, UTC+1) on the 24-hour clock, so 08:00 is 8 in the morning and 20:00 is 8 in the evening.</p>
    </section>
  );
}
