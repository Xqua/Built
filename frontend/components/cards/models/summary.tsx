import Link from "next/link"
import Image from "next/image"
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

  const thumbnailUrl = typeof r["thumbnail_url"] === "string" && r["thumbnail_url"] ? r["thumbnail_url"] : null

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
    <Link
      href={href}
      className="flex flex-col overflow-hidden rounded border border-rule bg-paper no-underline text-ink hover:border-ink-2 transition-colors"
    >
      {/* Thumbnail */}
      <div className="relative aspect-[4/3] w-full overflow-hidden border-b border-rule bg-paper-2">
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
          <div className="absolute inset-0 bg-gradient-to-b from-paper to-paper-2 dark:from-paper-2 dark:to-paper-3" />
        )}
        {m.format && (
          <Badge size="sm" className="absolute left-2.5 top-2.5">
            {m.format}
          </Badge>
        )}
      </div>

      <div className="p-3.5">
        <p className="font-mono text-[11px] text-ink-3 mb-0.5">
          @{m.actorUsername}
        </p>
        <h3 className="font-serif text-base font-medium leading-tight text-ink line-clamp-2 mb-2">
          {m.name}
        </h3>
        {m.license && (
          <div className="flex flex-wrap gap-1.5 mt-1">
            <Badge size="sm" variant="steel">{m.license}</Badge>
          </div>
        )}
      </div>

      {m.buildCount > 0 && (
        <div className="px-3.5 pb-3.5 pt-0 font-mono text-[11px] text-ink-3 border-t border-rule-soft mt-auto">
          {copy.models.buildCount(m.buildCount)}
        </div>
      )}
    </Link>
  )
}

export function CardModelSummarySkeleton() {
  return (
    <div className="flex flex-col overflow-hidden rounded border border-rule bg-paper">
      <div className="relative aspect-[4/3] w-full overflow-hidden border-b border-rule bg-paper-2">
        <Skeleton className="absolute inset-0" />
      </div>
      <div className="p-3.5">
        <Skeleton className="h-3 w-20 mb-1.5" />
        <Skeleton className="h-4 w-full mb-1" />
        <Skeleton className="h-4 w-3/4 mb-2" />
        <div className="flex gap-1.5">
          <Skeleton className="h-5 w-14" />
        </div>
      </div>
      <div className="px-3.5 pb-3.5 pt-0 border-t border-rule-soft mt-auto">
        <Skeleton className="h-3 w-32" />
      </div>
    </div>
  )
}
