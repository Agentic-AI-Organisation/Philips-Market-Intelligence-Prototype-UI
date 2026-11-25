// Prototype: no Microsoft Graph, so there is never a profile photo and the
// avatar always falls back to the user's initials.
export async function getProfilePhotoUrl(_account: unknown): Promise<string | null> {
  return null;
}
