import Image from "next/image"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { CardModelSummary, CardModelSummarySkeleton } from "@/components/cards/models/summary"
import { Eyebrow } from "@/components/ui/eyebrow"
import { Stat, StatGrid } from "@/components/ui/stat"
import { SectionHeader } from "@/components/layouts/section-header"
import { getNodeInfo, searchModels, getBuildsRecent } from "@/lib/sdk"
import { ROUTES } from "@/lib/constants"
import { copy } from "@/lib/copy"
import { CardActivityBuild } from "@/components/cards/activity/build-card"

export const metadata = {
  title: 'Built — Open CAD Commons',
  description: 'Share, remix, and build on FreeCAD models. Open, forever.',
  openGraph: {
    type: 'website' as const,
    title: 'Built — Open CAD Commons',
    description: 'Share, remix, and build on FreeCAD models. Open, forever.',
    images: [{ url: '/og-default.png' }],
  },
}

export default async function HomePage() {
  // Fetch trending models — graceful fallback if backend is unreachable
  let models: unknown[] = []
  try {
    const { data } = await searchModels(undefined, { page_size: 8 })
    if (
      data &&
      typeof data === "object" &&
      "results" in data &&
      Array.isArray((data as Record<string, unknown>)["results"])
    ) {
      models = (data as Record<string, unknown[]>)["results"]
    }
  } catch {
    // Backend not running — show skeletons
  }

  // Fetch recent builds — graceful fallback if backend is unreachable
  let recentBuilds: Array<Record<string, unknown>> = []
  try {
    const { data } = await getBuildsRecent({ pageSize: 5 })
    if (
      data &&
      typeof data === 'object' &&
      'builds' in data &&
      Array.isArray((data as Record<string, unknown>)['builds'])
    ) {
      recentBuilds = (data as { builds: Array<Record<string, unknown>> }).builds
    }
  } catch {
    // Backend not running — show empty section
  }

  // Fetch instance stats — graceful fallback
  let makerCount: number | null = null
  let modelCount: number | null = null
  let peerCount: number | null = null
  try {
    const { data } = await getNodeInfo()
    if (data) {
      makerCount = data.usage?.users?.total ?? null
      modelCount = data.usage?.localPosts ?? null
      peerCount = (data.metadata as Record<string, number> | undefined)?.peerCount ?? null
    }
  } catch {
    // Backend not running — skip stats
  }

  return (
    <div className="flex flex-col bg-paper">
      {/* ------------------------------------------------------------------ */}
      {/* Hero */}
      {/* ------------------------------------------------------------------ */}
      <section className="container-page py-16">
        <div className="grid gap-14 items-center" style={{ gridTemplateColumns: '1.05fr 1fr' }}>
          <div>
            <Eyebrow className="block mb-5.5">built.club · est. 2026</Eyebrow>
            <h1 className="text-display m-0">
              An open<br />
              commons for<br />
              <em className="italic text-steel">parametric design.</em>
            </h1>
            <p className="text-lede mt-7 max-w-140">
              {copy.landing.heroSubheading}
            </p>
            <div className="flex gap-2.5 mt-8">
              <Button size="lg" nativeButton={false} render={<Link href={ROUTES.signup} />}>
                Create your account
              </Button>
              <Button variant="secondary" size="lg" nativeButton={false} render={<Link href={ROUTES.search} />}>
                Browse models →
              </Button>
            </div>
          </div>
          <div className="hidden lg:block">
            <Image src="/hero.svg" alt="" width={0} height={0} className="w-full h-auto" unoptimized />
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Stats strip — always visible */}
      {/* ------------------------------------------------------------------ */}
      <div className="border-t border-b border-rule bg-paper-2">
        <div className="container-page py-6 grid grid-cols-5">
          <Stat value={modelCount?.toLocaleString() ?? '—'} label="Models" size="md" />
          <Stat value={makerCount?.toLocaleString() ?? '—'} label="Makers on this server" size="md" />
          <Stat value="—" label="Builds in the wild" size="md" />
          <Stat value={peerCount?.toLocaleString() ?? '—'} label="Connected servers" size="md" />
          <Stat value="—" label="People we see across" size="md" muted />
        </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Trending models */}
      {/* ------------------------------------------------------------------ */}
      <section className="container-page section-gap">
        <SectionHeader title="Trending this week" subtitle="on this server + connected" />
        <div className="grid gap-4.5 sm:grid-cols-2 lg:grid-cols-4">
          {models.length > 0
            ? models.map((model, i) => (
              <CardModelSummary key={i} model={model} />
            ))
            : Array.from({ length: 8 }).map((_, i) => (
              <CardModelSummarySkeleton key={i} />
            ))}
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Recent builds — film strip */}
      {/* ------------------------------------------------------------------ */}
      <section className="container-page section-gap">
        <SectionHeader
          title={copy.landing.recentBuildsTitle}
          subtitle={copy.landing.recentBuildsSubtitle}
          right={<a href={ROUTES.builds} className="text-caption no-underline hover:text-ink">All builds →</a>}
        />
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
          {recentBuilds.length > 0
            ? (() => {
                const now = new Date().getTime()
                function buildSurface(machine: string | undefined) {
                  if (!machine) return 'workbench' as const
                  const m = machine.toLowerCase()
                  if (m.includes('cnc') || m.includes('mill')) return 'cnc' as const
                  if (m.includes('prusa') || m.includes('bambu') || m.includes('print')) return 'printer' as const
                  if (m.includes('laser')) return 'bench' as const
                  return 'workbench' as const
                }
                function buildWhen(createdAt: unknown) {
                  const min = Math.floor((now - new Date(String(createdAt ?? '')).getTime()) / 60000)
                  return min < 60 ? `${min}m ago` : min < 1440 ? `${Math.floor(min / 60)}h ago` : `${Math.floor(min / 1440)}d ago`
                }
                return recentBuilds.map((build, i) => {
                  const machine = build.machine ? String(build.machine) : undefined
                  return (
                    <CardActivityBuild
                      key={String(build.id ?? i)}
                      surface={buildSurface(machine)}
                      photoUrl={build.photo_url ? String(build.photo_url) : undefined}
                      handle={build.actor_username ? `@${String(build.actor_username)}` : undefined}
                      machine={machine}
                      material={build.material ? String(build.material) : undefined}
                      note={build.notes ? String(build.notes) : undefined}
                      when={buildWhen(build.created_at)}
                      remote={Boolean(build.is_remote)}
                    />
                  )
                })
              })()
            : Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="relative overflow-hidden rounded border border-rule">
                <div className="aspect-square photo-workbench" />
                <div className="p-3.5">
                  <div className="font-mono text-[12px] text-ink-3">No builds yet</div>
                </div>
              </div>
            ))}
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Why Built */}
      {/* ------------------------------------------------------------------ */}
      <section className="container-page pt-21">
        <header className="pb-3.5 border-b border-rule mb-9">
          <Eyebrow as="span" className="block mb-1.5">Why we are doing this</Eyebrow>
          <h2 className="text-hero m-0 max-w-225">
            Every previous maker site has died. We are building{' '}
            <em className="italic text-steel">something that won&apos;t.</em>
          </h2>
        </header>
        <div className="grid gap-12 grid-cols-3 mt-9">
          {(
            [
              {
                n: '01',
                title: copy.landing.principleTitle1,
                body: copy.landing.principleBody1,
                foot: 'Connects with Mastodon and other open servers.',
              },
              {
                n: '02',
                title: copy.landing.principleTitle2,
                body: copy.landing.principleBody2,
                foot: 'FCStd · STEP · STL · SCAD · KiCad · Build123d.',
              },
              {
                n: '03',
                title: copy.landing.principleTitle3,
                body: copy.landing.principleBody3,
                foot: 'A museum, not a feed.',
              },
            ] as const
          ).map(({ n, title, body, foot }) => (
            <div key={n}>
              <span className="font-mono text-[11px] text-ink-3 tracking-[0.1em] uppercase">{n}</span>
              <h3 className="text-sub mt-3 mb-3">{title}</h3>
              <p className="text-[15.5px] leading-relaxed text-ink-2 mb-3">{body}</p>
              <p className="font-mono text-[12px] text-ink-3">{foot}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── Connected servers ────────────────────────────── */}
      <section className="container-page pt-[84px]">
        <SectionHeader
          title="Who we connect with"
          right={
            <span className="font-mono text-[12px] text-ink-3">
              {peerCount !== null ? peerCount : '—'} connected servers · auto-updated
            </span>
          }
        />
        <div className="rounded border border-rule bg-paper-2 p-6 text-center">
          <p className="font-mono text-[13px] text-ink-3">
            Network view coming in v0.2 — {peerCount ?? 'no'} peer{peerCount !== 1 ? 's' : ''} connected.
          </p>
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* CTA Band */}
      {/* ------------------------------------------------------------------ */}
      <section className="border-t border-rule mt-[72px] bg-ink">
        <div
          className="container-page py-[60px] text-paper grid gap-14 items-center"
          style={{ gridTemplateColumns: '1.2fr 1fr' }}
        >
          <div>
            <h3 className="font-serif text-[48px] leading-[1.05] tracking-[-0.02em] font-normal m-0">
              Publish your first model<br />in{' '}
              <em className="italic" style={{ color: '#D8A87D' }}>under 90 seconds</em>.
            </h3>
            <p
              className="text-[16px] mt-[18px] leading-relaxed max-w-[520px] text-paper/70"
            >
              Drop an FCStd file. We render a preview, detect parameters, generate the STL and STEP.
              You fill in title, license, tags. Hit publish.
            </p>
          </div>
          <div className="flex flex-col gap-2.5">
            <Button
              className="h-[52px] text-[16px] bg-paper text-ink border-paper hover:bg-paper/90 justify-center w-full"
              nativeButton={false}
              render={<Link href={ROUTES.signup} />}
            >
              Create account on built.club
            </Button>
            <Button
              variant="outline"
              className="h-[52px] text-[16px] text-paper border-paper/30 hover:bg-paper/10 justify-center w-full"
              nativeButton={false}
              render={<Link href={ROUTES.search} />}
            >
              Browse models →
            </Button>
          </div>
        </div>
      </section>
    </div>
  )
}
