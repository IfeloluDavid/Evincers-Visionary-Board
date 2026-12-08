import type { GrantApplication } from './types.js';

/**
 * The "quick score": a transparent 0-100 score worked out from the measurable answers on the application form.
 * It is a GUIDE for the panel, shown to reviewers next to their own judgement-based scores. It never decides anything
 * by itself and applicants never see it. The weights live here so the panel can adjust them in one place.
 *
 *   years in business   15      sales growth (12 months)  15      customers           10
 *   repeat customers    10      capacity in use           10      record keeping      10
 *   new jobs promised   10      team size                  5      registration         5
 *   business bank acct   5      own contribution           5                    =  100
 */
export interface QuickScorePart {
  key: string;
  label: string;
  points: number;
  max: number;
  /** What was entered, in words. */
  detail: string;
}

export interface QuickScore {
  total: number;
  max: 100;
  parts: QuickScorePart[];
}

const band = (value: number, steps: [min: number, points: number][]) => {
  for (const [min, points] of steps) if (value >= min) return points;
  return 0;
};

const num = (n: number | null | undefined) => (typeof n === 'number' && Number.isFinite(n) ? n : null);
const naira = (n: number) => `₦${n.toLocaleString('en-NG')}`;

export function quickScore(a: Partial<GrantApplication>): QuickScore {
  const years = num(a.yearsInBusiness);
  const customers = num(a.customerCount);
  const repeat = num(a.repeatCustomerPct);
  const growth = num(a.salesGrowthPct);
  const used = num(a.capacityUsedPct);
  const team = num(a.teamSize);
  const jobs = num(a.newJobs);
  const own = num(a.ownContribution);

  const parts: QuickScorePart[] = [
    {
      key: 'years',
      label: 'Years in business',
      max: 15,
      points: years === null ? 0 : band(years, [[5, 15], [3, 13], [2, 10], [1, 6]]),
      detail: years === null ? 'not given' : `${years} year${years === 1 ? '' : 's'}`,
    },
    {
      key: 'growth',
      label: 'Sales growth (last 12 months)',
      max: 15,
      points: growth === null ? 0 : band(growth, [[100, 15], [50, 12], [20, 8], [0.01, 4]]),
      detail: growth === null ? 'not given' : `${growth > 0 ? '+' : ''}${growth}%`,
    },
    {
      key: 'customers',
      label: 'Customer base',
      max: 10,
      points: customers === null ? 0 : band(customers, [[200, 10], [50, 8], [10, 5], [1, 2]]),
      detail: customers === null ? 'not given' : `${customers.toLocaleString()} customers`,
    },
    {
      key: 'repeat',
      label: 'Repeat customers',
      max: 10,
      points: repeat === null ? 0 : band(repeat, [[70, 10], [40, 7], [20, 4], [0, 2]]),
      detail: repeat === null ? 'not given' : `${repeat}% come back`,
    },
    {
      key: 'capacity',
      label: 'Capacity in use',
      max: 10,
      points: used === null ? 0 : band(used, [[80, 10], [60, 8], [40, 5], [0, 3]]),
      detail: used === null ? 'not given' : `${used}% of capacity used`,
    },
    {
      key: 'records',
      label: 'Record keeping',
      max: 10,
      points: { software: 10, spreadsheet: 8, paper: 5, none: 0 }[a.recordKeeping ?? 'none'] ?? 0,
      detail: { software: 'accounting software', spreadsheet: 'spreadsheet', paper: 'paper records', none: 'no records' }[a.recordKeeping ?? 'none'] ?? 'not given',
    },
    {
      key: 'jobs',
      label: 'New jobs if funded',
      max: 10,
      points: jobs === null ? 0 : band(jobs, [[5, 10], [3, 7], [1, 4]]),
      detail: jobs === null ? 'not given' : `${jobs} new job${jobs === 1 ? '' : 's'}`,
    },
    {
      key: 'team',
      label: 'Team size',
      max: 5,
      points: team === null ? 0 : band(team, [[5, 5], [2, 3], [1, 1]]),
      detail: team === null ? 'not given' : `${team} ${team === 1 ? 'person' : 'people'}`,
    },
    {
      key: 'registration',
      label: 'Business registration',
      max: 5,
      points: { registered: 5, 'in-progress': 3, 'not-registered': 0 }[a.registration ?? 'not-registered'] ?? 0,
      detail: { registered: 'registered', 'in-progress': 'registration in progress', 'not-registered': 'not registered' }[a.registration ?? 'not-registered'] ?? 'not given',
    },
    {
      key: 'bank',
      label: 'Business bank account',
      max: 5,
      points: a.bankAccount === 'yes' ? 5 : 0,
      detail: a.bankAccount === 'yes' ? 'has one' : a.bankAccount === 'no' ? 'none' : 'not given',
    },
    {
      key: 'own',
      label: 'Own contribution',
      max: 5,
      points: own !== null && own > 0 ? 5 : 0,
      detail: own === null ? 'not given' : own > 0 ? `${naira(own)} alongside the grant` : 'none',
    },
  ];

  return { total: parts.reduce((n, p) => n + p.points, 0), max: 100, parts };
}
