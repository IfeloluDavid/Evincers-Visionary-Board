import { Banknote, BarChart3, Building2, Calculator, FileUp, Phone, Plus, Rocket, Video, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api, uploadToStorage } from '../api';
import Band from '../components/Band';
import { DinnerHero, ThankYou } from '../components/Dinner';
import { PhaseLine } from '../components/Schedule';
import { EVENT, formatFull } from '../lib';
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
  numbersNotes: string;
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
  customerNotes: '', numbersNotes: '', teamSize: '', monthlySales: '', salesGrowthPct: '', repeatCustomerPct: '', capacityUsedPct: '',
  recordKeeping: '', registration: '', bankAccount: '', newJobs: '', ownContribution: '', capacity: '', progress: '', expansion: '', fundUse: '',
  references: [emptyRef(), emptyRef(), emptyRef()], videoUrl: '', moreVideos: [], files: [], confirmed: false,
};

const text = (n: number | null | undefined) => (n == null ? '' : String(n));
const fromApp = (a: GrantApplication): Form => ({
  phone: a.phone, businessName: a.businessName, sector: a.sector, location: a.location, description: a.description,
  yearsInBusiness: text(a.yearsInBusiness), customerCount: text(a.customerCount), customerNotes: a.customerNotes, numbersNotes: a.numbersNotes ?? '',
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

/** The answers an application cannot be submitted without (mirrors the server's checks). */
function requiredProgress(f: Form) {
  const filled = (s: string) => s.trim() !== '';
  const items = [
    filled(f.businessName), filled(f.phone), f.description.trim().length >= 20,
    filled(f.yearsInBusiness), filled(f.customerCount) && Number(f.customerCount) >= 1,
    filled(f.monthlySales), filled(f.salesGrowthPct), f.recordKeeping !== '', f.registration !== '',
    filled(f.capacity), filled(f.progress), filled(f.expansion), filled(f.fundUse),
    f.references.filter((r) => r.name.trim() && r.contact.trim()).length >= 2,
    filled(f.videoUrl), f.files.some((x) => x.kind === 'proposal'), f.confirmed,
  ];
  return { done: items.filter(Boolean).length, total: items.length };
}

/**
 * The grant form asks for business details, not saved personal ones, so it asks the browser and the keyboard not to offer
 * anything: no autofill of saved profiles, no word predictions or corrections, and password managers keep out.
 * (Only this form: the sign-in and sign-up pages keep normal autofill for saved logins.)
 */
const PRIVATE = {
  autoComplete: 'chrome-off',
  autoCorrect: 'off',
  spellCheck: false,
  'data-lpignore': 'true',
  'data-1p-ignore': 'true',
  'data-form-type': 'other',
} as const;

const ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.csv,.png,.jpg,.jpeg';

function Field({ label, hint, required, children }: { label: string; hint?: string; required?: boolean; children: ReactNode }) {
  return (
    <label>
      <span>{label}{required && <b className="req" aria-hidden="true"> *</b>} {hint && <span className="muted">{hint}</span>}</span>
      {children}
    </label>
  );
}

function Choice<T extends string>({ legend, hint, required, value, onChange, options }: {
  legend: string;
  hint?: string;
  required?: boolean;
  value: T | '';
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  const name = legend.replace(/\W+/g, '-');
  return (
    <fieldset className="field">
      <legend>{legend}{required && <b className="req" aria-hidden="true"> *</b>} {hint && <span className="muted">{hint}</span>}</legend>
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
  const editsFrozen = submitted && !config.editsOpen;
  const readOnly = locked || !open || editsFrozen;
  const editsDeadline = config.editsCloses ?? config.closes;

  if (justSubmitted) {
    return (
      <>
        <DinnerHero compact />
        <ThankYou title="Application received">
          <p>Thank you for applying. We have received your application.</p>
          {app?.reference && <p className="ref-code">Your reference: <strong>{app.reference}</strong><small>Keep this to quote in any enquiry.</small></p>}
          <ol className="how">
            <li>Our panel reviews every application and may contact the customers you named.</li>
            <li>The selected businesses are announced at the Dinner &amp; Awards Night on 20 December.</li>
            <li>{config.editsOpen ? `You can still edit your application until ${editsDeadline ? formatFull(editsDeadline) : 'applications close'}. After that it is frozen so the panel reviews one final version.` : 'Your application cannot be edited after submitting, so the panel reviews one final version.'}</li>
          </ol>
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
              : config.opens ? `Applications open ${formatFull(config.opens)}.` : 'Please check back soon.'}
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

  const dinnerDate = new Date(EVENT.date + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const req = requiredProgress(form);
  const proposal = form.files.find((f) => f.kind === 'proposal');
  const records = form.files.filter((f) => f.kind === 'records');

  return (
    <article className="grant">
      <DinnerHero compact />
      <h2 className="dinner-h center-text">Business Grant</h2>
      <p className="muted center-text">
        {open && config.closes ? <PhaseLine opens={null} closes={config.closes} opensText="" closesText="Applications close" closedText="Applications are closed" /> : 'Apply to be considered for the church business grant.'}
      </p>

      {submitted && !locked && open && config.editsOpen && (
        <p className="notice" role="status">
          <strong>Your application has been submitted{app?.reference ? <> (reference {app.reference})</> : ''}.</strong> You can come back and
          edit it until <strong>{editsDeadline ? formatFull(editsDeadline) : 'applications close'}</strong>: change any answer, add or remove
          references, videos and records, or replace your proposal. After that it is frozen, so the panel reviews one final version. We will
          announce the selected businesses at the dinner.
        </p>
      )}
      {(locked || (submitted && !open) || editsFrozen) && (
        <p className="notice" role="status">
          <strong>Your application{app?.reference ? <> (reference {app.reference})</> : ''} is under review</strong> and can no longer be edited. The
          selected businesses will be announced at the dinner.
        </p>
      )}
      {!submitted && open && !config.editsOpen && (
        <p className="notice" role="status">
          <strong>Please check everything carefully before you submit.</strong> Changes to submitted applications have closed, so you will not be
          able to edit your application afterwards.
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
        <h3>How it works</h3>
        <ol className="how">
          <li><b>Apply</b> {open && config.closes ? <>by <b>{formatFull(config.closes)}</b></> : 'before applications close'}. You can save a draft and come back to it.{config.editsOpen ? (editsDeadline ? <> After submitting you can still edit until <b>{formatFull(editsDeadline)}</b>.</> : null) : ' Edits to submitted applications have closed, so check everything before you submit.'}</li>
          <li><b>We review.</b> Our panel reads every application and may contact the customers you name.</li>
          <li><b>Selected businesses are announced</b> at the Dinner &amp; Awards Night on {dinnerDate}.</li>
        </ol>
        <p className="muted small">Fields marked <b className="req">*</b> are required. The rest are optional, but the more you tell us, the better we can judge your application.</p>
        <p className="muted small">
          Questions about the grant? Call {EVENT.enquiries.map((n, i) => <span key={n}>{i > 0 && ' or '}<a href={`tel:${n.replace(/\s/g, '')}`}>{n}</a></span>)}.
        </p>
        <p className="muted small">
          You will need a short video of you telling your business story, a proposal document, and (if you can) your
          bookkeeping records. We may contact customers you name to ask about your progress and delivery.
        </p>
      </section>

      <form className="stack-lg" autoComplete="off" onSubmit={(e: FormEvent) => { e.preventDefault(); void save(true); }}>
        <fieldset className="grant-set" disabled={readOnly}>
          <section className="card-plain">
            <Band icon={Building2} title="About your business" hint="The basics" />
            <div className="row">
              <Field required label="Business name"><input {...PRIVATE} value={form.businessName} maxLength={120} onChange={(e) => set('businessName', e.target.value)} /></Field>
              <Field label="Sector" hint="(e.g. catering, fashion, farming)"><input {...PRIVATE} value={form.sector} maxLength={80} onChange={(e) => set('sector', e.target.value)} /></Field>
            </div>
            <div className="row">
              <Field label="Where are you based?"><input {...PRIVATE} value={form.location} maxLength={120} onChange={(e) => set('location', e.target.value)} /></Field>
              <Field required label="Phone number"><input {...PRIVATE} type="tel" value={form.phone} maxLength={30} onChange={(e) => set('phone', e.target.value)} /></Field>
            </div>
            <Field required label="What does your business do?"><textarea {...PRIVATE} rows={4} maxLength={2000} placeholder="e.g. We bake and deliver cakes, small chops and pastries for birthdays, weddings and office events." value={form.description} onChange={(e) => set('description', e.target.value)} /></Field>
          </section>

          <section className="card-plain">
            <Band icon={BarChart3} title="Your track record" hint="How long, and how many customers?" />
            <div className="row">
              <Field required label="Years in this business">
                <input {...PRIVATE} type="number" min={0} step="any" inputMode="decimal" placeholder="e.g. 2 (or 0.5 for six months)" value={form.yearsInBusiness} onChange={(e) => set('yearsInBusiness', e.target.value)} />
              </Field>
              <Field required label="Current number of customers">
                <input {...PRIVATE} type="number" min={0} step={1} inputMode="numeric" placeholder="e.g. 60" value={form.customerCount} onChange={(e) => set('customerCount', e.target.value)} />
              </Field>
            </div>
            <Field label="Who are your customers?" hint="(optional, one or two sentences)">
              <textarea {...PRIVATE} rows={3} maxLength={1000} placeholder="e.g. Mostly working women in Ibadan who buy ready-to-wear outfits for work and church. About 30 of them order every month." value={form.customerNotes} onChange={(e) => set('customerNotes', e.target.value)} />
            </Field>
            <div className="row">
              <Field label="People working in the business" hint="(including you)">
                <input {...PRIVATE} type="number" min={0} step={1} inputMode="numeric" placeholder="e.g. 4" value={form.teamSize} onChange={(e) => set('teamSize', e.target.value)} />
              </Field>
              <Field label="Customers who come back" hint="(out of every 100, about how many?)">
                <input {...PRIVATE} type="number" min={0} max={100} step="any" inputMode="decimal" placeholder="%" value={form.repeatCustomerPct} onChange={(e) => set('repeatCustomerPct', e.target.value)} />
              </Field>
            </div>
          </section>

          <section className="card-plain">
            <Band icon={Calculator} title="Your numbers" hint="Numbers only here, estimates are fine. Use the note box to explain" />
            <div className="row">
              <Field required label="Average sales per month" hint="(₦)">
                <input {...PRIVATE} type="number" min={0} step="any" inputMode="decimal" placeholder="e.g. 250000" value={form.monthlySales} onChange={(e) => set('monthlySales', e.target.value)} />
              </Field>
              <Field required label="Change in monthly sales over the last 12 months" hint="(%, e.g. 25 if they grew by a quarter; use a minus if they fell)">
                <input {...PRIVATE} type="number" min={-100} step="any" inputMode="decimal" placeholder="%" value={form.salesGrowthPct} onChange={(e) => set('salesGrowthPct', e.target.value)} />
              </Field>
            </div>
            <div className="row">
              <Field label="How much of your capacity is in use today?" hint="(%, 100 means you cannot take on more work without growing)">
                <input {...PRIVATE} type="number" min={0} max={100} step="any" inputMode="decimal" placeholder="%" value={form.capacityUsedPct} onChange={(e) => set('capacityUsedPct', e.target.value)} />
              </Field>
              <Field label="New jobs you could create within a year if funded">
                <input {...PRIVATE} type="number" min={0} step={1} inputMode="numeric" placeholder="e.g. 3" value={form.newJobs} onChange={(e) => set('newJobs', e.target.value)} />
              </Field>
            </div>
            <Field label="Want to explain any of your numbers?" hint="(optional: write in words here)">
              <textarea {...PRIVATE} rows={3} maxLength={1500} placeholder="e.g. The 3 new jobs would be a second tailor, a sales assistant and a delivery rider. Sales dipped last year because fabric prices went up." value={form.numbersNotes} onChange={(e) => set('numbersNotes', e.target.value)} />
            </Field>
            <Choice<RecordKeeping>
              required legend="How do you keep your business records?"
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
              required legend="Is your business registered?"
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
                <input {...PRIVATE} type="number" min={0} step="any" inputMode="decimal" placeholder="e.g. 50000" value={form.ownContribution} onChange={(e) => set('ownContribution', e.target.value)} />
              </Field>
            </div>
          </section>

          <section className="card-plain">
            <Band icon={Rocket} title="Capacity, progress & expansion" hint="Show us what you can do" />
            <Field required label="Display your capacity" hint="(what can the business deliver today? equipment, team, output)">
              <textarea {...PRIVATE} rows={4} maxLength={2000} placeholder="e.g. Two ovens, one mixer and a team of three. We can make about 40 cakes a week and deliver within Ibadan." value={form.capacity} onChange={(e) => set('capacity', e.target.value)} />
            </Field>
            <Field required label="Progress in the current business" hint="(what has changed in the last 12 months?)">
              <textarea {...PRIVATE} rows={4} maxLength={2000} placeholder="e.g. We moved from a home kitchen to a rented shop, doubled our orders and now take weekly corporate orders." value={form.progress} onChange={(e) => set('progress', e.target.value)} />
            </Field>
            <Field required label="Expansion plans" hint="(where will the business go next?)">
              <textarea {...PRIVATE} rows={4} maxLength={2000} placeholder="e.g. Open a second outlet, buy a delivery bike and start selling through Instagram and WhatsApp." value={form.expansion} onChange={(e) => set('expansion', e.target.value)} />
            </Field>
            <Field required label="What would the grant be used for?"><textarea {...PRIVATE} rows={3} maxLength={1500} placeholder="e.g. A bigger oven (₦X), packaging (₦Y) and ingredients for the first three months (₦Z)." value={form.fundUse} onChange={(e) => set('fundUse', e.target.value)} /></Field>
          </section>

          <section className="card-plain">
            <Band icon={Phone} title="Customer references" hint="At least two we can contact" />
            {form.references.map((r, i) => (
              <div key={i} className="ref-row">
                <Field label={i === 0 ? 'Name' : ' '}><input {...PRIVATE} aria-label={`Reference ${i + 1} name`} placeholder={`Customer ${i + 1}`} value={r.name} maxLength={80} onChange={(e) => setRef(i, 'name', e.target.value)} /></Field>
                <Field label={i === 0 ? 'Phone or email' : ' '}><input {...PRIVATE} aria-label={`Reference ${i + 1} contact`} value={r.contact} maxLength={80} onChange={(e) => setRef(i, 'contact', e.target.value)} /></Field>
                <Field label={i === 0 ? 'Their relationship to you' : ' '}><input {...PRIVATE} aria-label={`Reference ${i + 1} relationship`} placeholder="e.g. regular customer" value={r.relationship} maxLength={80} onChange={(e) => setRef(i, 'relationship', e.target.value)} /></Field>
              </div>
            ))}
            <p className="muted small">With your permission, we may contact these customers to ask about your progress and delivery.</p>
          </section>

          <section className="card-plain">
            <Band icon={Video} title="Your story in video" hint="Let us meet you and your business" />
            <Field required label="Your main video" hint="(record yourself speaking to the camera and tell us your business story)">
              <input {...PRIVATE} type="url" placeholder="https://…" value={form.videoUrl} maxLength={500} onChange={(e) => set('videoUrl', e.target.value)} />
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
                  <input {...PRIVATE} aria-label={`Extra video ${i + 1} link`} type="url" placeholder="https://…" value={v.url} maxLength={500} onChange={(e) => setVideo(i, 'url', e.target.value)} />
                  <input {...PRIVATE} aria-label={`Extra video ${i + 1} description`} placeholder="What does it show? (e.g. our products)" value={v.label} maxLength={60} onChange={(e) => setVideo(i, 'label', e.target.value)} />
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
                  <p className="file"><span>{proposal.name}</span>{!submitted && <button type="button" className="icon" aria-label="Remove proposal" disabled={readOnly} onClick={() => void persistFiles(form.files.filter((f) => f !== proposal)).catch((e: Error) => setError(e.message))}><X size={16} aria-hidden /></button>}</p>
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
            <p className="muted small">Your answers and documents are seen only by you and the church administrators reviewing the grant, and are used only for this grant.</p>
            <label className="check">
              <input type="checkbox" checked={form.confirmed} onChange={(e) => set('confirmed', e.target.checked)} />
              <span>I confirm that the information I have given is true, and I agree that the church may contact my customers and references.<b className="req" aria-hidden="true"> *</b></span>
            </label>
          </section>
        </fieldset>

        {!readOnly && (
          <div className="actions sticky-actions">
            {(
              <div className="req-progress" role="status">
                <span>{req.done} of {req.total} required answers{submitted && req.done < req.total ? ' (a submitted application must stay complete)' : ''}</span>
                <div className="rp-bar" aria-hidden><span style={{ width: `${(req.done / req.total) * 100}%` }} /></div>
              </div>
            )}
            {!submitted && (
              <button type="button" className="btn" disabled={busy !== null || uploading !== null} onClick={() => void save(false)}>
                {busy === 'draft' ? 'Saving…' : 'Save draft'}
              </button>
            )}
            <button className="btn primary" disabled={busy !== null || uploading !== null || (submitted && req.done < req.total)}>
              {busy === 'submit' ? 'Submitting…' : submitted ? 'Save changes' : 'Submit application'}
            </button>
          </div>
        )}
      </form>
    </article>
  );
}
