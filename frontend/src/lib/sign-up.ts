import { config } from '$lib/config';

// Whether this server takes new accounts without an invitation
// (GET /v1/user/sign-up-status). firstRun: no account exists yet, so the
// first one is made here. canSignUp: firstRun, or the server allows open
// sign-up (ALLOW_SIGNUP).
export interface SignUpStatus {
  firstRun: boolean;
  canSignUp: boolean;
}

// null when the server can't be asked, so pages fall back to logging in
export async function readSignUpStatus(): Promise<SignUpStatus | null> {
  try {
    const response = await fetch(
      `${config.BACKEND_URL}/v1/user/sign-up-status`,
      { credentials: 'include' },
    );
    if (!response.ok) {
      return null;
    }
    const result = (await response.json())?.result;
    if (
      typeof result?.firstRun === 'boolean' &&
      typeof result?.canSignUp === 'boolean'
    ) {
      return { firstRun: result.firstRun, canSignUp: result.canSignUp };
    }
    return null;
  } catch {
    return null;
  }
}
