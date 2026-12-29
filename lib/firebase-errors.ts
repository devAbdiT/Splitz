/**
 * Convert Firebase Authentication error codes into calm, friendly messages.
 * Never expose raw "Firebase: Error (auth/...)" strings in the UI.
 */
export function getFriendlyAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code: unknown }).code)
      : '';

  switch (code) {
    case 'auth/invalid-email':
      return 'That email address doesn’t look right. Please double-check it.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact support if this is a mistake.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Email or password is incorrect. Please try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Choose a stronger password (at least 6 characters).';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a minute and try again.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed before finishing. Give it another try.';
    case 'auth/account-exists-with-different-credential':
      return 'This email is already linked to another sign-in method. Use that one instead.';
    case 'auth/network-request-failed':
      return 'Network error. Check your connection and try again.';
    default:
      return 'Something went wrong while signing you in. Please try again.';
  }
}
