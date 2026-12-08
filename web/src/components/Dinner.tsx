import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';

/** A five-point star with a gold gradient and a glow, as scattered across the flyer. */
export function Star({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={`star ${className}`} aria-hidden>
      <defs>
        <linearGradient id="starGold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff1b8" />
          <stop offset="0.5" stopColor="#f2c75c" />
          <stop offset="1" stopColor="#b9801f" />
        </linearGradient>
      </defs>
      <path d="M50 4l13 29 31 3-23 21 7 31-28-16-28 16 7-31L6 36l31-3z" fill="url(#starGold)" />
    </svg>
  );
}

/** "DINNER and AWARDS Night": the flyer's title lock-up. */
export function DinnerHero({ compact = false, tagline }: { compact?: boolean; tagline?: ReactNode }) {
  return (
    <header className={`dinner-hero ${compact ? 'compact' : ''}`}>
      <Star className="s1" />
      <Star className="s2" />
      <p className="dh-kicker">Evincers · RCCG Rhema Chapel</p>
      <h1 className="dh-title" aria-label="Dinner and Awards Night">
        <span className="dh-gold dh-big" aria-hidden>Dinner</span>
        <span className="dh-and" aria-hidden>and</span>
        <span className="dh-gold dh-big" aria-hidden>Awards</span>
        <span className="dh-night" aria-hidden>Night</span>
      </h1>
      <p className="dh-glow">Glow Up</p>
      {tagline && <p className="dh-tagline">{tagline}</p>}
    </header>
  );
}

export function Ribbon({ children }: { children: ReactNode }) {
  return (
    <div className="ribbon-wrap">
      <div className="ribbon">{children}</div>
    </div>
  );
}

/**
 * Shown when a member has finished (voting or applying). After a few seconds it takes them to their Vision Board,
 * unless they choose to stay.
 */
export function ThankYou({ title, children, seconds = 12, auto = true }: { title: string; children: ReactNode; seconds?: number; auto?: boolean }) {
  const navigate = useNavigate();
  const [left, setLeft] = useState(seconds);
  const [stay, setStay] = useState(!auto);

  useEffect(() => {
    if (stay) return;
    if (left <= 0) {
      navigate('/');
      return;
    }
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [left, stay, navigate]);

  return (
    <section className="thanks" role="status">
      <Star className="s0" />
      <h2>{title}</h2>
      <div className="thanks-body">{children}</div>
      {auto && (
        <>
          <p className="muted small">
            {stay ? 'You can head to your Vision Board whenever you like.' : `Taking you to your Vision Board in ${left} second${left === 1 ? '' : 's'}…`}
          </p>
          <div className="actions-left">
            <Link to="/" className="btn primary">Go to my Vision Board</Link>
            {!stay && <button className="btn ghost" onClick={() => setStay(true)}>Stay here</button>}
          </div>
        </>
      )}
    </section>
  );
}
