// Mirrors backend/src/types.ts.

export type Category =
  | 'spiritual'
  | 'family'
  | 'relationships'
  | 'health'
  | 'mind'
  | 'career'
  | 'business'
  | 'finance'
  | 'ministry'
  | 'education'
  | 'creativity'
  | 'lifestyle'
  | 'other';
export type Horizon = 'immediate' | 'long';
export type Reminders = 'weekly' | 'monthly' | 'off';
export type Status = 'active' | 'achieved' | 'paused';
export type Visibility = 'private' | 'church';

export interface Vision {
  id: string;
  ownerName: string;
  title: string;
  description: string;
  category: Category;
  scripture: string;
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

export type PublicVision = Vision & { mine: boolean };

export interface Step {
  id: string;
  visionId: string;
  title: string;
  dueDate: string | null;
  done: boolean;
  doneAt: string | null;
  createdAt: string;
}

export interface UpcomingStep extends Step {
  visionTitle: string;
  category: Category;
}

export type VisionInput = Partial<
  Pick<Vision, 'title' | 'description' | 'category' | 'scripture' | 'targetDate' | 'status' | 'visibility' | 'horizon'>
>;
export type StepInput = Partial<Pick<Step, 'title' | 'dueDate' | 'done'>>;

export interface Gratitude {
  id: string;
  text: string;
  createdAt: string;
}

export interface Verse {
  text: string;
  ref: string;
}

export interface Me {
  name: string;
  email: string;
  reminders: Reminders;
  /** false until the reminder emailer is deployed and SES is set up. */
  remindersConfigured: boolean;
  isAdmin: boolean;
  verse: Verse;
}

export interface Badge {
  id: string;
  name: string;
  description: string;
  earned: boolean;
  progress: { current: number; target: number };
}

export interface Journey {
  xp: number;
  level: { level: number; name: string };
  next: { level: number; name: string; xpNeeded: number } | null;
  levelPct: number;
  levels: { level: number; name: string; xp: number; reached: boolean }[];
  streakWeeks: number;
  bestStreakWeeks: number;
  stats: { visions: number; achieved: number; stepsDone: number; gratitude: number; areas: number; shared: number };
  badges: Badge[];
}

// ------------------------------------------------------------------ business grant

export type GrantWindow = 'upcoming' | 'open' | 'closed';
export type GrantStatus = 'draft' | 'submitted' | 'shortlisted' | 'selected' | 'declined';
export const GRANT_CRITERIA = ['capacity', 'progress', 'expansion', 'customers', 'references'] as const;
export type GrantCriterion = (typeof GRANT_CRITERIA)[number];

export interface GrantConfig {
  window: GrantWindow;
  opens: string | null;
  closes: string | null;
  /** When applicants who have already submitted can no longer edit (null = until `closes`). */
  editsCloses: string | null;
  editsOpen: boolean;
  maxUploadMb: number;
  allowedTypes: string[];
  isAdmin: boolean;
}

export const GRANT_TIERS = [100000, 70000, 50000] as const;
export type GrantTier = (typeof GRANT_TIERS)[number];

export interface GrantVideo {
  url: string;
  label: string;
}

export type RecordKeeping = 'none' | 'paper' | 'spreadsheet' | 'software';
export type Registration = 'registered' | 'in-progress' | 'not-registered';
export type YesNo = 'yes' | 'no';

export interface GrantReference {
  name: string;
  contact: string;
  relationship: string;
}

export interface GrantFile {
  key: string;
  name: string;
  size: number;
  kind: 'proposal' | 'records';
}

export interface GrantApplication {
  userId: string;
  /** Quotable code such as EVG-7K3QX; null on a draft. */
  reference?: string | null;
  applicantName: string;
  email: string;
  phone: string;
  businessName: string;
  sector: string;
  location: string;
  description: string;
  yearsInBusiness: number | null;
  customerCount: number | null;
  customerNotes: string;
  numbersNotes?: string;
  teamSize: number | null;
  monthlySales: number | null;
  salesGrowthPct: number | null;
  repeatCustomerPct: number | null;
  capacityUsedPct: number | null;
  recordKeeping: RecordKeeping | null;
  registration: Registration | null;
  bankAccount: YesNo | null;
  newJobs: number | null;
  ownContribution: number | null;
  capacity: string;
  progress: string;
  expansion: string;
  fundUse: string;
  references: GrantReference[];
  /** Main video: the owner speaking to camera about the business. */
  videoUrl: string;
  moreVideos: GrantVideo[];
  files: GrantFile[];
  confirmed: boolean;
  status: GrantStatus;
  /** Admin only; the applicant's view never includes it. */
  tier?: GrantTier | null;
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
}

/** What an applicant sees: decisions are never shown, only whether the form can still be edited. */
export type MyGrant = GrantApplication & { locked: boolean };

export interface UploadTicket {
  key: string;
  name: string;
  size: number;
  kind: 'proposal' | 'records';
  url: string;
  fields: Record<string, string>;
}

export interface AdminGrantRow {
  reference: string;
  userId: string;
  businessName: string;
  applicantName: string;
  email: string;
  phone: string;
  sector: string;
  location: string;
  yearsInBusiness: number | null;
  customerCount: number | null;
  status: GrantStatus;
  tier: GrantTier | null;
  quickScore: number;
  submittedAt: string | null;
  reviewCount: number;
  averageScore: number | null;
  myScore: number | null;
}

export interface GrantReview {
  applicantId: string;
  reviewerId: string;
  reviewerEmail: string;
  scores: Record<GrantCriterion, number>;
  notes: string;
  updatedAt: string;
  total: number;
}

export interface QuickScorePart {
  key: string;
  label: string;
  points: number;
  max: number;
  detail: string;
}

export interface AdminGrantDetail {
  quick: { total: number; max: number; parts: QuickScorePart[] };
  application: GrantApplication;
  files: (GrantFile & { url: string })[];
  reviews: GrantReview[];
  myReview: GrantReview | null;
  averageScore: number | null;
  maxScore: number;
}

// ------------------------------------------------------------------------ awards voting

export interface Nominee {
  id: string;
  name: string;
}
export interface AwardCategory {
  id: string;
  title: string;
  nominees: Nominee[];
}
export interface AwardsInfo {
  categories: AwardCategory[];
  window: GrantWindow;
  opens: string | null;
  closes: string | null;
  /** The business grant's window, so voters can be pointed to it. */
  grant?: { window: GrantWindow; opens: string | null; closes: string | null };
}

export interface AdminAwards {
  results: { id: string; title: string; totalVotes: number; nominees: (Nominee & { votes: number })[] }[];
  ballots: number;
  voters: { total: number; voted: number };
}

export interface VoterRow {
  phone: string;
  name: string;
  status: 'not-voted' | 'voted';
  votedAt: string | null;
}

// ---- dinner tickets and door check-in
export type TicketType = 'regular' | 'vip';

/** What a guest sees on their own ticket page (no sign-in). Table and seat are null until payment is confirmed. */
export interface TicketView {
  code: string;
  name: string;
  ticket: TicketType;
  paid: boolean;
  table: string | null;
  seat: string | null;
  checkedIn: boolean;
}

export interface GuestRow {
  code: string;
  name: string;
  phone: string | null;
  ticket: TicketType;
  paid: boolean;
  paidAt: string | null;
  table: string | null;
  seat: string | null;
  notes: string | null;
  addedAt: string;
  checkedInAt: string | null;
  checkedInBy: string | null;
  checkedInGate: string | null;
}

export interface GuestStats {
  total: number;
  paid: number;
  unpaid: number;
  vip: number;
  regular: number;
  paidVip: number;
  paidRegular: number;
  checkedIn: number;
}

export type DoorGate = 'main' | 'vip';
export type DoorResultKind = 'allowed' | 'already' | 'unpaid' | 'not-vip' | 'unknown';
export interface DoorResult {
  result: DoorResultKind;
  guest?: Pick<GuestRow, 'code' | 'name' | 'ticket' | 'paid' | 'table' | 'seat' | 'notes' | 'checkedInAt' | 'checkedInGate'>;
}

export interface GuestInput {
  name?: string;
  phone?: string;
  ticket?: TicketType;
  paid?: boolean;
  table?: string;
  seat?: string;
  notes?: string;
  checkedIn?: false;
}
