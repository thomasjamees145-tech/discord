import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'DiscordPromo — Promotion Management Platform',
  description: 'Manage Discord promotion campaigns across multiple servers',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <link href="https://fonts.googleapis.com/css2?family=Syne:wght@600;700;800&family=DM+Sans:wght@300;400;500;600&display=swap" rel="stylesheet"/>
      </head>
      <body className="bg-[#080b14] text-[#e2e8f0] font-sans antialiased">
        {children}
      </body>
    </html>
  )
}
