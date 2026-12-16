'use client'

import { Navigate } from '~/prototype/router'

// Home is the landing page; the Accounts list lives at /accounts.
export default function Page() {
  return <Navigate to="/home" replace />
}
