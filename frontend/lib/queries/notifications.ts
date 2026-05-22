// use client: TanStack Query hooks
"use client"

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { getNotifications, markNotificationsRead } from '@/lib/sdk'
import type { MarkReadRequest } from '@/lib/sdk'

export const notificationKeys = {
  all: ['notifications'] as const,
  list: () => ['notifications', 'list'] as const,
}

export function useNotifications(
  options?: { unreadOnly?: boolean; type?: string; initialData?: unknown },
) {
  return useQuery({
    queryKey: notificationKeys.list(),
    queryFn: () =>
      getNotifications(undefined, {
        unreadOnly: options?.unreadOnly,
        type: options?.type,
      }),
    initialData: options?.initialData as ReturnType<typeof useQuery>['data'],
  })
}

interface MarkReadInput {
  token: string
  body: MarkReadRequest
}

export function useMarkNotificationsRead() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ token, body }: MarkReadInput) => {
      const { data, error } = await markNotificationsRead(token, body)
      if (error) throw new Error(typeof error === 'string' ? error : JSON.stringify(error))
      return data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: notificationKeys.list() })
    },
  })
}
