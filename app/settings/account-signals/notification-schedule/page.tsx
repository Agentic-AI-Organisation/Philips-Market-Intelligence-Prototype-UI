'use client'

// Disabled in the real UI too (its tab is greyed out) — redirect away.
import { Navigate } from '~/prototype/router'

export default function Page() {
  return <Navigate to="/settings/account-signals/refresh-schedule" replace />
}
