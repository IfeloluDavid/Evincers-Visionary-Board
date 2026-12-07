import type { Store } from '../src/store.js';
import type { Ballot, GrantApplication, GrantReview, Gratitude, Profile, Step, Vision, Voter } from '../src/types.js';

export function createMemoryStore(): Store {
  const visions = new Map<string, Vision>(); // `${userId}|${id}`
  const steps = new Map<string, Step>(); // `${userId}|${visionId}|${id}`
  const profiles = new Map<string, Profile>();
  const voters = new Map<string, Voter>(); // by canonical phone
  const links = new Map<string, string>(); // userId -> phone they verified with
  const ballots = new Map<string, Ballot>(); // by userId
  const grants = new Map<string, GrantApplication>();
  const grantReviews = new Map<string, GrantReview>(); // `${applicantId}|${reviewerId}`
  const gratitude = new Map<string, Gratitude>(); // `${userId}|${id}`

  return {
    async listVisions(userId) {
      return [...visions.values()].filter((v) => v.userId === userId).sort((a, b) => a.id.localeCompare(b.id));
    },
    async getVision(userId, id) {
      return visions.get(`${userId}|${id}`) ?? null;
    },
    async putVision(v) {
      visions.set(`${v.userId}|${v.id}`, structuredClone(v));
    },
    async deleteVision(userId, id) {
      for (const k of [...steps.keys()]) if (k.startsWith(`${userId}|${id}|`)) steps.delete(k);
      visions.delete(`${userId}|${id}`);
    },
    async listSteps(userId, visionId) {
      return [...steps.values()].filter((s) => s.userId === userId && s.visionId === visionId);
    },
    async listAllSteps(userId) {
      return [...steps.values()].filter((s) => s.userId === userId);
    },
    async getStep(userId, visionId, id) {
      return steps.get(`${userId}|${visionId}|${id}`) ?? null;
    },
    async putStep(s) {
      steps.set(`${s.userId}|${s.visionId}|${s.id}`, structuredClone(s));
    },
    async deleteStep(userId, visionId, id) {
      steps.delete(`${userId}|${visionId}|${id}`);
    },
    async getProfile(userId) {
      return profiles.get(userId) ?? null;
    },
    async putProfile(p) {
      profiles.set(p.userId, structuredClone(p));
    },
    async listGratitude(userId) {
      return [...gratitude.values()].filter((g) => g.userId === userId).sort((a, b) => a.id.localeCompare(b.id));
    },
    async putGratitude(g) {
      gratitude.set(`${g.userId}|${g.id}`, structuredClone(g));
    },
    async getGratitude(userId, id) {
      return gratitude.get(`${userId}|${id}`) ?? null;
    },
    async deleteGratitude(userId, id) {
      gratitude.delete(`${userId}|${id}`);
    },
    async getGrant(userId) {
      return grants.get(userId) ?? null;
    },
    async putGrant(a) {
      grants.set(a.userId, structuredClone(a));
    },
    async listSubmittedGrants() {
      return [...grants.values()]
        .filter((g) => g.status !== 'draft')
        .sort((a, b) => (a.submittedAt ?? '').localeCompare(b.submittedAt ?? ''));
    },
    async listGrantReviews(applicantId) {
      return [...grantReviews.values()].filter((r) => r.applicantId === applicantId);
    },
    async putGrantReview(r) {
      grantReviews.set(`${r.applicantId}|${r.reviewerId}`, structuredClone(r));
    },
    async importVoters(list) {
      let added = 0;
      let existing = 0;
      for (const v of list) {
        if (voters.has(v.phone)) existing++;
        else {
          voters.set(v.phone, { phone: v.phone, name: v.name, addedAt: new Date().toISOString() });
          added++;
        }
      }
      return { added, existing };
    },
    async listVoters() {
      return [...voters.values()].map((v) => ({ ...v })).sort((a, b) => a.phone.localeCompare(b.phone));
    },
    async getVoter(phone) {
      const v = voters.get(phone);
      return v ? { ...v } : null;
    },
    async deleteVoter(phone) {
      const v = voters.get(phone);
      if (v?.claimedBy) links.delete(v.claimedBy);
      voters.delete(phone);
    },
    async getVoterLink(userId) {
      return links.get(userId) ?? null;
    },
    async claimVoter(userId, who, phone) {
      const v = voters.get(phone);
      if (!v) return 'unknown';
      const link = links.get(userId);
      if (link && link !== phone) return 'linked-elsewhere';
      if (v.claimedBy && v.claimedBy !== userId) return 'taken';
      Object.assign(v, { claimedBy: userId, claimedName: who.name, claimedEmail: who.email, claimedAt: v.claimedAt ?? new Date().toISOString() });
      links.set(userId, phone);
      return 'ok';
    },
    async releaseVoter(phone) {
      const v = voters.get(phone);
      if (!v) return true;
      if (v.votedAt) return false;
      if (v.claimedBy) links.delete(v.claimedBy);
      delete v.claimedBy;
      delete v.claimedName;
      delete v.claimedEmail;
      delete v.claimedAt;
      return true;
    },
    async submitBallot(b) {
      const phone = links.get(b.userId);
      const v = phone ? voters.get(phone) : undefined;
      if (!phone || !v || v.claimedBy !== b.userId) return 'not-verified';
      if (v.votedAt || ballots.has(b.userId)) return 'already-voted';
      v.votedAt = b.submittedAt;
      ballots.set(b.userId, { ...structuredClone(b), phone });
      return 'ok';
    },
    async getBallot(userId) {
      return ballots.get(userId) ?? null;
    },
    async listBallots() {
      return [...ballots.values()].sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
    },
    async voidBallot(phone) {
      const v = voters.get(phone);
      if (!v?.votedAt || !v.claimedBy) return false;
      ballots.delete(v.claimedBy);
      delete v.votedAt;
      return true;
    },
    async listShared(limit) {
      return [...visions.values()]
        .filter((v) => v.visibility === 'church')
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, limit);
    },
  };
}
