import { Download, ExternalLink, FileText } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import AdminNav from '../components/AdminNav';
import { useJourney } from '../JourneyContext';
import { formatDateTime, money } from '../lib';
import { useToast } from '../Toast';
import { GRANT_CRITERIA, GRANT_TIERS, type AdminGrantDetail, type AdminGrantRow, type GrantCriterion, type GrantStatus, type GrantTier } from '../types';

/** Reviewers are quietly reminded when a business has been trading for less than a year. Applicants are never told. */
const MIN_YEARS = 1;
const isNew = (years: number | null) => years !== null && years < MIN_YEARS;
const tierLabel = (t: GrantTier | null) => (t ? `₦${money(t)}` : '');

const STATUS_LABEL: Record<GrantStatus, string> = {
  draft: 'Draft',
  submitted: 'To review',
  shortlisted: 'Shortlisted',
  selected: 'Selected',
  declined: 'Declined',
};
const FILTERS: (GrantStatus | 'all')[] = ['all', 'submitted', 'shortlisted', 'selected', 'declined'];

const CRITERION_LABEL: Record<GrantCriterion, { title: string; hint: string }> = {
  capacity: { title: 'Capacity', hint: 'What the business can deliver today' },
  progress: { title: 'Progress', hint: 'Growth in the current business' },
  expansion: { title: 'Expansion', hint: 'Quality of the plan and use of funds' },
  customers: { title: 'Customer base', hint: 'Size, loyalty and years trading' },
  references: { title: 'Customer feedback', hint: 'What references say when contacted' },
};

function useAdminGate() {
  const { me } = useJourney();
  if (!me) return 'loading' as const;
  return me.isAdmin ? ('ok' as const) : ('denied' as const);
}

function Denied() {
  return (
    <section className="empty">
      <h2 className="script-h">Administrators only</h2>
      <p>This area is for the church team reviewing grant applications.</p>
      <Link to="/events" className="btn">Back</Link>
    </section>
  );
}

const csvCell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;

function exportCsv(rows: AdminGrantRow[]) {
  const head = ['Reference', 'Business', 'Applicant', 'Email', 'Phone', 'Sector', 'Location', 'Years in business', 'Customers', 'Quick score (of 100)', 'Reviews', 'Average review score', 'Status', 'Tier (naira)'];
  const lines = rows.map((r) => [r.reference, r.businessName, r.applicantName, r.email, r.phone, r.sector, r.location, r.yearsInBusiness, r.customerCount, r.quickScore, r.reviewCount, r.averageScore, STATUS_LABEL[r.status], r.tier ?? ''].map(csvCell).join(','));
  const blob = new Blob(['﻿' + [head.map(csvCell).join(','), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'grant-applications.csv';
  a.click();
  URL.revokeObjectURL(a.href);
}

// ------------------------------------------------------------------------- list

export default function AdminGrants() {
  const gate = useAdminGate();
  const [rows, setRows] = useState<AdminGrantRow[] | null>(null);
  const [max, setMax] = useState(50);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<GrantStatus | 'all'>('all');
  const [sort, setSort] = useState<'score' | 'quick' | 'combined' | 'recent'>('combined');

  useEffect(() => {
    if (gate !== 'ok') return;
    api.adminGrants().then((r) => { setRows(r.grants); setMax(r.maxScore); }).catch((e: Error) => setError(e.message));
  }, [gate]);

  const shown = useMemo(() => {
    const list = (rows ?? []).filter((r) => filter === 'all' || r.status === filter);
    // Combined = the reviewers' average (scaled to 100) and the quick score, weighted equally. Unreviewed applications
    // fall back to their quick score alone so they are not buried.
    const combined = (r: AdminGrantRow) => (r.averageScore == null ? r.quickScore : ((r.averageScore / max) * 100 + r.quickScore) / 2);
    const by = {
      score: (a: AdminGrantRow, b: AdminGrantRow) => (b.averageScore ?? -1) - (a.averageScore ?? -1),
      quick: (a: AdminGrantRow, b: AdminGrantRow) => b.quickScore - a.quickScore,
      combined: (a: AdminGrantRow, b: AdminGrantRow) => combined(b) - combined(a),
      recent: (a: AdminGrantRow, b: AdminGrantRow) => (b.submittedAt ?? '').localeCompare(a.submittedAt ?? ''),
    }[sort];
    return [...list].sort((a, b) => by(a, b) || (a.submittedAt ?? '').localeCompare(b.submittedAt ?? ''));
  }, [rows, filter, sort, max]);

  if (gate === 'loading') return <p className="muted">Loading…</p>;
  if (gate === 'denied') return <Denied />;

  const count = (s: GrantStatus) => (rows ?? []).filter((r) => r.status === s).length;

  return (
    <>
      <header className="page-head">
        <h1 className="script-title">Grant <span>Applications</span></h1>
        <p className="muted">Read, score and shortlist. Applicants cannot see any decision until you announce it.</p>
      </header>
      <AdminNav />

      {error && <p className="error banner" role="alert">{error}</p>}

      <section className="stat-row" aria-label="Summary">
        <div className="stat"><strong>{rows?.length ?? '–'}</strong><span>submitted</span></div>
        <div className="stat"><strong>{rows?.filter((r) => r.reviewCount > 0).length ?? '–'}</strong><span>scored</span></div>
        <div className="stat"><strong>{rows ? count('shortlisted') : '–'}</strong><span>shortlisted</span></div>
        <div className="stat"><strong>{rows ? count('selected') : '–'}</strong><span>selected</span></div>
      </section>

      <div className="filters">
        <div className="chips" role="group" aria-label="Filter by status">
          {FILTERS.map((s) => (
            <button key={s} className={`chip-btn ${filter === s ? 'on' : ''}`} onClick={() => setFilter(s)}>
              {s === 'all' ? 'All' : STATUS_LABEL[s]}
            </button>
          ))}
        </div>
        <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as 'score' | 'quick' | 'combined' | 'recent')}>
          <option value="combined">Best overall (reviews + quick score)</option>
          <option value="score">Highest review score</option>
          <option value="quick">Highest quick score</option>
          <option value="recent">Newest first</option>
        </select>
        <button className="btn" disabled={!rows?.length} onClick={() => exportCsv(shown)}><Download size={16} aria-hidden /> Export CSV</button>
      </div>

      {rows === null && !error ? (
        <p className="muted">Loading…</p>
      ) : shown.length === 0 ? (
        <section className="empty"><p>No applications here yet.</p></section>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Business</th><th>Years</th><th>Customers</th><th>Tier</th><th title="Worked out from the numbers on the form. A guide only.">Quick score</th><th>Review avg</th><th>Mine</th><th>Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.userId}>
                  <td>
                    <Link to={`/admin/grants/${encodeURIComponent(r.userId)}`}><strong>{r.businessName || '(unnamed)'}</strong></Link>
                    <small className="muted">{r.applicantName} · {r.sector || 'no sector'} · {r.reference}</small>
                  </td>
                  <td>{r.yearsInBusiness ?? ''}{isNew(r.yearsInBusiness) && <span className="flag" title="Less than a year trading">New</span>}</td>
                  <td>{money(r.customerCount)}</td>
                  <td>{r.tier ? tierLabel(r.tier) : <span className="muted">–</span>}</td>
                  <td><b>{r.quickScore}</b><small className="muted"> / 100</small></td>
                  <td>{r.averageScore == null ? <span className="muted">unscored</span> : <><b>{r.averageScore}</b><small className="muted"> / {max} ({r.reviewCount})</small></>}</td>
                  <td>{r.myScore ?? <span className="muted">–</span>}</td>
                  <td><span className={`badge st-${r.status}`}>{STATUS_LABEL[r.status]}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

// ----------------------------------------------------------------------- detail

function Block({ title, children }: { title: string; children: string | null | undefined }) {
  if (!children) return null;
  return (
    <section className="block">
      <h3>{title}</h3>
      <p>{children}</p>
    </section>
  );
}

export function AdminGrantDetailPage() {
  const gate = useAdminGate();
  const toast = useToast();
  const { userId = '' } = useParams();
  const [d, setD] = useState<AdminGrantDetail | null>(null);
  const [error, setError] = useState('');
  const [scores, setScores] = useState<Record<GrantCriterion, number>>({ capacity: 5, progress: 5, expansion: 5, customers: 5, references: 5 });
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api.adminGrant(userId);
      setD(r);
      if (r.myReview) { setScores(r.myReview.scores); setNotes(r.myReview.notes); }
    } catch (e) {
      setError((e as Error).message);
    }
  }, [userId]);

  useEffect(() => {
    if (gate === 'ok') void load();
  }, [gate, load]);

  if (gate === 'loading') return <p className="muted">Loading…</p>;
  if (gate === 'denied') return <Denied />;
  if (error) return <><p className="error banner" role="alert">{error}</p><Link to="/admin/grants" className="btn">Back to the list</Link></>;
  if (!d) return <p className="muted">Loading…</p>;

  const a = d.application;
  const total = GRANT_CRITERIA.reduce((n, c) => n + scores[c], 0);

  async function saveReview() {
    setSaving(true);
    try {
      await api.adminReview(userId, scores, notes);
      toast({ kind: 'info', title: 'Your score is saved' });
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function setStatus(status: GrantStatus) {
    try {
      await api.adminSetStatus(userId, { status });
      toast({ kind: 'info', title: `Marked as ${STATUS_LABEL[status].toLowerCase()}` });
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function setTier(tier: GrantTier | null) {
    try {
      await api.adminSetStatus(userId, { tier });
      toast({ kind: 'info', title: tier ? `Tier set to ₦${money(tier)}` : 'Tier cleared' });
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <article className="admin-detail">
      <AdminNav />
      <Link to="/admin/grants" className="back">← All applications</Link>
      <header className="page-head">
        <h1 className="vision-title">{a.businessName || '(unnamed business)'}</h1>
        <p className="muted">
          {a.applicantName} · {a.email} · {a.phone} · ref {a.reference} · submitted {a.submittedAt ? formatDateTime(a.submittedAt) : ''}
        </p>
      </header>

      <div className="detail-grid">
        <div className="stack-lg">
          <section className="facts" aria-label="Key facts">
            <div><span>Years in business</span><strong>{a.yearsInBusiness}{isNew(a.yearsInBusiness) && <span className="flag" title="Less than a year trading">New</span>}</strong></div>
            <div><span>Customers</span><strong>{money(a.customerCount)}</strong></div>
            <div><span>Team</span><strong>{a.teamSize ?? '–'}</strong></div>
            <div><span>Avg monthly sales</span><strong>{a.monthlySales == null ? '–' : `₦${money(a.monthlySales)}`}</strong></div>
            <div><span>Tier</span><strong>{a.tier ? tierLabel(a.tier) : '–'}</strong></div>
          </section>

          <section className="block quick" aria-label="Quick score">
            <h3>Quick score <span className="muted small">worked out from the numbers on the form, a guide only</span></h3>
            <div className="quick-total"><b>{d.quick.total}</b><span> / {d.quick.max}</span></div>
            <ul className="quick-parts">
              {d.quick.parts.map((p) => (
                <li key={p.key}>
                  <span className="q-label">{p.label}</span>
                  <span className="q-detail muted">{p.detail}</span>
                  <span className="q-bar" aria-hidden><i style={{ width: `${(p.points / p.max) * 100}%` }} /></span>
                  <b className="q-pts">{p.points}<small className="muted">/{p.max}</small></b>
                </li>
              ))}
            </ul>
          </section>

          <Block title={`About the business${a.sector ? ` · ${a.sector}` : ''}${a.location ? ` · ${a.location}` : ''}`}>{a.description}</Block>
          <Block title="Customers">{a.customerNotes}</Block>
          <Block title="Their notes on the numbers">{a.numbersNotes}</Block>
          <Block title="Capacity">{a.capacity}</Block>
          <Block title="Progress in the current business">{a.progress}</Block>
          <Block title="Expansion plans">{a.expansion}</Block>
          <Block title="Use of funds">{a.fundUse}</Block>

          <section className="block">
            <h3>Customer references <span className="muted small">(to contact)</span></h3>
            <ul className="refs">
              {a.references.map((r, i) => (
                <li key={i}><strong>{r.name}</strong><span>{r.contact}</span><small className="muted">{r.relationship}</small></li>
              ))}
            </ul>
          </section>

          <section className="block">
            <h3>Video and documents</h3>
            <ul className="links">
              <li><ExternalLink size={16} aria-hidden /> <a href={a.videoUrl} target="_blank" rel="noopener noreferrer">Main video (their story)</a> <small className="muted">{a.videoUrl}</small></li>
              {a.moreVideos.map((v, i) => (
                <li key={i}><ExternalLink size={16} aria-hidden /> <a href={v.url} target="_blank" rel="noopener noreferrer">{v.label || `Extra video ${i + 1}`}</a> <small className="muted">{v.url}</small></li>
              ))}
              {d.files.map((f) => (
                <li key={f.key}>
                  <FileText size={16} aria-hidden /> <a href={f.url}>{f.name}</a> <small className="muted">{f.kind === 'proposal' ? 'proposal' : 'bookkeeping'} · {f.size < 1024 ? '<1' : Math.round(f.size / 1024)} KB</small>
                </li>
              ))}
            </ul>
            <p className="muted tiny">Document links expire after 10 minutes. Refresh the page for new ones.</p>
          </section>
        </div>

        <aside className="scorecard" aria-label="Your score">
          <h2>Your score</h2>
          {GRANT_CRITERIA.map((c) => (
            <label key={c} className="slider">
              <span><strong>{CRITERION_LABEL[c].title}</strong><b>{scores[c]}</b></span>
              <input type="range" min={0} max={10} step={1} value={scores[c]} onChange={(e) => setScores((s) => ({ ...s, [c]: Number(e.target.value) }))} />
              <small className="muted">{CRITERION_LABEL[c].hint}</small>
            </label>
          ))}
          <label>
            <span>Notes <span className="muted">(only reviewers see these)</span></span>
            <textarea rows={3} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
          <div className="total"><span>Your total</span><b>{total} / {d.maxScore}</b></div>
          <button className="btn primary" disabled={saving} onClick={() => void saveReview()}>{saving ? 'Saving…' : d.myReview ? 'Update my score' : 'Save my score'}</button>

          {d.reviews.length > 0 && (
            <div className="others">
              <h3>Reviewers <span className="muted small">average {d.averageScore} / {d.maxScore}</span></h3>
              <ul>
                {d.reviews.map((r) => (
                  <li key={r.reviewerId}><b>{r.total}</b> <span>{r.reviewerEmail}</span>{r.notes && <small className="muted">“{r.notes}”</small>}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="decision">
            <h3>Decision <span className={`badge st-${a.status}`}>{STATUS_LABEL[a.status]}</span></h3>
            <div className="decision-buttons">
              <button className="btn" onClick={() => void setStatus('shortlisted')}>Shortlist</button>
              <button className="btn primary" onClick={() => void setStatus('selected')}>Select</button>
              <button className="btn" onClick={() => void setStatus('declined')}>Decline</button>
              <button className="btn ghost" onClick={() => void setStatus('submitted')}>Reset</button>
            </div>
            <h3>Tier</h3>
            <div className="tier-buttons" role="group" aria-label="Grant tier">
              <button className={`btn sm ${!a.tier ? 'on' : ''}`} onClick={() => void setTier(null)}>None</button>
              {GRANT_TIERS.map((t) => (
                <button key={t} className={`btn sm ${a.tier === t ? 'on' : ''}`} onClick={() => void setTier(t)}>₦{money(t)}</button>
              ))}
            </div>
            <p className="muted tiny">Applicants are not told the decision or the tier. Once a decision is set, they can no longer edit their application.</p>
          </div>
        </aside>
      </div>
    </article>
  );
}
