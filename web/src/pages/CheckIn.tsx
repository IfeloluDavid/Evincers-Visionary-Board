import { Camera, CameraOff, CircleCheck, CircleX, ImageUp, ScanLine, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import AdminNav from '../components/AdminNav';
import { useJourney } from '../JourneyContext';
import { formatDateTime } from '../lib';
import { codeFromScan, decodeQr, decodeQrFile } from '../scan';
import type { DoorGate, DoorResult, GuestRow, GuestStats } from '../types';

const TIER = { vip: 'VIP', regular: 'Regular' } as const;

const VERDICT: Record<DoorResult['result'], { tone: 'ok' | 'warn' | 'bad'; title: string; line: (g?: DoorResult['guest']) => string }> = {
  allowed: { tone: 'ok', title: 'Welcome in', line: () => 'Checked in. Show them to their seat.' },
  already: { tone: 'warn', title: 'Already checked in', line: (g) => `Admitted at ${g?.checkedInAt ? formatDateTime(g.checkedInAt) : 'an earlier scan'}. Do not let a second person in on this ticket.` },
  unpaid: { tone: 'bad', title: 'Not paid', line: () => 'Payment has not been confirmed for this ticket. Do not admit unless they pay now.' },
  'not-vip': { tone: 'bad', title: 'Not a VIP ticket', line: () => 'This is a Regular ticket. It does not include the VIP area.' },
  unknown: { tone: 'bad', title: 'Ticket not recognised', line: () => 'This code is not on the guest list. Do not admit; send them to the organisers.' },
};

function Verdict({ r, gate, onNext, onPaid, busy }: { r: DoorResult; gate: DoorGate; onNext: () => void; onPaid: () => void; busy: boolean }) {
  const v = VERDICT[r.result];
  const g = r.guest;
  return (
    <section className={`verdict ${v.tone}`} role="alert" aria-live="assertive" data-result={r.result}>
      <div className="verdict-icon" aria-hidden>{v.tone === 'ok' ? <CircleCheck size={44} /> : v.tone === 'warn' ? <TriangleAlert size={44} /> : <CircleX size={44} />}</div>
      <h2>{gate === 'vip' && r.result === 'allowed' ? 'VIP area: allowed' : v.title}</h2>
      {g && (
        <>
          <p className="v-name">{g.name}</p>
          <p className="v-meta"><span className={`badge tk-${g.ticket}`}>{TIER[g.ticket]}</span>{g.table || g.seat ? ` Table ${g.table ?? '–'} · Seat ${g.seat ?? '–'}` : ' No table or seat assigned yet'}</p>
          {g.notes && <p className="v-note">Note: {g.notes}</p>}
        </>
      )}
      <p>{v.line(g)}</p>
      <div className="verdict-actions">
        {r.result === 'unpaid' && g && <button className="btn" disabled={busy} onClick={onPaid}>They paid at the door: mark paid{gate === 'main' ? ' & admit' : ''}</button>}
        <button className="btn primary big" onClick={onNext} autoFocus>Scan next</button>
      </div>
    </section>
  );
}

export default function CheckIn() {
  const { me } = useJourney();
  const [gate, setGate] = useState<DoorGate>('main');
  const [result, setResult] = useState<DoorResult | null>(null);
  const [guests, setGuests] = useState<GuestRow[] | null>(null);
  const [stats, setStats] = useState<GuestStats | null>(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [camera, setCamera] = useState<'off' | 'starting' | 'on' | 'blocked'>('off');
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const last = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const paused = useRef(false);
  const gateRef = useRef(gate);
  gateRef.current = gate;

  const refresh = useCallback(async () => {
    try {
      const r = await api.adminGuests();
      setGuests(r.guests);
      setStats(r.stats);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    if (me?.isAdmin) void refresh();
  }, [me, refresh]);

  const verify = useCallback(
    async (raw: string, markPaid = false) => {
      const code = codeFromScan(raw);
      if (!code) return;
      // the camera sees the same QR for many frames: one scan is one check
      if (!markPaid && last.current.code === code && Date.now() - last.current.at < 4000) return;
      last.current = { code, at: Date.now() };
      paused.current = true;
      setBusy(true);
      setError('');
      try {
        const r = await api.checkIn(code, gateRef.current, markPaid);
        setResult(r);
        navigator.vibrate?.(r.result === 'allowed' ? 80 : [120, 80, 120]);
        void refresh();
      } catch (e) {
        paused.current = false;
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    },
    [refresh],
  );

  const stop = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setCamera('off');
  }, []);

  async function start() {
    setError('');
    setCamera('starting');
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      stream.current = s;
      const el = video.current!;
      el.srcObject = s;
      await el.play();
      setCamera('on');
    } catch {
      setCamera('blocked');
    }
  }

  // read frames while the camera is on and no verdict is showing
  useEffect(() => {
    if (camera !== 'on') return;
    const el = video.current!;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    let raf = 0;
    let lastTry = 0;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      if (paused.current || t - lastTry < 120 || el.readyState < 2 || !el.videoWidth) return;
      lastTry = t;
      const scale = Math.min(1, 720 / el.videoWidth);
      canvas.width = Math.round(el.videoWidth * scale);
      canvas.height = Math.round(el.videoHeight * scale);
      ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
      const found = decodeQr(ctx.getImageData(0, 0, canvas.width, canvas.height));
      if (found) void verify(found);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [camera, verify]);

  useEffect(() => stop, [stop]); // switch the camera off when leaving the page

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const digits = q.replace(/\D/g, '');
    return (guests ?? [])
      .filter((g) => g.name.toLowerCase().includes(q) || g.code.toLowerCase().startsWith(q) || (digits.length >= 4 && (g.phone ?? '').includes(digits.replace(/^0/, ''))))
      .slice(0, 8);
  }, [guests, query]);

  if (!me) return <p className="muted">Loading…</p>;
  if (!me.isAdmin) {
    return (
      <section className="empty">
        <h2 className="script-h">Administrators only</h2>
        <Link to="/events" className="btn">Back</Link>
      </section>
    );
  }

  const next = () => {
    setResult(null);
    last.current = { code: '', at: 0 };
    paused.current = false;
  };

  async function fromPhoto(file: File | undefined) {
    if (!file) return;
    setError('');
    try {
      const raw = await decodeQrFile(file);
      if (raw) await verify(raw);
      else setError('No QR code found in that photo. Try again, closer and in better light.');
    } catch {
      setError('Could not read that image.');
    }
  }

  const paidIn = stats ? `${stats.checkedIn} in · ${Math.max(0, stats.paid - stats.checkedIn)} paid still to arrive` : '';

  return (
    <>
      <header className="page-head">
        <h1 className="script-title">Door <span>Check-in</span></h1>
        <p className="muted">Point the camera at the guest&rsquo;s QR code. Green means admit, red means stop. {paidIn && <b>{paidIn}.</b>}</p>
      </header>
      <AdminNav />
      {error && <p className="error banner" role="alert">{error}</p>}

      <div className="chips" role="group" aria-label="Which door">
        <button className={`chip-btn ${gate === 'main' ? 'on' : ''}`} aria-pressed={gate === 'main'} onClick={() => setGate('main')}>Main entrance (admits)</button>
        <button className={`chip-btn ${gate === 'vip' ? 'on' : ''}`} aria-pressed={gate === 'vip'} onClick={() => setGate('vip')}>VIP area (check only)</button>
      </div>

      {result ? (
        <Verdict r={result} gate={gate} onNext={next} busy={busy} onPaid={() => result.guest && void verify(result.guest.code, true)} />
      ) : (
        <section className="scanner card-plain">
          <div className={`viewfinder ${camera === 'on' ? 'on' : ''}`}>
            <video ref={video} playsInline muted aria-label="Camera view for scanning tickets" />
            {camera !== 'on' && (
              <div className="vf-idle">
                {camera === 'blocked' ? <CameraOff size={34} aria-hidden /> : <Camera size={34} aria-hidden />}
                <p>{camera === 'blocked' ? 'The camera is blocked. Allow camera access for this site in your browser, or scan from a photo below.' : 'Tap Start camera to scan tickets.'}</p>
              </div>
            )}
            {camera === 'on' && <div className="vf-frame" aria-hidden><ScanLine size={28} /></div>}
          </div>
          <div className="actions-left">
            {camera === 'on' ? (
              <button className="btn" onClick={stop}><CameraOff size={16} aria-hidden /> Stop camera</button>
            ) : (
              <button className="btn primary" onClick={() => void start()} disabled={camera === 'starting'}><Camera size={16} aria-hidden /> {camera === 'starting' ? 'Starting…' : 'Start camera'}</button>
            )}
            <label className="btn photo-btn">
              <ImageUp size={16} aria-hidden /> Scan from a photo
              <input type="file" accept="image/*" aria-label="Scan a ticket from a photo or screenshot" onChange={(e) => { void fromPhoto(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
          </div>
        </section>
      )}

      {!result && (
        <section className="card-plain">
          <h2>No QR code? Find the guest</h2>
          <label>
            <span className="sr-only">Search by name, phone number or ticket code</span>
            <input type="search" placeholder="Name, phone number or ticket code" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
          </label>
          {query.trim().length >= 2 && matches.length === 0 && <p className="muted">No one matches.</p>}
          <ul className="guest-list">
            {matches.map((g) => (
              <li key={g.code} className="guest">
                <div className="guest-main">
                  <strong>{g.name}</strong>
                  <span className={`badge tk-${g.ticket}`}>{TIER[g.ticket]}</span>
                  <span className={`badge ${g.paid ? 'gp-paid' : 'gp-unpaid'}`}>{g.paid ? 'Paid' : 'Not paid'}</span>
                  {g.checkedInAt && <span className="badge gp-in">In</span>}
                </div>
                <p className="muted small guest-meta">{g.phone ?? 'no phone'} · Table {g.table ?? '–'} · Seat {g.seat ?? '–'}</p>
                <div className="cell-actions">
                  <button className="btn sm primary" disabled={busy} onClick={() => void verify(g.code)}>{gate === 'vip' ? 'Verify' : 'Check in'}</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
