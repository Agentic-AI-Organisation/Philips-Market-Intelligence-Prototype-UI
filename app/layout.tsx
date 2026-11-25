import type { Metadata, Viewport } from 'next'
import { AppProviders } from '~/prototype/AppProviders'
import './globals.css'

export const metadata: Metadata = {
  title: 'Account Intelligence',
  description:
    'Prototype of the Account Intelligence UI — accounts, research insights, chat assistant and admin settings, running on mock data.',
  icons: {
    icon: [{ url: '/shield.svg', type: 'image/svg+xml' }],
  },
}

export const viewport: Viewport = {
  colorScheme: 'light',
  themeColor: '#ffffff',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className="light">
      <body className="antialiased">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  )
}
