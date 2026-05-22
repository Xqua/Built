import * as React from "react"

import { cn } from "@/lib/utils"
import { Eyebrow } from "@/components/ui/eyebrow"
import { BuiltMark } from "@/components/layouts/built-mark"
import { Separator } from "@/components/ui/separator"
import { ROUTES } from "@/lib/constants"

interface FooterLink { label: string; href: string }

function FooterColumn({ title, links }: { title: string; links: FooterLink[] }) {
  return (
    <div>
      <Eyebrow className="mb-3 block">{title}</Eyebrow>
      <ul className="m-0 p-0 list-none flex flex-col gap-2">
        {links.map((l) => (
          <li key={l.label}>
            <a href={l.href} className="text-[13px] text-ink-2 no-underline hover:text-ink">{l.label}</a>
          </li>
        ))}
      </ul>
    </div>
  )
}

function SiteFooter({ className, ...props }: React.ComponentProps<"footer">) {
  return (
    <footer
      className={cn("mx-auto max-w-[1280px] px-8 pt-7 pb-10", className)}
      {...props}
    >
      <div className="grid grid-cols-[1.4fr_1fr_1fr_1fr] gap-8">
        <div>
          <BuiltMark />
          <p className="text-[13px] text-ink-3 leading-relaxed mt-3 max-w-[320px]">
            An open commons for parametric design.
          </p>
        </div>
        <FooterColumn title="This server" links={[
          { label: "About built.club", href: "#" },
          { label: "Server rules", href: "#" },
          { label: "Connected servers", href: "#" },
          { label: "Source code", href: "#" },
        ]} />
        <FooterColumn title="The commons" links={[
          { label: "How connecting works", href: "#" },
          { label: "Why parametric", href: "#" },
          { label: "License guide", href: "#" },
          { label: "Run your own", href: "#" },
        ]} />
        <FooterColumn title="Get in" links={[
          { label: "Sign up", href: ROUTES.signup },
          { label: "Sign in", href: ROUTES.signin },
          { label: "Find a server", href: "#" },
          { label: "Mastodon", href: "#" },
        ]} />
      </div>
      <Separator variant="tick" className="mt-7" />
      <div className="flex justify-between items-center mt-3.5 font-mono text-[11px] text-ink-3">
        <span>built.club · v0.1 · AGPL-3.0 · open source · yours forever</span>
        <span>this page · <span className="tabular-nums">— ms</span></span>
      </div>
    </footer>
  )
}

export { SiteFooter, FooterColumn }
