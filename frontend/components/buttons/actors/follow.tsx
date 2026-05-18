// use client: needs onClick handler and useMutation
"use client"

import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { useFollowActor } from '@/lib/queries/actors'
import { copy } from '@/lib/copy'
import { ROUTES } from '@/lib/constants'

interface Props {
  targetUsername: string
  targetActorUrl: string
  isFollowing: boolean
  token: string | undefined
}

export function ButtonActorFollow({ targetUsername, targetActorUrl, isFollowing, token }: Props) {
  const { mutate: follow, isPending } = useFollowActor()

  if (!token) {
    return (
      <Button variant="outline" size="sm" nativeButton={false} render={<Link href={ROUTES.signin} />}>
        {copy.actors.follow}
      </Button>
    )
  }

  return (
    <Button
      variant={isFollowing ? 'secondary' : 'outline'}
      size="sm"
      disabled={isPending}
      onClick={() => {
        if (isPending) return
        follow({
          actorUsername: targetUsername,
          targetActorUrl,
          token,
        })
      }}
      aria-label={isFollowing ? copy.actors.unfollow : copy.actors.follow}
    >
      {isFollowing ? copy.actors.following : copy.actors.follow}
    </Button>
  )
}
