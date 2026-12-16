import { getIdToken, signOut } from './auth';
import { config } from './config';
import type {
  AdminAwards, AdminGrantDetail, DoorGate, DoorResult, GuestInput, GuestRow, GuestStats, TicketView, TicketType, AdminGrantRow, AwardsInfo, GrantTier, VoterRow, GrantConfig, GrantCriterion, GrantReview, GrantStatus, Gratitude, Journey, Me,
  MyGrant, PublicVision, Reminders, Step, StepInput, UpcomingStep, UploadTicket, Vision, VisionInput,
} from './types';

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = await getIdToken();
  if (!token) throw new ApiError('Your session has expired. Please sign in again.', 401);

  let res: Response;
  try {
    res = await fetch(config().apiUrl + path, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0);
  }

  if (res.status === 401) {
    signOut();
    window.location.assign('/login');
    throw new ApiError('Your session has expired. Please sign in again.', 401);
  }
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new ApiError(data.error ?? `Request failed (${res.status})`, res.status);
  return data;
}

/** For the voting page: no account needed, so no token is sent and a failure never bounces the visitor to sign-in. */
async function publicRequest<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(config().apiUrl + path, {
      method,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0);
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new ApiError(data.error ?? `Request failed (${res.status})`, res.status);
  return data;
}

export const api = {
  listVisions: () => request<{ visions: Vision[] }>('GET', '/visions').then((r) => r.visions),
  createVision: (input: VisionInput) => request<{ vision: Vision }>('POST', '/visions', input).then((r) => r.vision),
  getVision: (id: string) => request<{ vision: Vision; steps: Step[] }>('GET', `/visions/${id}`),
  updateVision: (id: string, input: VisionInput) =>
    request<{ vision: Vision }>('PATCH', `/visions/${id}`, input).then((r) => r.vision),
  deleteVision: (id: string) => request<void>('DELETE', `/visions/${id}`),

  addStep: (visionId: string, input: StepInput) =>
    request<{ step: Step; vision: Vision }>('POST', `/visions/${visionId}/steps`, input),
  updateStep: (visionId: string, stepId: string, input: StepInput) =>
    request<{ step: Step; vision: Vision }>('PATCH', `/visions/${visionId}/steps/${stepId}`, input),
  deleteStep: (visionId: string, stepId: string) =>
    request<{ vision: Vision }>('DELETE', `/visions/${visionId}/steps/${stepId}`),

  upcoming: () => request<{ steps: UpcomingStep[] }>('GET', '/steps/upcoming').then((r) => r.steps),
  community: () => request<{ visions: PublicVision[] }>('GET', '/community').then((r) => r.visions),

  me: () => request<Me>('GET', '/me'),
  setReminders: (reminders: Reminders) => request<{ reminders: Reminders }>('PATCH', '/me', { reminders }),
  journey: () => request<{ journey: Journey }>('GET', '/journey').then((r) => r.journey),

  gratitude: () => request<{ entries: Gratitude[]; total: number }>('GET', '/gratitude'),
  addGratitude: (text: string) => request<{ entry: Gratitude }>('POST', '/gratitude', { text }).then((r) => r.entry),
  deleteGratitude: (id: string) => request<void>('DELETE', `/gratitude/${id}`),

  grantConfig: () => request<GrantConfig>('GET', '/grants/config'),
  myGrant: () => request<{ application: MyGrant | null }>('GET', '/grants/mine').then((r) => r.application),
  saveGrant: (body: Record<string, unknown>) =>
    request<{ application: MyGrant }>('PUT', '/grants/mine', body).then((r) => r.application),
  grantUploadTicket: (file: { name: string; contentType: string; size: number; kind: 'proposal' | 'records' }) =>
    request<UploadTicket>('POST', '/grants/uploads', file),

  adminGrants: () => request<{ grants: AdminGrantRow[]; maxScore: number }>('GET', '/admin/grants'),
  adminGrant: (userId: string) => request<AdminGrantDetail>('GET', `/admin/grants/${encodeURIComponent(userId)}`),
  adminReview: (userId: string, scores: Record<GrantCriterion, number>, notes: string) =>
    request<{ review: GrantReview }>('PUT', `/admin/grants/${encodeURIComponent(userId)}/review`, { scores, notes }).then((r) => r.review),
  adminSetStatus: (userId: string, change: { status?: GrantStatus; tier?: GrantTier | null }) =>
    request<unknown>('PATCH', `/admin/grants/${encodeURIComponent(userId)}`, change),

  // voting: public, no account
  publicAwards: () => publicRequest<AwardsInfo>('GET', '/public/awards'),
  checkNumber: (phone: string) => publicRequest<{ ok: true; window: AwardsInfo['window'] }>('POST', '/public/awards/check', { phone }),
  castVotes: (phone: string, choices: Record<string, string>) => publicRequest<{ ok: true }>('POST', '/public/awards/vote', { phone, choices }),

  adminAwards: () => request<AdminAwards>('GET', '/admin/awards'),
  adminVoters: () => request<{ voters: VoterRow[] }>('GET', '/admin/voters').then((r) => r.voters),
  importVoters: (text: string) =>
    request<{ added: number; alreadyOnList: number; invalid: string[]; invalidCount: number }>('POST', '/admin/voters', { text }),
  voterAction: (phone: string, action: 'void') =>
    request<unknown>('PATCH', `/admin/voters/${encodeURIComponent(phone)}`, { action }),
  deleteVoter: (phone: string) => request<void>('DELETE', `/admin/voters/${encodeURIComponent(phone)}`),

  // dinner tickets: a guest's own ticket needs no sign-in; the guest list and the door are for administrators
  ticket: (code: string) => publicRequest<{ ticket: TicketView }>('GET', `/public/tickets/${encodeURIComponent(code)}`).then((r) => r.ticket),
  findTickets: (phone: string) =>
    publicRequest<{ tickets: { code: string; name: string; ticket: TicketType; paid: boolean }[] }>('POST', '/public/tickets/find', { phone }).then((r) => r.tickets),
  adminGuests: () => request<{ guests: GuestRow[]; stats: GuestStats }>('GET', '/admin/guests'),
  addGuest: (input: GuestInput) => request<{ guest: GuestRow }>('POST', '/admin/guests', input).then((r) => r.guest),
  importGuests: (text: string) =>
    request<{ added: number; alreadyOnList: number; invalid: string[]; invalidCount: number }>('POST', '/admin/guests/import', { text }),
  updateGuest: (code: string, input: GuestInput) =>
    request<{ guest: GuestRow }>('PATCH', `/admin/guests/${encodeURIComponent(code)}`, input).then((r) => r.guest),
  deleteGuest: (code: string) => request<void>('DELETE', `/admin/guests/${encodeURIComponent(code)}`),
  checkIn: (code: string, gate: DoorGate, markPaid = false) => request<DoorResult>('POST', '/admin/checkin', { code, gate, markPaid }),
};

/** Sends the file straight to private storage using the signed form from the API, reporting progress as it goes. */
export function uploadToStorage(ticket: UploadTicket, file: File, onProgress: (pct: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    for (const [k, v] of Object.entries(ticket.fields)) form.append(k, v);
    form.append('file', file); // must come last
    const xhr = new XMLHttpRequest();
    xhr.open('POST', ticket.url);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error('The upload was rejected. Check the file type and size.')));
    xhr.onerror = () => reject(new Error('The upload failed. Check your connection and try again.'));
    xhr.send(form);
  });
}
