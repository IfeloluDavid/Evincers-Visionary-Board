import { Banknote, BarChart3, Building2, Calculator, FileUp, Phone, Plus, Rocket, Video, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api, uploadToStorage } from '../api';
import Band from '../components/Band';
import { DinnerHero, ThankYou } from '../components/Dinner';
import { formatDateTime } from '../lib';
import { useToast } from '../Toast';
import type { GrantApplication, GrantConfig, GrantFile, GrantReference, GrantVideo, MyGrant, RecordKeeping, Registration, YesNo } from '../types';

interface Form {
  phone: string;
  businessName: string;
  sector: string;
  location: string;
  description: string;
  yearsInBusiness: string;
  customerCount: string;
  customerNotes: string;
  teamSize: string;
  monthlySales: string;
  salesGrowthPct: string;
  repeatCustomerPct: string;
  capacityUsedPct: string;
  recordKeeping: RecordKeeping | '';
  registration: Registration | '';
  bankAccount: YesNo | '';
  newJobs: string;
  ownContribution: string;
  capacity: string;
  progress: string;
  expansion: string;
  fundUse: string;
  references: GrantReference[];
  videoUrl: string;
  moreVideos: GrantVideo[];
  files: GrantFile[];
  confirmed: boolean;
}

const MAX_MORE_VIDEOS = 4;
const emptyRef = (): GrantReference => ({ name: '', contact: '', relationship: '' });
const EMPTY: Form = {
  phone: '', businessName: '', sector: '', location: '', description: '', yearsInBusiness: '', customerCount: '',
  customerNotes: '', teamSize: '', monthlySales: '', salesGrowthPct: '', repeatCustomerPct: '', capacityUsedPct: '',
  recordKeeping: '', registration: '', bankAccount: '', newJobs: '', ownContribution: '', capacity: '', progress: '', expansion: '', fundUse: '',
  references: [emptyRef(), emptyRef(), emptyRef()], videoUrl: '', moreVideos: [], files: [], confirmed: false,
};

const text = (n: number | null | undefined) => (n == null ? '' : String(n));
const fromApp = (a: GrantApplication): Form => ({
  phone: a.phone, businessName: a.businessName, sector: a.sector, location: a.location, description: a.description,
  yearsInBusiness: text(a.yearsInBusiness), customerCount: text(a.customerCount), customerNotes: a.customerNotes,
  teamSize: text(a.teamSize), monthlySales: text(a.monthlySales), salesGrowthPct: text(a.salesGrowthPct),
  repeatCustomerPct: text(a.repeatCustomerPct), capacityUsedPct: text(a.capacityUsedPct),
  recordKeeping: a.recordKeeping ?? '', registration: a.registration ?? '', bankAccount: a.bankAccount ?? '',
  newJobs: text(a.newJobs), ownContribution: text(a.ownContribution), capacity: a.capacity, progress: a.progress,
  expansion: a.expansion, fundUse: a.fundUse,
  references: [...a.references, emptyRef(), emptyRef(), emptyRef()].slice(0, 3),
  videoUrl: a.videoUrl, moreVideos: a.moreVideos ?? [], files: a.files, confirmed: a.confirmed,
});

const numOrNull = (s: string) => (s.trim() === '' ? null : Number(s));
const toBody = (f: Form) => ({
  ...f,
  yearsInBusiness: numOrNull(f.yearsInBusiness),
  customerCount: numOrNull(f.customerCount),
  teamSize: numOrNull(f.teamSize),
  monthlySales: numOrNull(f.monthlySales),
  salesGrowthPct: numOrNull(f.salesGrowthPct),
  repeatCustomerPct: numOrNull(f.repeatCustomerPct),
  capacityUsedPct: numOrNull(f.capacityUsedPct),
  newJobs: numOrNull(f.newJobs),
  ownContribution: numOrNull(f.ownContribution),
  references: f.references.filter((r) => r.name || r.contact || r.relationship),
  moreVideos: f.moreVideos.filter((v) => v.url.trim()),
});

const ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.csv,.png,.jpg,.jpeg';

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label>
      <span>{label} {hint && <span className="muted">{hint}</span>}</span>
      {children}
    </label>
  );
}

function Choice<T extends string>({ legend, hint, value, onChange, options }: {
  legend: string;
  hint?: string;
  value: T | '';
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  const name = legend.replace(/\W+/g, '-');
  return (
    <fieldset className="field">
      <legend>{legend} {hint && <span className="muted">{hint}</span>}</legend>
      <div className="seg wide">
        {options.map((o) => (
          <label key={o.value} className={value === o.value ? 'on' : ''}>
            <input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} />
            <strong>{o.label}</strong>
          </label>
        ))}
      </div>
    </fieldset>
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
  const [justSubmitted, setJustSubmitted] = useState(false);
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
  const setVideo = (i: number, k: keyof GrantVideo, v: string) =>
    setForm((f) => ({ ...f, moreVideos: f.moreVideos.map((m, j) => (j === i ? { ...m, [k]: v } : m)) }));

  if (!loaded) return <p className="muted">Loading…</p>;
  if (!config) return <p className="error banner" role="alert">{error || 'Could not load the grant form.'}</p>;

  const submitted = app?.status === 'submitted';
  const locked = !!app?.locked;
  const open = config.window === 'open';
  const readOnly = locked || !open;

  if (justSubmitted) {
    return (
      <>
        <DinnerHero compact />
        <ThankYou title="Application received">
          <p>Thank you for applying. Our panel will review every application, and the selected businesses will be announced at the Dinner &amp; Awards Night.</p>
          <p>You can still edit your application until applications close.</p>
          <p className="muted small">Meanwhile, your Vision Board is ready for your own goals for the season ahead.</p>
        </ThankYou>
      </>
    );
  }

  if (!app && !open) {
    return (
      <>
        <DinnerHero compact />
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
      const wasSubmitted = submitted;
      const saved = await api.saveGrant({ ...toBody(form), submit });
      setApp(saved);
      setForm(fromApp(saved));
      if (submit && !wasSubmitted) {
        setJustSubmitted(true);
        window.scrollTo({ top: 0 });
      } else {
        toast({ kind: 'info', title: submit ? 'Changes saved' : 'Draft saved' });
      }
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
      <DinnerHero compact />
      <h2 className="dinner-h center-text">Business Grant</h2>
      <p className="muted center-text">
        {open && config.closes ? `Applications close ${formatDateTime(config.closes)}.` : 'Apply to be considered for the church business grant.'}
      </p>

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
          <li><b>Capacity.</b> Show us what your business can do today.</li>
          <li><b>Progress.</b> How has the business grown recently?</li>
          <li><b>Expansion.</b> Where will this grant take you next?</li>
          <li><b>Your customers.</b> Who you serve, and how many keep coming back.</li>
        </ul>
        <p>
          The grant comes in three tiers: <b>₦100,000</b>, <b>₦70,000</b> and <b>₦50,000</b>.
        </p>
        <p className="muted small">
          You will need a short video of you telling your business story, a proposal document, and (if you can) your
          bookkeeping records. We may contact customers you name to ask about your progress and delivery.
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
            <Field label="What does your business do?"><textarea rows={4} maxLength={2000} placeholder="e.g. We bake and deliver cakes, small chops and pastries for birthdays, weddings and office events." value={form.description} onChange={(e) => set('description', e.target.value)} /></Field>
          </section>

          <section className="card-plain">
            <Band icon={BarChart3} title="Your track record" hint="How long, and how many customers?" />
            <div className="row">
              <Field label="Years in this business">
                <input type="number" min={0} step="any" inputMode="decimal" value={form.yearsInBusiness} onChange={(e) => set('yearsInBusiness', e.target.value)} />
              </Field>
              <Field label="Current number of customers">
                <input type="number" min={0} step={1} inputMode="numeric" value={form.customerCount} onChange={(e) => set('customerCount', e.target.value)} />
              </Field>
            </div>
            <Field label="Who are your customers?" hint="(optional, one or two sentences)">
              <textarea rows={3} maxLength={1000} placeholder="e.g. Mostly working women in Ibadan who buy ready-to-wear outfits for work and church. About 30 of them order every month." value={form.customerNotes} onChange={(e) => set('customerNotes', e.target.value)} />
            </Field>
            <div className="row">
              <Field label="People working in the business" hint="(including you)">
                <input type="number" min={0} step={1} inputMode="numeric" value={form.teamSize} onChange={(e) => set('teamSize', e.target.value)} />
              </Field>
              <Field label="Customers who come back" hint="(out of every 100, about how many?)">
                <input type="number" min={0} max={100} step="any" inputMode="decimal" placeholder="%" value={form.repeatCustomerPct} onChange={(e) => set('repeatCustomerPct', e.target.value)} />
              </Field>
            </div>
          </section>

          <section className="card-plain">
            <Band icon={Calculator} title="Your numbers" hint="Estimates are fine. Be as honest as you can" />
            <div className="row">
              <Field label="Average sales per month" hint="(₦)">
                <input type="number" min={0} step="any" inputMode="decimal" value={form.monthlySales} onChange={(e) => set('monthlySales', e.target.value)} />
              </Field>
              <Field label="Change in monthly sales over the last 12 months" hint="(%, e.g. 25 if they grew by a quarter; use a minus if they fell)">
                <input type="number" min={-100} step="any" inputMode="decimal" placeholder="%" value={form.salesGrowthPct} onChange={(e) => set('salesGrowthPct', e.target.value)} />
              </Field>
            </div>
            <div className="row">
              <Field label="How much of your capacity is in use today?" hint="(%, 100 means you cannot take on more work without growing)">
                <input type="number" min={0} max={100} step="any" inputMode="decimal" placeholder="%" value={form.capacityUsedPct} onChange={(e) => set('capacityUsedPct', e.target.value)} />
              </Field>
              <Field label="New jobs you could create within a year if funded">
                <input type="number" min={0} step={1} inputMode="numeric" value={form.newJobs} onChange={(e) => set('newJobs', e.target.value)} />
              </Field>
            </div>
            <Choice<RecordKeeping>
              legend="How do you keep your business records?"
              value={form.recordKeeping}
              onChange={(v) => set('recordKeeping', v)}
              options={[
                { value: 'none', label: 'I do not keep records' },
                { value: 'paper', label: 'On paper' },
                { value: 'spreadsheet', label: 'In a spreadsheet' },
                { value: 'software', label: 'Accounting software' },
              ]}
            />
            <Choice<Registration>
              legend="Is your business registered?"
              value={form.registration}
              onChange={(v) => set('registration', v)}
              options={[
                { value: 'registered', label: 'Yes, registered' },
                { value: 'in-progress', label: 'In progress' },
                { value: 'not-registered', label: 'Not yet' },
              ]}
            />
            <div className="row">
              <Choice<YesNo>
                legend="Do you have a business bank account?"
                value={form.bankAccount}
                onChange={(v) => set('bankAccount', v)}
                options={[{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }]}
              />
              <Field label="Could you put some of your own money in alongside the grant?" hint="(₦, optional; 0 if not)">
                <input type="number" min={0} step="any" inputMode="decimal" value={form.ownContribution} onChange={(e) => set('ownContribution', e.target.value)} />
              </Field>
            </div>
          </section>

          <section className="card-plain">
            <Band icon={Rocket} title="Capacity, progress & expansion" hint="Show us what you can do" />
            <Field label="Display your capacity" hint="(what can the business deliver today? equipment, team, output)">
              <textarea rows={4} maxLength={2000} placeholder="e.g. Two ovens, one mixer and a team of three. We can make about 40 cakes a week and deliver within Ibadan." value={form.capacity} onChange={(e) => set('capacity', e.target.value)} />
            </Field>
            <Field label="Progress in the current business" hint="(what has changed in the last 12 months?)">
              <textarea rows={4} maxLength={2000} placeholder="e.g. We moved from a home kitchen to a rented shop, doubled our orders and now take weekly corporate orders." value={form.progress} onChange={(e) => set('progress', e.target.value)} />
            </Field>
            <Field label="Expansion plans" hint="(where will the business go next?)">
              <textarea rows={4} maxLength={2000} placeholder="e.g. Open a second outlet, buy a delivery bike and start selling through Instagram and WhatsApp." value={form.expansion} onChange={(e) => set('expansion', e.target.value)} />
            </Field>
            <Field label="What would the grant be used for?"><textarea rows={3} maxLength={1500} placeholder="e.g. A bigger oven (₦X), packaging (₦Y) and ingredients for the first three months (₦Z)." value={form.fundUse} onChange={(e) => set('fundUse', e.target.value)} /></Field>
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
            <p className="muted small">With your permission, we may contact these customers to ask about your progress and delivery.</p>
          </section>

          <section className="card-plain">
            <Band icon={Video} title="Your story in video" hint="Let us meet you and your business" />
            <Field label="Your main video" hint="(record yourself speaking to the camera and tell us your business story)">
              <input type="url" placeholder="https://…" value={form.videoUrl} maxLength={500} onChange={(e) => set('videoUrl', e.target.value)} />
            </Field>
            <p className="muted small">
              Share a link (YouTube, Google Drive, Instagram, etc.) and make sure anyone with the link can view it.
            </p>

            <div className="more-videos">
              <strong>More videos <span className="muted small">(optional)</span></strong>
              <p className="muted small">
                Show us your products, your process, your location, or anything else. Or you can combine everything into
                your main video.
              </p>
              {form.moreVideos.map((v, i) => (
                <div key={i} className="video-row">
                  <input aria-label={`Extra video ${i + 1} link`} type="url" placeholder="https://…" value={v.url} maxLength={500} onChange={(e) => setVideo(i, 'url', e.target.value)} />
                  <input aria-label={`Extra video ${i + 1} description`} placeholder="What does it show? (e.g. our products)" value={v.label} maxLength={60} onChange={(e) => setVideo(i, 'label', e.target.value)} />
                  <button type="button" className="icon" aria-label={`Remove extra video ${i + 1}`} onClick={() => set('moreVideos', form.moreVideos.filter((_, j) => j !== i))}><X size={16} aria-hidden /></button>
                </div>
              ))}
              {form.moreVideos.length < MAX_MORE_VIDEOS && (
                <button type="button" className="btn sm" onClick={() => set('moreVideos', [...form.moreVideos, { url: '', label: '' }])}>
                  <Plus size={16} aria-hidden /> Add another video
                </button>
              )}
            </div>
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
