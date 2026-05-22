// use client: useState for text/mode, useMutation for posting
"use client"

import { useState } from 'react'
import Link from 'next/link'
import { useMutation } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Avatar } from '@/components/ui/avatar'
import { createNote } from '@/lib/sdk'
import { copy } from '@/lib/copy'
import { ROUTES } from '@/lib/constants'

interface Props {
  token?: string
  actorUsername?: string
  /** Called after a successful post — use to trigger immediate feed flush. */
  onPosted?: () => void
}

export function PostComposer({ token, actorUsername, onPosted }: Props) {
  const [text, setText] = useState('')
  const [posted, setPosted] = useState(false)

  const { mutate: postNote, isPending } = useMutation({
    mutationFn: () => {
      if (!token || !actorUsername) throw new Error('Not authenticated')
      return createNote(actorUsername, text.trim(), token)
    },
    onSuccess: () => {
      setText('')
      setPosted(true)
      // Trigger immediate flush in the timeline feed (bypasses the 10s diff)
      onPosted?.()
      setTimeout(() => setPosted(false), 2500)
    },
  })

  if (!token) {
    return (
      <div className="border border-rule rounded bg-paper px-4 py-3 mb-6 flex items-center justify-between">
        <p className="font-mono text-[12px] text-ink-3">{copy.timeline.postComposerSignInPrompt}</p>
        <Button variant="outline" size="sm" nativeButton={false} render={<Link href={ROUTES.signin} />}>
          Sign in
        </Button>
      </div>
    )
  }

  const initial = actorUsername?.[0]?.toUpperCase() ?? '?'

  return (
    <div className="border border-rule rounded bg-paper p-4 mb-6">
      <div className="flex gap-3 items-start">
        <Avatar size="sm" className="size-8 text-[13px] shrink-0 mt-0.5">{initial}</Avatar>
        <div className="flex-1 space-y-3">
          {posted ? (
            <p className="font-mono text-[12px] text-ink-3 py-2">Posted.</p>
          ) : (
            <>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={copy.timeline.postComposerPlaceholder}
                rows={2}
                className="w-full resize-none rounded border border-rule bg-paper px-3 py-2 font-sans text-[14px] text-ink placeholder:text-ink-3 focus:outline-none focus:ring-1 focus:ring-rule transition-all"
                onFocus={(e) => { e.currentTarget.rows = 3 }}
                onBlur={(e) => { if (!text) e.currentTarget.rows = 2 }}
                disabled={isPending}
              />
              <div className="flex items-center justify-end">
                <Button
                  variant="default"
                  size="sm"
                  disabled={!text.trim() || isPending}
                  onClick={() => postNote()}
                >
                  {isPending ? 'Posting…' : copy.timeline.postComposerSubmit}
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
