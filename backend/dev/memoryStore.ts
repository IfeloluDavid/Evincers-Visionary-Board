import type { Store } from '../src/store.js';
import type { Ballot, Guest, GrantApplication, GrantReview, Gratitude, Profile, Step, Vision, Voter } from '../src/types.js';

export function createMemoryStore(): Store {
  const visions = new Map<string, Vision>(); // `${userId}|${id}`
  const steps = new Map<string, Step>(); // `${userId}|${visionId}|${id}`
  const profiles = new Map<string, Profile>();
  const voters = new Map<string, Voter>(); // by canonical phone
  const ballots = new Map<string, Ballot>(); // by voterKey
  const guests = new Map<string, Guest>(); // by code
  const attempts = new Map<string, number>(); // `${key}|${windowId}`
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
      voters.delete(phone);
    },
    async submitBallot(phone, voterKey, choices, votedAt) {
      const v = voters.get(phone);
      if (!v) return 'unknown';
      if (v.votedAt || ballots.has(voterKey)) return 'already-voted';
      v.votedAt = votedAt;
      ballots.set(voterKey, { voterKey, choices: { ...choices } });
      return 'ok';
    },
    async listBallots() {
      return [...ballots.values()].map((b) => ({ ...b, choices: { ...b.choices } }));
    },
    async voidBallot(phone, voterKey) {
      const v = voters.get(phone);
      if (!v?.votedAt) return false;
      ballots.delete(voterKey);
      delete v.votedAt;
      return true;
    },
    async putGuest(g) {
      guests.set(g.code, structuredClone(g));
    },
    async getGuest(code) {
      const g = guests.get(code);
      return g ? { ...g } : null;
    },
    async listGuests() {
      return [...guests.values()].map((g) => ({ ...g })).sort((a, b) => a.addedAt.localeCompare(b.addedAt) || a.name.localeCompare(b.name));
    },
    async deleteGuest(code) {
      guests.delete(code);
    },
    async checkInGuest(code, at, by, gate) {
      const g = guests.get(code);
      if (!g) return 'unknown';
      if (g.checkedInAt) return 'already';
      g.checkedInAt = at;
      g.checkedInBy = by;
      g.checkedInGate = gate;
      return 'ok';
    },
    async undoCheckIn(code) {
      const g = guests.get(code);
      if (!g?.checkedInAt) return false;
      delete g.checkedInAt;
      delete g.checkedInBy;
      delete g.checkedInGate;
      return true;
    },
    async countAttempts(key, windowId) {
      return attempts.get(`${key}|${windowId}`) ?? 0;
    },
    async addAttempt(key, windowId) {
      const k = `${key}|${windowId}`;
      attempts.set(k, (attempts.get(k) ?? 0) + 1);
    },
    async listShared(limit) {
      return [...visions.values()]
        .filter((v) => v.visibility === 'church')
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, limit);
    },
  };
}
