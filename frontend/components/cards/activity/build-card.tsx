import * as React from "react"
import Image from "next/image"
import { cva } from "class-variance-authority"

import { cn } from "@/lib/utils"
import { Avatar } from "@/components/ui/avatar"
import { FedGlyph } from "@/components/layouts/fed-glyph"

type BuildSurface = "workbench" | "cnc" | "printer" | "bench" | "paper"

const surfaceClasses: Record<BuildSurface, string> = {
  workbench: "bg-[radial-gradient(120%_80%_at_30%_20%,rgba(255,240,210,0.55),transparent_60%),radial-gradient(80%_60%_at_80%_90%,rgba(40,30,20,0.4),transparent_70%),linear-gradient(160deg,#C9B69A_0%,#8E7858_45%,#5B4A36_100%)]",
  cnc:       "bg-[radial-gradient(80%_80%_at_60%_40%,rgba(220,220,225,0.6),transparent_65%),linear-gradient(170deg,#6B6E72_0%,#3D4044_50%,#22252A_100%)]",
  printer:   "bg-[radial-gradient(60%_60%_at_50%_35%,rgba(255,240,225,0.45),transparent_65%),linear-gradient(180deg,#2A2620_0%,#15120E_100%)]",
  bench:     "bg-[radial-gradient(70%_70%_at_35%_25%,rgba(240,230,210,0.5),transparent_60%),linear-gradient(165deg,#B5A788_0%,#7A6A50_50%,#3F3625_100%)]",
  paper:     "bg-[radial-gradient(80%_80%_at_50%_30%,#F5F0E2_0%,#E5DDC8_65%,#C8BCA0_100%)]",
}

interface BuildPhotoProps extends React.ComponentProps<"div"> {
  surface?: BuildSurface
  photoUrl?: string | null
  caption?: string
  captionRight?: string
}

function BuildPhoto({ className, surface = "workbench", photoUrl, caption, captionRight, children, ...props }: BuildPhotoProps) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded border border-rule",
        surfaceClasses[surface],
        className
      )}
      {...props}
    >
      {photoUrl && (
        <Image
          src={photoUrl}
          alt=""
          fill
          unoptimized
          className="object-cover"
          sizes="(min-width: 1024px) 20vw, (min-width: 640px) 33vw, 50vw"
        />
      )}
      {children}
      {(caption || captionRight) && (
        <div className="absolute inset-x-2 bottom-2 flex justify-between items-end font-mono text-[10.5px] tracking-wide text-paper [text-shadow:0_1px_4px_rgba(0,0,0,0.5)]">
          <span>{caption}</span>
          <span>{captionRight}</span>
        </div>
      )}
    </div>
  )
}

interface CardActivityBuildProps extends React.ComponentProps<"article"> {
  surface?: BuildSurface
  photoUrl?: string | null
  handle?: string
  actorInitial?: string
  machine?: string
  material?: string
  when?: string
  note?: string
  remote?: boolean
}

function CardActivityBuild({
  className,
  surface = "workbench",
  photoUrl,
  handle,
  actorInitial,
  machine,
  material,
  when,
  note,
  remote,
  ...props
}: CardActivityBuildProps) {
  const initial = actorInitial ?? (handle?.[1]?.toUpperCase() ?? "")

  return (
    <article
      className={cn("flex flex-col overflow-hidden rounded border border-rule bg-paper", className)}
      {...props}
    >
      <BuildPhoto
        surface={surface}
        photoUrl={photoUrl}
        caption={machine}
        captionRight={material}
        className="aspect-square rounded-none border-0"
      />
      <div className="p-3.5">
        <div className="flex items-center gap-2 mb-1.5">
          <Avatar size="xs" className="size-[22px] text-[10px]">{initial}</Avatar>
          <span className="font-mono text-xs text-ink truncate flex-1">{handle}</span>
          {remote && <FedGlyph size="sm" />}
        </div>
        {note && (
          <p className="text-[13.5px] text-ink-2 leading-snug mb-2 m-0">"{note}"</p>
        )}
        {when && (
          <div className="font-mono text-[11px] text-ink-3">{when}</div>
        )}
      </div>
    </article>
  )
}

export { CardActivityBuild, BuildPhoto }
