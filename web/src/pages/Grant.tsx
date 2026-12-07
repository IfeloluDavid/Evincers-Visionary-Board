import { Banknote, BarChart3, Building2, FileUp, Phone, Rocket, Video, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api, uploadToStorage } from '../api';
import Band from '../components/Band';
import { formatDateTime } from '../lib';
import { useToast } from '../Toast';
import type { GrantApplication, GrantConfig, GrantFile, GrantReference, MyGrant } from '../types';

interface Form {
  phone: string;
  businessName: string;
  sector: string;
  location: string;
  description: string;
  yearsInBusiness: string;
  customerCount: string;
  customerNotes: string;
  selfRating: number | null;
  teamSize: string;
  monthlyRevenue: string;
  capacity: string;
  progress: string;
  expansion: string;
  amountRequested: string;
  fundUse: string;
  references: GrantReference[];
  videoUrl: string;
  files: GrantFile[];
  confirmed: boolean;
}

const emptyRef = (): GrantReference => ({ name: '', contact: '', relationship: '' });
const EMPTY: Form = {
  phone: '', businessName: '', sector: '', location: '', description: '', yearsInBusiness: '', customerCount: '',
  customerNotes: '', selfRating: null, teamSize: '', monthlyRevenue: '', capacity: '', progress: '', expansion: '',
  amountRequested: '', fundUse: '', references: [emptyRef(), emptyRef(), emptyRef()], videoUrl: '', files: [], confirmed: false,
};

const fromApp = (a: GrantApplication): Form => ({
  phone: a.phone, businessName: a.businessName, sector: a.sector, location: a.location, description: a.description,
  yearsInBusiness: a.yearsInBusiness == null ? '' : String(a.yearsInBusiness),
  customerCount: a.customerCount == null ? '' : String(a.customerCount),
  customerNotes: a.customerNotes, selfRating: a.selfRating,
  teamSize: a.teamSize == null ? '' : String(a.teamSize),
  monthlyRevenue: a.monthlyRevenue, capacity: a.capacity, progress: a.progress, expansion: a.expansion,
  amountRequested: a.amountRequested == null ? '' : String(a.amountRequested),
  fundUse: a.fundUse,
  references: [...a.references, emptyRef(), emptyRef(), emptyRef()].slice(0, 3),
  videoUrl: a.videoUrl, files: a.files, confirmed: a.confirmed,
});

const numOrNull = (s: string) => (s.trim() === '' ? null : Number(s));
const toBody = (f: Form) => ({
  ...f,
  yearsInBusiness: numOrNull(f.yearsInBusiness),
  customerCount: numOrNull(f.customerCount),
  teamSize: numOrNull(f.teamSize),
  amountRequested: numOrNull(f.amountRequested),
  references: f.references.filter((r) => r.name || r.contact || r.relationship),
});

const RATINGS = ['Needs work', 'Fair', 'Good', 'Very good', 'Excellent'];
const ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.csv,.png,.jpg,.jpeg';

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label>
      <span>{label} {hint && <span className="muted">{hint}</span>}</span>
      {children}
    </label>
  );
}

export default function Grant() {
  const toast = useToast();
  const [config, setConfig] = useState<GrantConfig | null>(null);
  const [app, setApp] = useState<MyGrant | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [form, setForm] = useState<Form>(EMPTY);
  const [busy, setBusy] = useState<'draft' | 'submit' | null>(null);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState<{ kind: string; pct: number } | null>(null);
  const proposalInput = useRef<HTMLInputElement>(null);
  const recordsInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    Promise.all([api.grantConfig(), api.myGrant()])
      .then(([c, a]) => {
        setConfig(c);
        setApp(a);
        if (a) setForm(fromApp(a));
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoaded(true));
  }, []);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const setRef = (i: number, k: keyof GrantReference, v: string) =>
    setForm((f) => ({ ...f, references: f.references.map((r, j) => (j === i ? { ...r, [k]: v } : r)) }));

  if (!loaded) return <p className="muted">Loading…</p>;
  if (!config) return <p className="error banner" role="alert">{error || 'Could not load the grant form.'}</p>;

  const submitted = app?.status === 'submitted';
  const locked = !!app?.locked;
  const open = config.window === 'open';
  const readOnly = locked || !open;

  if (!app && !open) {
    return (
      <>
        <header className="page-head"><h1 className="script-title">Business <span>Grant</span></h1></header>
        <section className="empty">
          <h2 className="script-h">{config.window === 'closed' ? 'Applications are closed' : 'Applications have not opened yet'}</h2>
          <p>
            {config.window === 'closed'
              ? 'Thank you to everyone who applied. The selected businesses will be announced at the dinner.'
              : config.opens ? `Applications open ${formatDateTime(config.opens)}.` : 'Please check back soon.'}
          </p>
          <Link to="/events" className="btn">Back to the dinner &amp; awards</Link>
        </section>
      </>
    );
  }

  async function save(submit: boolean) {
    setBusy(submit ? 'submit' : 'draft');
    setError('');
    try {
      const saved = await api.saveGrant({ ...toBody(form), submit });
      setApp(saved);
      setForm(fromApp(saved));
      toast({ kind: 'info', title: submit ? 'Application submitted' : 'Draft saved', body: submit ? 'Thank you. You can still edit it until applications close.' : undefined });
      if (submit) window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError((err as Error).message);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(null);
    }
  }

  async function addFile(kind: 'proposal' | 'records', file: File | undefined) {
    if (!file || !config) return;
    setError('');
    if (file.size > config.maxUploadMb * 1024 * 1024) return setError(`“${file.name}” is larger than ${config.maxUploadMb} MB.`);
    setUploading({ kind, pct: 0 });
    try {
      const ticket = await api.grantUploadTicket({ name: file.name, contentType: file.type, size: file.size, kind });
      await uploadToStorage(ticket, file, (pct) => setUploading({ kind, pct }));
      const added: GrantFile = { key: ticket.key, name: file.name, size: file.size, kind };
      // A new proposal replaces the old one; records accumulate.
      const files = [...form.files.filter((f) => (kind === 'proposal' ? f.kind !== 'proposal' : true)), added];
      await persistFiles(files);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(null);
      if (proposalInput.current) proposalInput.current.value = '';
      if (recordsInput.current) recordsInput.current.value = '';
    }
  }

  /** Remember attachments on the server straight away so they survive a refresh. */
  async function persistFiles(files: GrantFile[]) {
    const previous = form.files;
    set('files', files);
    try {
      const saved = await api.saveGrant({ files });
      setApp(saved);
    } catch (err) {
      set('files', previous);
      throw err;
    }
  }

  const proposal = form.files.find((f) => f.kind === 'proposal');
  const records = form.files.filter((f) => f.kind === 'records');

  return (
    <article className="grant">
      <header className="page-head">
        <h1 className="script-title">Business <span>Grant</span></h1>
        <p className="muted">
          {open && config.closes ? `Applications close ${formatDateTime(config.closes)}.` : 'Apply to be considered for the church business grant.'}
        </p>
      </header>

      {submitted && !locked && open && (
        <p className="notice" role="status">
          <strong>Your application has been submitted.</strong> You can still make changes until applications close. We will
          announce the selected businesses at the dinner.
        </p>
      )}
      {(locked || (submitted && !open)) && (
        <p className="notice" role="status">
          <strong>Your application is under review</strong> and can no longer be edited. The selected businesses will be
          announced at the dinner.
        </p>
      )}
      {error && <p className="error banner" role="alert">{error}</p>}

      <section className="card-plain look-for">
        <h2>What we are looking for</h2>
        <ul>
          <li><b>An established business.</b> You must already be trading (at least {config.minYears} year), not just starting.</li>
          <li><b>Capacity.</b> Show us what your business can do today.</li>
          <li><b>Progress.</b> How has the business grown recently?</li>
          <li><b>Expansion.</b> Where will this grant take you next?</li>
        </ul>
        <p className="muted small">
          You will need a link to a short video, a proposal document, and (if you can) your bookkeeping records. We may
          contact customers you name to hear how the business is doing.
        </p>
      </section>

      <form className="stack-lg" onSubmit={(e: FormEvent) => { e.preventDefault(); void save(true); }}>
        <fieldset className="grant-set" disabled={readOnly}>
          <section className="card-plain">
            <Band icon={Building2} title="About your business" hint="The basics" />
            <div className="row">
              <Field label="Business name"><input value={form.businessName} maxLength={120} onChange={(e) => set('businessName', e.target.value)} /></Field>
              <Field label="Sector" hint="(e.g. catering, fashion, farming)"><input value={form.sector} maxLength={80} onChange={(e) => set('sector', e.target.value)} /></Field>
            </div>
            <div className="row">
              <Field label="Where are you based?"><input value={form.location} maxLength={120} onChange={(e) => set('location', e.target.value)} /></Field>
              <Field label="Phone number"><input type="tel" value={form.phone} maxLength={30} onChange={(e) => set('phone', e.target.value)} /></Field>
            </div>
            <Field label="What does your business do?"><textarea rows={4} maxLength={2000} value={form.description} onChange={(e) => set('description', e.target.value)} /></Field>
          </section>

          <section className="card-plain">
            <Band icon={BarChart3} title="Your track record" hint="How long, and how many customers?" />
            <div className="row">
              <Field label="Years in this business" hint={`(at least ${config.minYears})`}>
                <input type="number" min={0} step="0.5" inputMode="decimal" value={form.yearsInBusiness} onChange={(e) => set('yearsInBusiness', e.target.value)} />
              </Field>
              <Field label="Current number of customers">
                <input type="number" min={0} step={1} inputMode="numeric" value={form.customerCount} onChange={(e) => set('customerCount', e.target.value)} />
              </Field>
            </div>
            <Field label="Tell us about your customers" hint="(who they are, how many are regulars)">
              <textarea rows={3} maxLength={1000} value={form.customerNotes} onChange={(e) => set('customerNotes', e.target.value)} />
            </Field>
            <fieldset className="field">
              <legend>How would your customers rate your business?</legend>
              <div className="rating" role="radiogroup">
                {RATINGS.map((label, i) => (
                  <label key={label} className={form.selfRating === i + 1 ? 'on' : ''}>
                    <input type="radio" name="rating" checked={form.selfRating === i + 1} onChange={() => set('selfRating', i + 1)} />
                    <strong>{i + 1}</strong>
                    <small>{label}</small>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="row">
              <Field label="People working in the business" hint="(including you)">
                <input type="number" min={0} step={1} inputMode="numeric" value={form.teamSize} onChange={(e) => set('teamSize', e.target.value)} />
              </Field>
              <Field label="Typical monthly sales" hint="(a range is fine)">
                <input value={form.monthlyRevenue} maxLength={60} onChange={(e) => set('monthlyRevenue', e.target.value)} />
              </Field>
            </div>
          </section>

          <section className="card-plain">
            <Band icon={Rocket} title="Capacity, progress & expansion" hint="Show us what you can do" />
            <Field label="Display your capacity" hint="(what can the business deliver today? equipment, team, output)">
              <textarea rows={4} maxLength={2000} value={form.capacity} onChange={(e) => set('capacity', e.target.value)} />
            </Field>
            <Field label="Progress in the current business" hint="(what has changed in the last 12 months?)">
              <textarea rows={4} maxLength={2000} value={form.progress} onChange={(e) => set('progress', e.target.value)} />
            </Field>
            <Field label="Expansion plans" hint="(where will the business go next?)">
              <textarea rows={4} maxLength={2000} value={form.expansion} onChange={(e) => set('expansion', e.target.value)} />
            </Field>
            <div className="row">
              <Field label="Amount you are requesting"><input type="number" min={0} inputMode="numeric" value={form.amountRequested} onChange={(e) => set('amountRequested', e.target.value)} /></Field>
              <span />
            </div>
            <Field label="What would the funds be used for?"><textarea rows={3} maxLength={1500} value={form.fundUse} onChange={(e) => set('fundUse', e.target.value)} /></Field>
          </section>

          <section className="card-plain">
            <Band icon={Phone} title="Customer references" hint="At least two we can contact" />
            {form.references.map((r, i) => (
              <div key={i} className="ref-row">
                <Field label={i === 0 ? 'Name' : ' '}><input aria-label={`Reference ${i + 1} name`} placeholder={`Customer ${i + 1}`} value={r.name} maxLength={80} onChange={(e) => setRef(i, 'name', e.target.value)} /></Field>
                <Field label={i === 0 ? 'Phone or email' : ' '}><input aria-label={`Reference ${i + 1} contact`} value={r.contact} maxLength={80} onChange={(e) => setRef(i, 'contact', e.target.value)} /></Field>
                <Field label={i === 0 ? 'Their relationship to you' : ' '}><input aria-label={`Reference ${i + 1} relationship`} placeholder="e.g. regular customer" value={r.relationship} maxLength={80} onChange={(e) => setRef(i, 'relationship', e.target.value)} /></Field>
              </div>
            ))}
            <p className="muted small">With your permission, we may contact these customers to ask how the business is doing.</p>
          </section>

          <section className="card-plain">
            <Band icon={Video} title="Your video" hint="Show us the business" />
            <Field label="Link to your video" hint="(YouTube, Google Drive, Instagram, etc. Make sure anyone with the link can view it)">
              <input type="url" placeholder="https://…" value={form.videoUrl} maxLength={500} onChange={(e) => set('videoUrl', e.target.value)} />
            </Field>
          </section>

          <section className="card-plain">
            <Band icon={FileUp} title="Your documents" hint={`PDF, Word, Excel, CSV or images · up to ${config.maxUploadMb} MB each`} />

            <div className="upload">
              <div>
                <strong>Business proposal</strong> <span className="muted small">(required)</span>
                {proposal ? (
                  <p className="file"><span>{proposal.name}</span><button type="button" className="icon" aria-label="Remove proposal" disabled={readOnly} onClick={() => void persistFiles(form.files.filter((f) => f !== proposal)).catch((e: Error) => setError(e.message))}><X size={16} aria-hidden /></button></p>
                ) : (
                  <p className="muted small">No file chosen yet.</p>
                )}
              </div>
              <input ref={proposalInput} type="file" accept={ACCEPT} hidden onChange={(e) => void addFile('proposal', e.target.files?.[0])} />
              <button type="button" className="btn" disabled={readOnly || uploading !== null} onClick={() => proposalInput.current?.click()}>
                {proposal ? 'Replace' : 'Choose file'}
              </button>
            </div>
            {uploading?.kind === 'proposal' && <progress max={100} value={uploading.pct} aria-label="Uploading proposal" />}

            <div className="upload">
              <div>
                <strong>Bookkeeping records</strong> <span className="muted small">(recommended; statements, sales ledger, receipts)</span>
                {records.length === 0 && <p className="muted small">No files chosen yet.</p>}
                {records.map((f) => (
                  <p key={f.key} className="file"><span>{f.name}</span><button type="button" className="icon" aria-label={`Remove ${f.name}`} disabled={readOnly} onClick={() => void persistFiles(form.files.filter((x) => x !== f)).catch((e: Error) => setError(e.message))}><X size={16} aria-hidden /></button></p>
                ))}
              </div>
              <input ref={recordsInput} type="file" accept={ACCEPT} hidden onChange={(e) => void addFile('records', e.target.files?.[0])} />
              <button type="button" className="btn" disabled={readOnly || uploading !== null || records.length >= 4} onClick={() => recordsInput.current?.click()}>
                Add a file
              </button>
            </div>
            {uploading?.kind === 'records' && <progress max={100} value={uploading.pct} aria-label="Uploading records" />}
            <p className="muted small">Your documents are stored privately. Only the church administrators reviewing the grant can open them.</p>
          </section>

          <section className="card-plain">
            <Band icon={Banknote} title="Confirm and submit" />
            <label className="check">
              <input type="checkbox" checked={form.confirmed} onChange={(e) => set('confirmed', e.target.checked)} />
              <span>I confirm that the information I have given is true, and I agree that the church may contact my customers and references.</span>
            </label>
          </section>
        </fieldset>

        {!readOnly && (
          <div className="actions sticky-actions">
            <button type="button" className="btn" disabled={busy !== null || uploading !== null} onClick={() => void save(false)}>
              {busy === 'draft' ? 'Saving…' : 'Save draft'}
            </button>
            <button className="btn primary" disabled={busy !== null || uploading !== null}>
              {busy === 'submit' ? 'Submitting…' : submitted ? 'Save changes' : 'Submit application'}
            </button>
          </div>
        )}
      </form>
    </article>
  );
}
