import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { CardModelSummary, CardModelSummarySkeleton } from "@/components/cards/models/summary"
import { getNodeInfo, searchModels } from "@/lib/sdk"
import { ROUTES } from "@/lib/constants"
import { copy } from "@/lib/copy"

export default async function HomePage() {
  // Fetch trending models — graceful fallback if backend is unreachable
  let models: unknown[] = []
  try {
    const { data } = await searchModels(undefined, { page_size: 6 })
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

  // Derive recently-built models from the search results already fetched above.
  // Models with build_count > 0 are shown in "Recent builds"; sorted by build_count DESC.
  // We slice to 3 for the grid. If none have builds yet, recentlyBuilt stays empty.
  const recentlyBuilt = (models as Array<Record<string, unknown>>)
    .filter((m) => typeof m["build_count"] === "number" && (m["build_count"] as number) > 0)
    .sort(
      (a, b) =>
        ((b["build_count"] as number) || 0) - ((a["build_count"] as number) || 0),
    )
    .slice(0, 3)

  // Fetch instance stats — graceful fallback
  let makerCount: number | null = null
  let modelCount: number | null = null
  try {
    const { data } = await getNodeInfo()
    if (data) {
      makerCount = data.usage?.users?.total ?? null
      modelCount = data.usage?.localPosts ?? null
    }
  } catch {
    // Backend not running — skip stats bar
  }

  return (
    <div className="flex flex-col">
      {/* ------------------------------------------------------------------ */}
      {/* Hero */}
      {/* ------------------------------------------------------------------ */}
      <section className="flex flex-col items-center justify-center gap-6 px-4 py-24 text-center sm:py-32">
        <h1 className="max-w-2xl text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
          {copy.landing.heroHeadline}
        </h1>
        <p className="max-w-xl text-lg text-muted-foreground leading-relaxed">
          {copy.landing.heroSubheading}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button size="lg" nativeButton={false} render={<Link href={ROUTES.search} />}>
            {copy.landing.ctaBrowse}
          </Button>
          <Button variant="outline" size="lg" nativeButton={false} render={<Link href={ROUTES.publish} />}>
            {copy.landing.ctaPublish}
          </Button>
        </div>
      </section>

      <Separator />

      {/* ------------------------------------------------------------------ */}
      {/* Trending models */}
      {/* ------------------------------------------------------------------ */}
      <section className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <h2 className="mb-6 text-xl font-semibold tracking-tight text-foreground">
          {copy.landing.trendingTitle}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {models.length > 0
            ? models.map((model, i) => (
                <CardModelSummary key={i} model={model} />
              ))
            : Array.from({ length: 6 }).map((_, i) => (
                <CardModelSummarySkeleton key={i} />
              ))}
        </div>
      </section>

      <Separator />

      {/* ------------------------------------------------------------------ */}
      {/* Recent builds */}
      {/* ------------------------------------------------------------------ */}
      <section className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <h2 className="mb-1 text-xl font-semibold tracking-tight text-foreground">
          {copy.landing.recentBuildsTitle}
        </h2>
        <p className="mb-6 text-sm text-muted-foreground">
          {copy.landing.recentBuildsSubtitle}
        </p>
        {recentlyBuilt.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {recentlyBuilt.map((model, i) => (
              <CardModelSummary key={i} model={model} />
            ))}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="aspect-[4/3] rounded-xl bg-secondary ring-1 ring-foreground/10 flex items-center justify-center"
              >
                <p className="text-xs text-muted-foreground">No builds yet</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Instance stats bar */}
      {/* ------------------------------------------------------------------ */}
      {(makerCount !== null || modelCount !== null) && (
        <>
          <Separator />
          <div className="flex items-center justify-center gap-6 px-4 py-6 text-sm text-muted-foreground">
            {makerCount !== null && (
              <span>
                <span className="font-semibold text-foreground tabular-nums">
                  {makerCount.toLocaleString()}
                </span>{" "}
                makers
              </span>
            )}
            {modelCount !== null && (
              <span>
                <span className="font-semibold text-foreground tabular-nums">
                  {modelCount.toLocaleString()}
                </span>{" "}
                models published
              </span>
            )}
          </div>
        </>
      )}
    </div>
  )
}
