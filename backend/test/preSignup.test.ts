import { afterEach, describe, expect, it } from 'vitest';
import { handler, shouldAutoConfirm } from '../src/preSignup.js';

const ADMINS = 'Boss@Example.org, second@example.org';

describe('auto-confirming sign-ups', () => {
  it('confirms ordinary addresses, but never an administrator address (any capitalisation)', () => {
    expect(shouldAutoConfirm('ada@example.org', ADMINS, true)).toBe(true);
    expect(shouldAutoConfirm('boss@example.org', ADMINS, true)).toBe(false);
    expect(shouldAutoConfirm('  BOSS@EXAMPLE.ORG ', ADMINS, true)).toBe(false);
    expect(shouldAutoConfirm('second@example.org', ADMINS, true)).toBe(false);
  });
  it('does nothing when switched off', () => {
    expect(shouldAutoConfirm('ada@example.org', ADMINS, false)).toBe(false);
  });
});

describe('the Cognito hook', () => {
  const saved = { ...process.env };
  afterEach(() => { process.env = { ...saved }; });
  const event = (email: string, triggerSource = 'PreSignUp_SignUp') => ({ triggerSource, request: { userAttributes: { email } }, response: {} as Record<string, boolean> });

  it('confirms the account but does not claim the email is verified', async () => {
    process.env.AUTO_CONFIRM = 'true'; process.env.ADMIN_EMAILS = ADMINS;
    const r = await handler(event('ada@example.org'));
    expect(r.response.autoConfirmUser).toBe(true);
    expect(r.response.autoVerifyEmail).toBeUndefined();
  });
  it('leaves administrators on the normal emailed-code route', async () => {
    process.env.AUTO_CONFIRM = 'true'; process.env.ADMIN_EMAILS = ADMINS;
    expect((await handler(event('boss@example.org'))).response.autoConfirmUser).toBeUndefined();
  });
  it('ignores other sign-in routes and does nothing when disabled', async () => {
    process.env.AUTO_CONFIRM = 'true'; process.env.ADMIN_EMAILS = ADMINS;
    expect((await handler(event('ada@example.org', 'PreSignUp_ExternalProvider'))).response.autoConfirmUser).toBeUndefined();
    process.env.AUTO_CONFIRM = 'false';
    expect((await handler(event('ada@example.org'))).response.autoConfirmUser).toBeUndefined();
  });
});
