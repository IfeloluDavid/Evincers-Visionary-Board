import type { Ballot, BallotResult, CheckInResult, Guest, GrantApplication, GrantReview, Gratitude, Profile, Step, Vision, Voter } from './types.js';

/**
 * Persistence boundary. The Lambda uses the DynamoDB implementation
 * (dynamoStore.ts); tests use an in-memory one.
 */
export interface Store {
  listVisions(userId: string): Promise<Vision[]>;
  getVision(userId: string, visionId: string): Promise<Vision | null>;
  putVision(vision: Vision): Promise<void>;
  /** Deletes the vision and every step under it. */
  deleteVision(userId: string, visionId: string): Promise<void>;

  listSteps(userId: string, visionId: string): Promise<Step[]>;
  listAllSteps(userId: string): Promise<Step[]>;
  getStep(userId: string, visionId: string, stepId: string): Promise<Step | null>;
  putStep(step: Step): Promise<void>;
  deleteStep(userId: string, visionId: string, stepId: string): Promise<void>;

  getProfile(userId: string): Promise<Profile | null>;
  putProfile(profile: Profile): Promise<void>;

  /** All gratitude entries, oldest first. */
  listGratitude(userId: string): Promise<Gratitude[]>;
  putGratitude(entry: Gratitude): Promise<void>;
  getGratitude(userId: string, id: string): Promise<Gratitude | null>;
  deleteGratitude(userId: string, id: string): Promise<void>;

  getGrant(userId: string): Promise<GrantApplication | null>;
  putGrant(application: GrantApplication): Promise<void>;
  /** Every application that has been submitted (not drafts), oldest first. */
  listSubmittedGrants(): Promise<GrantApplication[]>;
  listGrantReviews(applicantId: string): Promise<GrantReview[]>;
  putGrantReview(review: GrantReview): Promise<void>;

  // ---- awards voting. The voters' list is the church group chat's phone numbers; no account is involved.
  /** Adds numbers that are not already on the list. */
  importVoters(voters: { phone: string; name: string }[]): Promise<{ added: number; existing: number }>;
  listVoters(): Promise<Voter[]>;
  getVoter(phone: string): Promise<Voter | null>;
  deleteVoter(phone: string): Promise<void>;
  /** Marks the number as used and stores the anonymous ballot, together or not at all. */
  submitBallot(phone: string, voterKey: string, choices: Record<string, string>, votedAt: string): Promise<BallotResult>;
  listBallots(): Promise<Ballot[]>;
  /** Cancels the ballot cast with this number so it can vote again. Returns false if it had not voted. */
  voidBallot(phone: string, voterKey: string): Promise<boolean>;
  /** Failed-guess counters for the public endpoints (per hashed IP, per time window). */
  countAttempts(key: string, windowId: number): Promise<number>;
  addAttempt(key: string, windowId: number): Promise<void>;

  // ---- dinner tickets and door check-in
  /** Stores the guest (new, or replacing the same code). */
  putGuest(guest: Guest): Promise<void>;
  getGuest(code: string): Promise<Guest | null>;
  listGuests(): Promise<Guest[]>;
  deleteGuest(code: string): Promise<void>;
  /** Admits the guest if they have not been admitted yet. Atomic: when two scanners race, exactly one gets 'ok'. */
  checkInGuest(code: string, at: string, by: string, gate: string): Promise<CheckInResult>;
  /** Clears a check-in (a mistaken scan). Returns false if they were not checked in. */
  undoCheckIn(code: string): Promise<boolean>;

  /** Visions with visibility === 'church', newest activity first. */
  listShared(limit: number): Promise<Vision[]>;
}
