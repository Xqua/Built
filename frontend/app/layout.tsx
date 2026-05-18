import type { Metadata } from "next"
import { Inter } from "next/font/google"
import "./globals.css"
import { Providers } from "./providers"
import { Nav } from "@/components/layouts/nav"

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
})

export const metadata: Metadata = {
  title: {
    default: "Built — Federated CAD Commons",
    template: "%s | Built",
  },
  description:
    "Share, remix, and build on FreeCAD models. Federated, forever.",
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
      className={`${inter.variable} h-full antialiased dark`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <Providers>
          <Nav />
          <main className="flex flex-col flex-1">{children}</main>
        </Providers>
      </body>
    </html>
  )
}
