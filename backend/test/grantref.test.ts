import { describe, expect, it } from 'vitest';
import { grantReference } from '../src/grants.js';

describe('grant reference', () => {
  it('is short, readable, stable and different per applicant', () => {
    const a = grantReference('user-1');
    expect(a).toMatch(/^EVG-[A-HJKMNP-Z2-9]{5}$/);
    expect(grantReference('user-1')).toBe(a);
    expect(grantReference('user-2')).not.toBe(a);
  });
});
