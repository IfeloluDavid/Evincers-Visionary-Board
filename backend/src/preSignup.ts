/**
 * Cognito "pre sign-up" hook: confirms new accounts straight away, with no emailed code.
 *
 * Why: Cognito's built-in email sender is capped at about 50 messages a day, which would lock people out when many
 * members register at once. The trade-off is that email addresses are not verified for these accounts, so they get no
 * reminder emails and cannot reset a forgotten password by email.
 *
 * Administrator addresses are NEVER auto-confirmed. They must prove they own the address with the emailed code, because
 * being an administrator depends on a *verified* address. (Otherwise anyone could sign up with an admin's address.)
 */
export function shouldAutoConfirm(email: string, adminEmails: string, enabled: boolean): boolean {
  if (!enabled) return false;
  const admins = adminEmails.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  return !admins.includes(email.trim().toLowerCase());
}

interface PreSignUpEvent {
  triggerSource?: string;
  request?: { userAttributes?: Record<string, string> };
  response: { autoConfirmUser?: boolean; autoVerifyEmail?: boolean; autoVerifyPhone?: boolean };
}

export const handler = async (event: PreSignUpEvent): Promise<PreSignUpEvent> => {
  const email = event.request?.userAttributes?.email ?? '';
  if (event.triggerSource === 'PreSignUp_SignUp' && shouldAutoConfirm(email, process.env.ADMIN_EMAILS ?? '', process.env.AUTO_CONFIRM === 'true')) {
    event.response.autoConfirmUser = true; // confirmed, but deliberately NOT marked as email-verified
  }
  return event;
};
