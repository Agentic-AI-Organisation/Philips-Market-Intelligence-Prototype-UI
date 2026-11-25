'use client'

import { OutletProvider } from '~/prototype/router'
import { AccountSignals } from '~/views/AccountSignals'

export default function AccountSignalsLayout({ children }: { children: React.ReactNode }) {
  return (
    <OutletProvider outlet={children}>
      <AccountSignals />
    </OutletProvider>
  )
}
