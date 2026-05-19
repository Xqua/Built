import Link from "next/link"
import Image from "next/image"
import { Card, CardContent, CardFooter } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { ROUTES } from "@/lib/constants"
import { copy } from "@/lib/copy"

// Narrow the fields we need from the unknown SDK response.
// Handles both the search result shape (author / build_count) and potential
// REST model shape (actor_username / built_count).
interface ModelSummaryFields {
  name: string
  slug: string
  actorUsername: string
  thumbnailUrl: string | null
  format: string | null
  license: string | null
  buildCount: number
}

function extractSlugFromUrl(url: string): string {
  // e.g. http://host/users/username/slug-here → "slug-here"
  const segments = url.replace(/\/$/, "").split("/")
  return segments[segments.length - 1] ?? ""
}

function narrowModel(raw: unknown): ModelSummaryFields | null {
  if (typeof raw !== "object" || raw === null) return null
  const r = raw as Record<string, unknown>

  // Require at minimum a name and something to build a link from
  if (typeof r["name"] !== "string") return null

  // Resolve actor username — search result uses "author", REST uses "actor_username"
  const actorUsername =
    typeof r["author"] === "string"
      ? r["author"]
      : typeof r["actor_username"] === "string"
        ? r["actor_username"]
        : null
  if (!actorUsername) return null

  // Resolve slug — may be explicit or derivable from url / id
  let slug: string | null = null
  if (typeof r["slug"] === "string" && r["slug"]) {
    slug = r["slug"]
  } else if (typeof r["url"] === "string") {
    slug = extractSlugFromUrl(r["url"])
  } else if (typeof r["id"] === "string") {
    slug = extractSlugFromUrl(r["id"])
  }
  if (!slug) return null

  // build_count (search) or built_count (REST)
  const buildCount =
    typeof r["build_count"] === "number"
      ? r["build_count"]
      : typeof r["built_count"] === "number"
        ? r["built_count"]
        : 0

  // Rewrite any backend-internal thumbnail URL (kubo-a:8080 or a.built.local:*)
  // to the public-facing backend gateway so browsers can load the image.
  const rawThumb = typeof r["thumbnail_url"] === "string" ? r["thumbnail_url"] : null
  const thumbCid = rawThumb?.match(/\/ipfs\/([A-Za-z0-9]+)/)?.[1] ?? null
  const publicBase = process.env.NEXT_PUBLIC_BUILT_API_URL ?? "http://localhost:8001"
  const thumbnailUrl = thumbCid ? `${publicBase}/ipfs/${thumbCid}` : null

  return {
    name: r["name"],
    slug,
    actorUsername,
    thumbnailUrl,
    format: typeof r["format"] === "string" ? r["format"] : null,
    license: typeof r["license"] === "string" ? r["license"] : null,
    buildCount,
  }
}

interface CardModelSummaryProps {
  model: unknown
}

export function CardModelSummary({ model }: CardModelSummaryProps) {
  const m = narrowModel(model)
  if (!m) return <CardModelSummarySkeleton />

  const href = ROUTES.modelDetail(m.actorUsername, m.slug)

  return (
    <Link href={href} className="group block focus:outline-none">
      <Card className="h-full transition-all duration-150 group-hover:ring-primary/40 group-focus-visible:ring-primary">
        {/* Thumbnail */}
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-t-xl bg-secondary">
          {m.thumbnailUrl ? (
            <Image
              src={m.thumbnailUrl}
              alt={m.name}
              fill
              unoptimized  // IPFS CIDs are content-addressed + immutable — no CDN optimisation needed
              className="object-cover"
              sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-primary/20 via-secondary to-muted" />
          )}
        </div>

        <CardContent className="pt-3 pb-0">
          <p className="text-xs text-muted-foreground mb-0.5">
            @{m.actorUsername}
          </p>
          <h3 className="font-medium text-sm text-foreground leading-snug line-clamp-2">
            {m.name}
          </h3>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {m.format && (
              <Badge variant="secondary" className="text-xs font-mono">
                {m.format}
              </Badge>
            )}
            {m.license && (
              <Badge variant="outline" className="text-xs">
                {m.license}
              </Badge>
            )}
          </div>
        </CardContent>

        {m.buildCount > 0 && (
          <CardFooter className="text-xs text-muted-foreground">
            {copy.models.buildCount(m.buildCount)}
          </CardFooter>
        )}
      </Card>
    </Link>
  )
}

export function CardModelSummarySkeleton() {
  return (
    <Card className="h-full">
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-t-xl">
        <Skeleton className="absolute inset-0" />
      </div>
      <CardContent className="pt-3 pb-0">
        <Skeleton className="h-3 w-20 mb-1.5" />
        <Skeleton className="h-4 w-full mb-1" />
        <Skeleton className="h-4 w-3/4 mb-2" />
        <div className="flex gap-1.5">
          <Skeleton className="h-5 w-14" />
          <Skeleton className="h-5 w-20" />
        </div>
      </CardContent>
      <CardFooter>
        <Skeleton className="h-3 w-32" />
      </CardFooter>
    </Card>
  )
}
