export const CATEGORIES = [
  'spiritual',
  'family',
  'relationships',
  'health',
  'mind',
  'career',
  'business',
  'finance',
  'ministry',
  'education',
  'creativity',
  'lifestyle',
  'other',
] as const;
export type Category = (typeof CATEGORIES)[number];

export const STATUSES = ['active', 'achieved', 'paused'] as const;
export type Status = (typeof STATUSES)[number];

/** private = only the owner; church = visible to every signed-in member in the Community feed. */
export const VISIBILITIES = ['private', 'church'] as const;
export type Visibility = (typeof VISIBILITIES)[number];

/** Mirrors the postcard: an immediate goal (next weeks/months) or a long-term one. */
export const HORIZONS = ['immediate', 'long'] as const;
export type Horizon = (typeof HORIZONS)[number];

export const REMINDER_FREQUENCIES = ['weekly', 'monthly', 'off'] as const;
export type ReminderFrequency = (typeof REMINDER_FREQUENCIES)[number];

export interface Vision {
  id: string;
  userId: string;
  ownerName: string;
  title: string;
  description: string;
  category: Category;
  /** Anchor scripture / declaration for the vision (free text). */
  scripture: string;
  /** ISO date (YYYY-MM-DD) or null. */
  targetDate: string | null;
  status: Status;
  visibility: Visibility;
  horizon: Horizon;
  stepsTotal: number;
  stepsDone: number;
  createdAt: string;
  updatedAt: string;
  achievedAt: string | null;
}

export interface Step {
  id: string;
  visionId: string;
  userId: string;
  title: string;
  dueDate: string | null;
  done: boolean;
  doneAt: string | null;
  createdAt: string;
}

/** What other church members see in the Community feed (no userId, no steps). */
export type PublicVision = Omit<Vision, 'userId'> & { mine: boolean };

export const LIMITS = {
  maxVisionsPerUser: 100,
  maxStepsPerVision: 100,
  communityPageSize: 60,
  maxGratitudeListed: 200,
} as const;

/** Per-member settings. Absent item = defaults (weekly reminders). */
export interface Profile {
  userId: string;
  reminders: ReminderFrequency;
  updatedAt: string;
}

/** A line in the member's gratitude journal ("What I'm grateful for"). */
export interface Gratitude {
  id: string;
  userId: string;
  text: string;
  createdAt: string;
}

// ------------------------------------------------------------------ business grant

export const GRANT_STATUSES = ['draft', 'submitted', 'shortlisted', 'selected', 'declined'] as const;
export type GrantStatus = (typeof GRANT_STATUSES)[number];

/** The five things reviewers score (0-10 each), taken from the finance panel's criteria. */
export const GRANT_CRITERIA = ['capacity', 'progress', 'expansion', 'customers', 'references'] as const;
export type GrantCriterion = (typeof GRANT_CRITERIA)[number];

export interface GrantReference {
  name: string;
  contact: string;
  relationship: string;
}

/** The three grant amounts (naira). The panel decides who receives which. */
export const GRANT_TIERS = [100_000, 70_000, 50_000] as const;
export type GrantTier = (typeof GRANT_TIERS)[number];

export const RECORD_KEEPING = ['none', 'paper', 'spreadsheet', 'software'] as const;
export type RecordKeeping = (typeof RECORD_KEEPING)[number];
export const REGISTRATION = ['registered', 'in-progress', 'not-registered'] as const;
export type Registration = (typeof REGISTRATION)[number];
export const YES_NO = ['yes', 'no'] as const;
export type YesNo = (typeof YES_NO)[number];

export interface GrantVideo {
  url: string;
  /** e.g. "Our products", "The workshop". Optional. */
  label: string;
}

export interface GrantFile {
  key: string;
  name: string;
  size: number;
  kind: 'proposal' | 'records';
}

export interface GrantApplication {
  userId: string;
  applicantName: string;
  email: string;
  phone: string;
  businessName: string;
  sector: string;
  location: string;
  description: string;
  /** Must have been trading, not just starting. */
  yearsInBusiness: number | null;
  customerCount: number | null;
  customerNotes: string;
  /** Optional free-text explanation of the numeric answers (they are number-only fields). */
  numbersNotes?: string;
  teamSize: number | null;
  // ---- measurable answers: these feed the "quick score" reviewers see (see quickscore.ts)
  /** Average sales per month, in naira. */
  monthlySales: number | null;
  /** Change in monthly sales over the last 12 months, in percent (may be negative). */
  salesGrowthPct: number | null;
  /** Share of customers who come back, 0-100. */
  repeatCustomerPct: number | null;
  /** How much of what the business could deliver today is already being used, 0-100. */
  capacityUsedPct: number | null;
  recordKeeping: RecordKeeping | null;
  registration: Registration | null;
  bankAccount: YesNo | null;
  /** New jobs the business expects to create within a year of being funded. */
  newJobs: number | null;
  /** Naira the owner would put in alongside the grant. */
  ownContribution: number | null;
  /** "Display your capacity". */
  capacity: string;
  /** Progress in the current business. */
  progress: string;
  /** Expansion plans. */
  expansion: string;
  fundUse: string;
  references: GrantReference[];
  /** The main video: the owner speaking to camera and telling the business story. */
  videoUrl: string;
  /** Optional extra videos: products, process, location... */
  moreVideos: GrantVideo[];
  files: GrantFile[];
  confirmed: boolean;
  status: GrantStatus;
  /** Set by the panel. Never shown to applicants. */
  tier: GrantTier | null;
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
}

export interface GrantReview {
  applicantId: string;
  reviewerId: string;
  reviewerEmail: string;
  scores: Record<GrantCriterion, number>;
  notes: string;
  updatedAt: string;
}

// ------------------------------------------------------------------------ awards voting

/** One entry on the voters' list (the church group chat's phone numbers). */
export interface Voter {
  /** Canonical +234... form. */
  phone: string;
  name: string;
  addedAt: string;
  /** Set when their votes are submitted. A number can only vote once. */
  votedAt?: string;
}

/**
 * A cast ballot. It is deliberately anonymous: no phone number, no account and no time are stored with the choices,
 * so the results can never show who chose whom. `voterKey` is a keyed hash of the phone number that only lets an
 * administrator cancel a ballot by entering the number again.
 */
export interface Ballot {
  voterKey: string;
  /** categoryId -> nomineeId. Categories left out were skipped. */
  choices: Record<string, string>;
}

export type BallotResult = 'ok' | 'unknown' | 'already-voted';

// ------------------------------------------------------------------------ dinner tickets and door check-in

export type TicketType = 'regular' | 'vip';

/**
 * One guest of the dinner. `code` is the secret in their QR code (unguessable), so anyone holding the code holds the
 * ticket; it is never derived from the name or phone number.
 */
export interface Guest {
  code: string;
  name: string;
  /** Canonical +234... form. Used to look a ticket up again ("lost your ticket?"), never required. */
  phone?: string;
  ticket: TicketType;
  /** Recorded by an administrator after the payment is confirmed. An unpaid ticket is never admitted. */
  paid: boolean;
  paidAt?: string;
  table?: string;
  seat?: string;
  notes?: string;
  addedAt: string;
  /** Set once, atomically, by the first scan that admits the guest. */
  checkedInAt?: string;
  checkedInBy?: string;
  checkedInGate?: string;
}

export type CheckInResult = 'ok' | 'already' | 'unknown';
