import type { Ballot, BallotResult, GrantApplication, GrantReview, Gratitude, Profile, Step, Vision, Voter, VoterClaim } from './types.js';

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

  // ---- awards voting. The voters' list is the church group chat's phone numbers.
  /** Adds numbers that are not already on the list. */
  importVoters(voters: { phone: string; name: string }[]): Promise<{ added: number; existing: number }>;
  listVoters(): Promise<Voter[]>;
  getVoter(phone: string): Promise<Voter | null>;
  deleteVoter(phone: string): Promise<void>;
  /** The number this account verified with, if any. */
  getVoterLink(userId: string): Promise<string | null>;
  /** Ties a number to an account (one number per account, one account per number). */
  claimVoter(userId: string, who: { name: string; email: string }, phone: string): Promise<VoterClaim>;
  /** Frees a number that has been verified but has not voted. Returns false if it has already voted. */
  releaseVoter(phone: string): Promise<boolean>;
  /** Records the ballot and marks the number as used, together or not at all. */
  submitBallot(ballot: Omit<Ballot, 'phone'>): Promise<BallotResult>;
  getBallot(userId: string): Promise<Ballot | null>;
  listBallots(): Promise<Ballot[]>;
  /** Removes the ballot cast with this number so it can vote again. Returns false if it had not voted. */
  voidBallot(phone: string): Promise<boolean>;

  /** Visions with visibility === 'church', newest activity first. */
  listShared(limit: number): Promise<Vision[]>;
}
