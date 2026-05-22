import Image from 'next/image'

interface CoverMosaicProps {
  thumbnails: (string | null)[]
  className?: string
}

/**
 * Smart cover layout — adapts to the number of thumbnails:
 *   0  → empty placeholder
 *   1  → hero (single full image)
 *   2  → two horizontal rows
 *   3  → three horizontal rows
 *   4+ → 2×2 mosaic grid
 */
export function CoverMosaic({ thumbnails, className }: CoverMosaicProps) {
  const n = thumbnails.length

  const Cell = ({ url, sizes = '400px' }: { url: string | null; sizes?: string }) => (
    <div className="relative w-full h-full overflow-hidden bg-paper-2">
      {url && (
        <Image src={url} alt="" fill unoptimized className="object-cover" sizes={sizes} />
      )}
    </div>
  )

  const base = `aspect-[4/3] overflow-hidden ${className ?? ''}`

  if (n === 0) {
    return <div className={`${base} bg-paper-2`} />
  }

  if (n === 1) {
    return (
      <div className={`${base} relative bg-paper-2`}>
        {thumbnails[0] && (
          <Image
            src={thumbnails[0]}
            alt=""
            fill
            unoptimized
            className="object-cover"
            sizes="400px"
          />
        )}
      </div>
    )
  }

  if (n === 2) {
    return (
      <div className={`${base} grid grid-rows-2 gap-px bg-rule`}>
        <Cell url={thumbnails[0] ?? null} />
        <Cell url={thumbnails[1] ?? null} />
      </div>
    )
  }

  if (n === 3) {
    return (
      <div className={`${base} grid grid-rows-3 gap-px bg-rule`}>
        <Cell url={thumbnails[0] ?? null} />
        <Cell url={thumbnails[1] ?? null} />
        <Cell url={thumbnails[2] ?? null} />
      </div>
    )
  }

  // 4+ — 2×2 mosaic
  return (
    <div className={`${base} grid grid-cols-2 grid-rows-2 gap-px bg-rule`}>
      <Cell url={thumbnails[0] ?? null} sizes="200px" />
      <Cell url={thumbnails[1] ?? null} sizes="200px" />
      <Cell url={thumbnails[2] ?? null} sizes="200px" />
      <Cell url={thumbnails[3] ?? null} sizes="200px" />
    </div>
  )
}

/**
 * Compact 2×2 mosaic for small contexts (ranked rows, yours rows, profile cards).
 * Always renders a fixed-size container — fill it with thumbnails or bg-paper-2 cells.
 */
export function MiniMosaic({
  thumbnails,
  className,
}: {
  thumbnails: string[]
  className?: string
}) {
  return (
    <div
      className={`shrink-0 size-14 rounded border border-rule overflow-hidden grid grid-cols-2 gap-px bg-rule ${className ?? ''}`}
    >
      {[0, 1, 2, 3].map((i) => {
        const url = thumbnails[i] ?? null
        return url ? (
          <div key={i} className="relative overflow-hidden bg-paper-2">
            <Image src={url} alt="" fill unoptimized className="object-cover" sizes="28px" />
          </div>
        ) : (
          <div key={i} className="bg-paper-2" />
        )
      })}
    </div>
  )
}

/** Placeholder version used in browse cards where thumbnails aren't loaded yet */
export function CoverMosaicPlaceholder({ className }: { className?: string }) {
  return (
    <div className={`aspect-[4/3] grid grid-cols-2 grid-rows-2 gap-px bg-rule overflow-hidden ${className ?? ''}`}>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="bg-paper-2" />
      ))}
    </div>
  )
}
