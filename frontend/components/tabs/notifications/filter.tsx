// use client: TabsList + TabsTrigger require browser event context
'use client'

import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { copy } from '@/lib/copy'

interface TabsNotificationFilterProps {
  value: string
  onValueChange: (value: string) => void
  unreadCount?: number
  children?: React.ReactNode
}

export function TabsNotificationFilter({
  value,
  onValueChange,
  unreadCount: _unreadCount,
  children,
}: TabsNotificationFilterProps) {
  return (
    <Tabs value={value} onValueChange={onValueChange}>
      <TabsList>
        <TabsTrigger value="all">{copy.notifications.allTab}</TabsTrigger>
        <TabsTrigger value="builds">{copy.notifications.buildsTab}</TabsTrigger>
        <TabsTrigger value="remixes">{copy.notifications.remixesTab}</TabsTrigger>
        <TabsTrigger value="comments">{copy.notifications.commentsTab}</TabsTrigger>
        <TabsTrigger value="follows">{copy.notifications.followsTab}</TabsTrigger>
      </TabsList>
      {children}
    </Tabs>
  )
}
