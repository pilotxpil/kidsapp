/**
 * Hand-off from the login screen to the register screen when "Continue with Google" finds no
 * account: the register screen asks for the family details and finishes with the same token.
 * In memory only (a page reload on web drops it and the register screen starts over).
 */
export interface PendingGoogleSignup {
  credential: string;
  email: string;
  name: string;
}

let pending: PendingGoogleSignup | null = null;

export function setPendingGoogleSignup(next: PendingGoogleSignup | null) {
  pending = next;
}

export function peekPendingGoogleSignup(): PendingGoogleSignup | null {
  return pending;
}
