'use client'

import { OutletProvider } from '~/prototype/router'
import { Settings } from '~/views/Settings'

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <OutletProvider outlet={children}>
      <Settings />
    </OutletProvider>
  )
}
