// use client: TanStack Query hooks
"use client"

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  getActorSettings,
  updateActorProfile,
  updateActorPrivacy,
  updateActorNotificationPrefs,
  requestExport,
  listExports,
  deleteActor,
} from '@/lib/sdk'
import type {
  UpdateProfileRequest,
  PrivacySettings,
  NotificationPrefs,
  DeleteAccountRequest,
} from '@/lib/sdk'

export const settingsKeys = {
  actor: (username: string) => ['settings', 'actor', username] as const,
  exports: (username: string) => ['settings', 'exports', username] as const,
}

export function useActorSettings(username: string) {
  return useQuery({
    queryKey: settingsKeys.actor(username),
    queryFn: () => getActorSettings(username),
    enabled: !!username,
  })
}

interface UpdateProfileInput {
  username: string
  body: UpdateProfileRequest
  token: string
}

export function useUpdateActorProfile() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ username, body, token }: UpdateProfileInput) => {
      const { data, error } = await updateActorProfile(username, body, token)
      if (error) throw new Error(typeof error === 'string' ? error : JSON.stringify(error))
      return data
    },
    onSuccess: (_data, { username }) => {
      queryClient.invalidateQueries({ queryKey: settingsKeys.actor(username) })
    },
  })
}

interface UpdatePrivacyInput {
  username: string
  body: PrivacySettings
  token: string
}

export function useUpdatePrivacy() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ username, body, token }: UpdatePrivacyInput) => {
      const { data, error } = await updateActorPrivacy(username, body, token)
      if (error) throw new Error(typeof error === 'string' ? error : JSON.stringify(error))
      return data
    },
    onSuccess: (_data, { username }) => {
      queryClient.invalidateQueries({ queryKey: settingsKeys.actor(username) })
    },
  })
}

interface UpdateNotificationPrefsInput {
  username: string
  body: NotificationPrefs
  token: string
}

export function useUpdateNotificationPrefs() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ username, body, token }: UpdateNotificationPrefsInput) => {
      const { data, error } = await updateActorNotificationPrefs(username, body, token)
      if (error) throw new Error(typeof error === 'string' ? error : JSON.stringify(error))
      return data
    },
    onSuccess: (_data, { username }) => {
      queryClient.invalidateQueries({ queryKey: settingsKeys.actor(username) })
    },
  })
}

interface RequestExportInput {
  username: string
  token: string
}

export function useRequestExport() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ username, token }: RequestExportInput) => {
      const { data, error } = await requestExport(username, token)
      if (error) throw new Error(typeof error === 'string' ? error : JSON.stringify(error))
      return data
    },
    onSuccess: (_data, { username }) => {
      queryClient.invalidateQueries({ queryKey: settingsKeys.exports(username) })
    },
  })
}

export function useListExports(username: string) {
  return useQuery({
    queryKey: settingsKeys.exports(username),
    queryFn: () => listExports(username),
    enabled: !!username,
  })
}

interface DeleteActorInput {
  username: string
  body: DeleteAccountRequest
  token: string
}

export function useDeleteActor() {
  return useMutation({
    mutationFn: async ({ username, body, token }: DeleteActorInput) => {
      const { data, error } = await deleteActor(username, body, token)
      if (error) throw new Error(typeof error === 'string' ? error : JSON.stringify(error))
      return data
    },
  })
}
