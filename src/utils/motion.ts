/**
 * How long a sidebar takes to close. Matches --motion-slow in tokens.css:
 * the closing content stays on screen this long while it fades out.
 */
export const SIDEBAR_CLOSE_MS = 260;

/**
 * True when the user asked their OS for less motion, or when there is no
 * browser to animate in (tests, server rendering). Callers then switch state
 * at once instead of waiting for an exit animation.
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
