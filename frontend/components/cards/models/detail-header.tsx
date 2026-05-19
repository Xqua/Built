import Link from 'next/link'
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { ROUTES } from '@/lib/constants'
import { copy } from '@/lib/copy'

interface Props {
  model: Record<string, unknown>
  actor: Record<string, unknown>
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('')
}

export function CardModelDetailHeader({ model, actor }: Props) {
  // REST shape: username / display_name / avatar_url
  // AP shape (fallback): preferredUsername / name / icon.url
  const username = String(actor.username ?? actor.preferredUsername ?? '')
  const displayName = String(actor.display_name ?? actor.name ?? actor.preferredUsername ?? username)
  const rawAvatarUrl = typeof actor.avatar_url === 'string' ? actor.avatar_url : null
  const apAvatarUrl =
    typeof actor.icon === 'object' && actor.icon !== null
      ? String((actor.icon as Record<string, unknown>).url ?? '')
      : ''
  const avatarUrl = rawAvatarUrl ?? apAvatarUrl

  const modelName = String(model.name ?? model.slug ?? '')
  const format = String(model.format ?? '')
  const license = String(model.license ?? '')
  const buildCount = Number(model.built_count ?? model.build_count ?? 0)
  const pinCount = Number(model.pin_count ?? 0)

  return (
    <div className="space-y-3">
      {/* Author row */}
      <div className="flex items-center gap-2">
        <Avatar size="sm">
          {avatarUrl && <AvatarImage src={avatarUrl} alt={displayName} />}
          <AvatarFallback>{getInitials(displayName)}</AvatarFallback>
        </Avatar>
        <Link
          href={ROUTES.actorProfile(username)}
          className="text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          @{username}
        </Link>
      </div>

      {/* Model title */}
      <h1 className="text-2xl font-semibold leading-snug tracking-tight">
        {modelName}
      </h1>

      {/* Badges row */}
      <div className="flex flex-wrap gap-2">
        {format && (
          <Badge variant="secondary" className="font-mono">
            {format}
          </Badge>
        )}
        {license && (
          <Badge variant="outline">{license}</Badge>
        )}
      </div>

      {/* Stats row */}
      <div className="flex items-center gap-4 text-sm text-muted-foreground">
        {buildCount > 0 && (
          <span>{copy.models.buildCount(buildCount)}</span>
        )}
        {pinCount > 0 && (
          <span>{pinCount} {pinCount === 1 ? 'pin' : 'pins'}</span>
        )}
      </div>
    </div>
  )
}
