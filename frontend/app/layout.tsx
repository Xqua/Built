import type { Metadata } from "next"
import { IBM_Plex_Sans, IBM_Plex_Mono, Newsreader } from "next/font/google"
import "./globals.css"
import { Providers } from "./providers"
import { Nav } from "@/components/layouts/nav"
import { SiteFooter } from "@/components/layouts/footer"

const ibmPlexSans = IBM_Plex_Sans({
  variable: "--font-ibm-plex-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
})

const ibmPlexMono = IBM_Plex_Mono({
  variable: "--font-ibm-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
})

const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  style: ["normal", "italic"],
})

export const metadata: Metadata = {
  title: {
    default: "Built — Open CAD Commons",
    template: "%s | Built",
  },
  description:
    "Share, remix, and build on FreeCAD models. Open, forever.",
  openGraph: {
    type: "website",
    siteName: "Built",
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      className={`${ibmPlexSans.variable} ${ibmPlexMono.variable} ${newsreader.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-paper text-ink">
        <Providers>
          <Nav />
          <main className="flex flex-col flex-1">{children}</main>
          <SiteFooter />
        </Providers>
      </body>
    </html>
  )
}
