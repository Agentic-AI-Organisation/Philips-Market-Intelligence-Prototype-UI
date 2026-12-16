/**
 * Pure helpers for the shared user avatar: deriving initials from a
 * display name and picking a deterministic background color for them.
 */

// Avatars for *other* people (the signed-in user is always brand-600, see
// UserAvatar). Cool, Philips-friendly hues that stay distinct from each
// other and from brand-600, all dark enough for white initials (AA).
// Full class strings only — Tailwind's content scanner can't see names
// built at runtime (`bg-${color}-500` would never be generated).
const AVATAR_COLOR_CLASSES = [
  'bg-brand-800',
  'bg-blue-700',
  'bg-sky-700',
  'bg-cyan-700',
  'bg-teal-700',
  'bg-success-700',
  'bg-gray-600',
  'bg-gray-800',
] as const;

/**
 * "John Doe" -> "JD", "Mary Jane Smith" -> "MJ", "john" -> "JO".
 * Returns null when there is nothing to derive initials from.
 */
export function getInitials(name?: string | null): string | null {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return null;
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

/**
 * Deterministic color per name, so the same user always gets the same
 * avatar color. Stable across renders and reloads.
 */
export function getAvatarColorClass(name?: string | null): string {
  const trimmed = (name ?? '').trim();
  let hash = 0;
  for (let i = 0; i < trimmed.length; i++) {
    hash = (hash * 31 + trimmed.charCodeAt(i)) | 0;
  }
  const index = Math.abs(hash) % AVATAR_COLOR_CLASSES.length;
  return AVATAR_COLOR_CLASSES[index];
}
