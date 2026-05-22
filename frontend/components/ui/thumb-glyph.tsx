import * as React from "react"

import { cn } from "@/lib/utils"

type ThumbKind = "bracket" | "case" | "comb" | "hex" | "kicad" | "cam" | "cube" | "scad"

function hexPolygon(cx: number, cy: number, r: number): string {
  const pts: string[] = []
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 6 + (i * Math.PI) / 3
    pts.push(`${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`)
  }
  return pts.join(" ")
}

interface ThumbGlyphProps extends React.ComponentProps<"svg"> {
  kind: ThumbKind
}

function ThumbGlyph({ className, kind, ...props }: ThumbGlyphProps) {
  const stroke = 1.4

  return (
    <svg
      viewBox="0 0 200 130"
      className={cn("w-full h-full text-ink", className)}
      {...props}
    >
      <g fill="none" stroke="currentColor" strokeWidth={stroke}>
        {kind === "bracket" && (
          <>
            <path d="M50 90 L150 90 L165 80 L65 80 Z" />
            <path d="M50 90 L50 30 L150 30 L150 90" />
            <path d="M50 30 L65 22 L165 22 L150 30" />
            <path d="M150 90 L165 80 L165 22 L150 30" />
            <circle cx="80"  cy="60" r="4" />
            <circle cx="120" cy="60" r="4" />
          </>
        )}
        {kind === "case" && (
          <>
            <rect x="40" y="36" width="120" height="70" />
            <rect x="50" y="46" width="100" height="50" />
            {[56, 64, 72, 80, 88, 96].map((x) => (
              <line key={x} x1={x} y1="46" x2={x} y2="96" />
            ))}
            <circle cx="135" cy="71" r="6" />
          </>
        )}
        {kind === "comb" && (
          <>
            <path d="M30 80 L170 80 L170 95 L30 95 Z" />
            {Array.from({ length: 9 }).map((_, i) => (
              <path key={i} d={`M${42 + i * 15} 80 v-30 a6 6 0 0 1 6 -6 a6 6 0 0 1 6 6 v30`} />
            ))}
          </>
        )}
        {kind === "hex" && (
          ([[60,40],[80,75],[60,110],[100,40],[120,75],[100,110],[140,40],[160,75],[140,110]] as [number,number][])
            .map(([x, y], i) => <polygon key={i} points={hexPolygon(x, y, 16)} />)
        )}
        {kind === "kicad" && (
          <>
            <rect x="30" y="30" width="140" height="70" />
            <rect x="50" y="46" width="40"  height="20" />
            <rect x="110" y="46" width="40" height="20" />
            <rect x="50" y="76" width="100" height="14" />
            {Array.from({ length: 7 }).map((_, i) => (
              <circle key={i} cx={40 + i * 20} cy={108} r="2.5" fill="currentColor" />
            ))}
          </>
        )}
        {kind === "cam" && (
          <>
            <path d="M40 95 L160 95 L160 80 L130 80 L130 50 L70 50 L70 80 L40 80 Z" />
            <circle cx="100" cy="80" r="14" />
            <path d="M100 66 L100 94 M86 80 L114 80" />
          </>
        )}
        {kind === "cube" && (
          <>
            <path d="M60 30 L140 30 L160 50 L80 50 Z" />
            <path d="M60 30 L60 100 L80 110 L80 50" />
            <path d="M80 50 L160 50 L160 90 L80 110" />
            <path d="M60 100 L80 110" />
            <circle cx="100" cy="78" r="4" />
          </>
        )}
        {kind === "scad" && (
          <g fontFamily="IBM Plex Mono, monospace" fontSize="10" fill="hsl(var(--ink-2))" stroke="none">
            <text x="22" y="42">module bracket(</text>
            <text x="30" y="56">  w=80, h=60</text>
            <text x="22" y="70">{") {"}</text>
            <text x="30" y="84">  difference()</text>
            <text x="22" y="98">{"}"}</text>
          </g>
        )}
      </g>
    </svg>
  )
}

export { ThumbGlyph }
export type { ThumbKind }
