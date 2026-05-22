// use client: useState for active tab, TanStack Query hooks
"use client"

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { PageHeader } from '@/components/layouts/page-header'
import { DayHeader } from '@/components/ui/day-header'
import { Button } from '@/components/ui/button'
import { TabsContent } from '@/components/ui/tabs'
import { TabsNotificationFilter } from '@/components/tabs/notifications/filter'
import { copy } from '@/lib/copy'
import { ROUTES } from '@/lib/constants'
import { useNotifications, useMarkNotificationsRead } from '@/lib/queries/notifications'
import { CardActivityNotification } from '@/components/cards/activity/notification'

interface Props {
  actorHandle: string
  token: string
  initialNotifications: unknown[]
  initialUnreadCount: number
}

export function NotificationsClient({ actorHandle: _actorHandle, token, initialNotifications, initialUnreadCount }: Props) {
  const [activeTab, setActiveTab] = useState('all')
  const router = useRouter()

  const { data: notificationsData } = useNotifications({
    type: activeTab === 'all' ? undefined : activeTab,
    initialData: activeTab === 'all' ? { notifications: initialNotifications, unread_count: initialUnreadCount } : undefined,
  })

  const { mutate: markRead } = useMarkNotificationsRead()

  const notificationsPayload = notificationsData && typeof notificationsData === 'object' && 'data' in (notificationsData as object)
    ? (notificationsData as { data: unknown }).data
    : notificationsData

  const notifications: unknown[] = (() => {
    if (!notificationsPayload || typeof notificationsPayload !== 'object') return initialNotifications
    const p = notificationsPayload as Record<string, unknown>
    const arr = p.notifications ?? p.items
    return Array.isArray(arr) ? arr : initialNotifications
  })()

  const unreadCount: number = (() => {
    if (!notificationsPayload || typeof notificationsPayload !== 'object') return initialUnreadCount
    const p = notificationsPayload as Record<string, unknown>
    return typeof p.unread_count === 'number' ? p.unread_count : initialUnreadCount
  })()

  return (
    <div className="mx-auto max-w-[1180px] px-8 py-11">
      <div className="flex justify-between items-end mb-6">
        <PageHeader
          title={
            <>
              {copy.notifications.title}
              {unreadCount > 0 && (
                <span className="text-sub font-normal text-ink-3 ml-3">
                  · <span className="tabular-nums">{unreadCount}</span> new
                </span>
              )}
            </>
          }
          blurb="Things directed at you. Grouped where it helps — not manufactured to drive sessions."
        />
        <div className="flex gap-2 self-start mt-14">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => markRead({ token, body: { all: true } })}
          >
            {copy.notifications.markAllRead}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => router.push(ROUTES.settings)}
          >
            {copy.notifications.preferences}
          </Button>
        </div>
      </div>

      <TabsNotificationFilter
        value={activeTab}
        onValueChange={setActiveTab}
        unreadCount={unreadCount}
      >
        <TabsContent value={activeTab}>
          {notifications.length === 0 ? (
            <div className="mt-16 text-center space-y-2">
              <p className="font-serif text-[20px] text-ink">{copy.notifications.emptyTitle}</p>
              <p className="text-sm text-ink-3">{copy.notifications.emptyBody}</p>
            </div>
          ) : (
            <div className="mt-6 max-w-[760px]">
              <DayHeader label="Today" />
              {notifications.map((n, i) => {
                const notif = n as Record<string, unknown>
                const type = String(notif.type ?? 'mention')
                const fromName = String(notif.from_actor_display_name ?? notif.from_actor_username ?? 'Someone')
                const verbMap: Record<string, string> = {
                  follow: 'followed you',
                  pin: 'pinned your model',
                  build: 'built your model',
                  remix: 'remixed your model',
                  mention: 'mentioned you',
                }
                const verb = verbMap[type] ?? 'interacted with your content'
                const when = notif.created_at ? new Date(String(notif.created_at)).toLocaleDateString('en', { month: 'short', day: 'numeric' }) : ''
                return (
                  <CardActivityNotification
                    key={String(notif.id ?? i)}
                    kind={type}
                    handle={fromName}
                    avatar={String(notif.from_actor_display_name ?? notif.from_actor_username ?? '?')[0]?.toUpperCase()}
                    verb={verb}
                    when={when}
                    unread={!notif.read}
                    last={i === notifications.length - 1}
                  />
                )
              })}
            </div>
          )}
        </TabsContent>
      </TabsNotificationFilter>
    </div>
  )
}
