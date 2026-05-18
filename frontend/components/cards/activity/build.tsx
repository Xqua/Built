import Image from 'next/image'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader } from '@/components/ui/card'

export interface BuildItem {
  id: string
  builder_id: string
  builder_username: string
  material: string | null
  machine: string | null
  notes: string | null
  photo_url: string | null
  created_at: string
}

function getInitials(username: string): string {
  return username.slice(0, 2).toUpperCase()
}

function relativeTime(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime()
  const diffSec = Math.floor(diffMs / 1000)
  if (diffSec < 60) return 'just now'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin} ${diffMin === 1 ? 'minute' : 'minutes'} ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr} ${diffHr === 1 ? 'hour' : 'hours'} ago`
  const diffDay = Math.floor(diffHr / 24)
  if (diffDay < 30) return `${diffDay} ${diffDay === 1 ? 'day' : 'days'} ago`
  const diffMonth = Math.floor(diffDay / 30)
  if (diffMonth < 12) return `${diffMonth} ${diffMonth === 1 ? 'month' : 'months'} ago`
  return `${Math.floor(diffMonth / 12)} years ago`
}

interface Props {
  build: BuildItem
}

export function CardBuildActivity({ build }: Props) {
  const { builder_username, notes, material, machine, photo_url, created_at } = build

  return (
    <Card size="sm" className="overflow-hidden">
      {photo_url && (
        <div className="relative w-full" style={{ aspectRatio: '4/3' }}>
          <Image
            src={photo_url}
            alt={`Build photo by @${builder_username}`}
            fill
            className="object-cover"
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
          />
        </div>
      )}

      <CardHeader>
        <div className="flex items-center gap-2">
          <Avatar size="sm">
            <AvatarFallback>{getInitials(builder_username)}</AvatarFallback>
          </Avatar>
          <p className="text-sm font-medium">
            <span className="text-muted-foreground">@{builder_username}</span>
            {' built this'}
          </p>
        </div>
      </CardHeader>

      <CardContent className="space-y-2">
        {notes && (
          <p className="text-sm text-muted-foreground line-clamp-3">{notes}</p>
        )}

        {(material || machine) && (
          <div className="flex flex-wrap gap-1">
            {material && (
              <Badge variant="secondary" className="text-xs">
                {material}
              </Badge>
            )}
            {machine && (
              <Badge variant="outline" className="text-xs">
                {machine}
              </Badge>
            )}
          </div>
        )}

        <p className="text-xs text-muted-foreground">{relativeTime(created_at)}</p>
      </CardContent>
    </Card>
  )
}
