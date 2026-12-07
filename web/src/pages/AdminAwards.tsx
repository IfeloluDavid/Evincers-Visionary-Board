import { Download, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import AdminNav from '../components/AdminNav';
import { useJourney } from '../JourneyContext';
import { formatDateTime } from '../lib';
import { useToast } from '../Toast';
import type { AdminAwards as Awards, VoterRow } from '../types';

const STATUS_LABEL = { 'not-verified': 'Not verified', verified: 'Verified, not voted', voted: 'Voted' } as const;
const FILTERS = ['all', 'not-verified', 'verified', 'voted'] as const;
type Filter = (typeof FILTERS)[number];

const csvCell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
function download(name: string, rows: string[][]) {
  const blob = new Blob(['﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

export default function AdminAwards() {
  const { me } = useJourney();
  const toast = useToast();
  const [data, setData] = useState<Awards | null>(null);
  const [voters, setVoters] = useState<VoterRow[] | null>(null);
  const [error, setError] = useState('');
  const [paste, setPaste] = useState('');
  const [importing, setImporting] = useState(false);
  const [report, setReport] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    try {
      const [a, v] = await Promise.all([api.adminAwards(), api.adminVoters()]);
      setData(a);
      setVoters(v);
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
    return (voters ?? []).filter(
      (v) =>
        (filter === 'all' || v.status === filter) &&
        (!q || v.name.toLowerCase().includes(q) || v.phone.includes(q.replace(/\s/g, '')) || (v.claimedEmail ?? '').toLowerCase().includes(q)),
    );
  }, [voters, filter, query]);

  if (!me) return <p className="muted">Loading…</p>;
  if (!me.isAdmin) {
    return (
      <section className="empty">
        <h2 className="script-h">Administrators only</h2>
        <Link to="/events" className="btn">Back</Link>
      </section>
    );
  }

  async function doImport() {
    setImporting(true);
    setReport('');
    try {
      const r = await api.importVoters(paste);
      setReport(
        `Added ${r.added} number${r.added === 1 ? '' : 's'}. ${r.alreadyOnList} already on the list.` +
          (r.invalidCount ? ` ${r.invalidCount} line${r.invalidCount === 1 ? '' : 's'} could not be read: ${r.invalid.join(' | ')}` : ''),
      );
      if (r.added > 0 && r.invalidCount === 0) setPaste('');
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setImporting(false);
    }
  }

  async function act(v: VoterRow, action: 'release' | 'void' | 'remove') {
    const who = v.name || v.phone;
    const ask = {
      release: `Free ${who}'s number? Whoever verified with it will have to verify again.`,
      void: `Cancel ${who}'s ballot? Their votes are removed and they can vote again.`,
      remove: `Remove ${who} from the voters' list?`,
    }[action];
    if (!window.confirm(ask)) return;
    try {
      if (action === 'remove') await api.deleteVoter(v.phone);
      else await api.voterAction(v.phone, action);
      toast({ kind: 'info', title: 'Done' });
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const turnout = data && data.voters.total ? Math.round((data.voters.voted / data.voters.total) * 100) : 0;

  return (
    <>
      <header className="page-head">
        <h1 className="script-title">Awards <span>&amp; Voters</span></h1>
        <p className="muted">Results are visible only to administrators until you announce the winners.</p>
      </header>
      <AdminNav />
      {error && <p className="error banner" role="alert">{error}</p>}

      <section className="stat-row" aria-label="Turnout">
        <div className="stat"><strong>{data?.voters.total ?? '–'}</strong><span>on the voters&rsquo; list</span></div>
        <div className="stat"><strong>{data?.voters.verified ?? '–'}</strong><span>verified</span></div>
        <div className="stat"><strong>{data?.voters.voted ?? '–'}</strong><span>voted</span></div>
        <div className="stat"><strong>{data ? `${turnout}%` : '–'}</strong><span>turnout</span></div>
      </section>

      <section className="stack-lg">
        <h2 className="section-title">Results <button className="btn ghost sm" onClick={() => void load()}><RefreshCw size={14} aria-hidden /> Refresh</button></h2>
        {data?.results.map((c) => {
          const max = Math.max(1, ...c.nominees.map((n) => n.votes));
          const top = Math.max(...c.nominees.map((n) => n.votes));
          const leaders = c.nominees.filter((n) => n.votes === top && top > 0);
          return (
            <div key={c.id} className="card-plain">
              <h3>{c.title} <span className="muted small">· {c.totalVotes} vote{c.totalVotes === 1 ? '' : 's'}</span></h3>
              {[...c.nominees].sort((a, b) => b.votes - a.votes).map((n) => (
                <div key={n.id} className={`bar-row ${leaders.length === 1 && leaders[0]!.id === n.id ? 'lead' : ''}`}>
                  <img src={`/nominees/${n.id}.jpg`} alt="" loading="lazy" />
                  <div className="bar-who"><strong>{n.name}</strong><div className="bar" aria-hidden><span style={{ width: `${(n.votes / max) * 100}%` }} /></div></div>
                  <b>{n.votes}</b>
                </div>
              ))}
              {leaders.length > 1 && <p className="muted small">Tied at the top.</p>}
            </div>
          );
        })}
      </section>

      <section className="card-plain">
        <h2>Voters&rsquo; list</h2>
        <p className="muted small">
          Paste the phone numbers from the church group chat, one person per line, with the name if you have it. Any common
          format works (0901 234 5678, +234 901 234 5678, …). Numbers already on the list are skipped.
        </p>
        <textarea rows={5} placeholder={'0901 234 5678, Ada Okafor\n+234 805 555 0001, Tunde Bello'} value={paste} onChange={(e) => setPaste(e.target.value)} aria-label="Phone numbers to add" />
        <div className="actions-left">
          <button className="btn primary" disabled={importing || !paste.trim()} onClick={() => void doImport()}>{importing ? 'Adding…' : 'Add to the list'}</button>
        </div>
        {report && <p className="notice" role="status">{report}</p>}
      </section>

      <section className="stack-lg">
        <div className="filters">
          <div className="chips" role="group" aria-label="Filter voters">
            {FILTERS.map((f) => (
              <button key={f} className={`chip-btn ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>
                {f === 'all' ? 'All' : STATUS_LABEL[f]}
              </button>
            ))}
          </div>
          <div className="voter-tools">
            <input type="search" placeholder="Search name, number or email" aria-label="Search voters" value={query} onChange={(e) => setQuery(e.target.value)} />
            <button
              className="btn"
              disabled={!voters?.length}
              onClick={() => download('not-yet-voted.csv', [['Name', 'Phone'], ...(voters ?? []).filter((v) => v.status !== 'voted').map((v) => [v.name, v.phone])])}
            >
              <Download size={16} aria-hidden /> Export people yet to vote
            </button>
          </div>
        </div>

        {voters === null ? (
          <p className="muted">Loading…</p>
        ) : shown.length === 0 ? (
          <section className="empty"><p>{voters.length === 0 ? 'No numbers on the list yet. Paste them above.' : 'No one matches.'}</p></section>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Name</th><th>Phone</th><th>Status</th><th>Verified as</th><th>Voted</th><th /></tr>
              </thead>
              <tbody>
                {shown.map((v) => (
                  <tr key={v.phone}>
                    <td><strong>{v.name || '(no name)'}</strong></td>
                    <td>{v.phone}</td>
                    <td><span className={`badge vs-${v.status}`}>{STATUS_LABEL[v.status]}</span></td>
                    <td>{v.claimedName ? <>{v.claimedName}<small className="muted">{v.claimedEmail}</small></> : <span className="muted">–</span>}</td>
                    <td>{v.votedAt ? formatDateTime(v.votedAt) : <span className="muted">–</span>}</td>
                    <td>
                      <div className="cell-actions">
                        {v.status === 'verified' && <button className="btn sm" onClick={() => void act(v, 'release')}>Free number</button>}
                        {v.status === 'voted' && <button className="btn sm" onClick={() => void act(v, 'void')}>Void ballot</button>}
                        {v.status !== 'voted' && <button className="btn ghost sm" onClick={() => void act(v, 'remove')}>Remove</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
