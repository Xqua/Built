// use client: TanStack Query hooks
"use client"

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  getModel,
  getModelBuilds,
  createModel,
  submitBuilt,
  pinModel,
  unpinModel,
  createRemix,
  getModelLineage,
  getModelComments,
  postModelComment,
  getModelFiles,
  likeModel,
  unlikeModel,
  boostModel,
  bookmarkModel,
  unbookmarkModel,
} from '@/lib/sdk'
import type { BuiltActivity, CreateCommentRequest } from '@/lib/sdk'

export const modelKeys = {
  all: ['models'] as const,
  detail: (username: string, slug: string) => ['models', username, slug] as const,
  builds: (username: string, slug: string) => ['models', username, slug, 'builds'] as const,
  byActor: (username: string) => ['models', 'actor', username] as const,
  lineage: (username: string, slug: string) => ['models', username, slug, 'lineage'] as const,
  comments: (username: string, slug: string) => ['models', username, slug, 'comments'] as const,
  files: (username: string, slug: string) => ['models', username, slug, 'files'] as const,
}

export function useModel(
  username: string,
  slug: string,
  options?: { initialData?: unknown },
) {
  // When initialData is provided from server-side rendering (authenticated via
  // next/headers cookies), mark it as fresh so we don't immediately refetch
  // on client mount — at that moment <SessionTokenSync>'s useEffect hasn't
  // fired yet, so a refetch would go unauthenticated and clobber the SSR
  // viewer-scoped fields. Invalidations from mutations still refetch normally.
  const hasInitial = options?.initialData !== undefined
  return useQuery({
    queryKey: modelKeys.detail(username, slug),
    queryFn: () => getModel(username, slug),
    initialData: options?.initialData as ReturnType<typeof useQuery>['data'],
    initialDataUpdatedAt: hasInitial ? Date.now() : undefined,
    staleTime: hasInitial ? 30_000 : 0,
  })
}

export function useModelBuilds(
  username: string,
  slug: string,
  options?: { initialData?: unknown },
) {
  return useQuery({
    queryKey: modelKeys.builds(username, slug),
    queryFn: () => getModelBuilds(username, slug),
    initialData: options?.initialData as ReturnType<typeof useQuery>['data'],
  })
}

export interface PublishInput {
  file: File
  name: string
  description?: string
  license: string
  tags?: string
  token: string
  username: string
  thumbnail?: Blob
  status?: 'draft' | 'published'
  specs?: Record<string, unknown>
}

export function usePublishModel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ file, name, description, license, tags, token, username, thumbnail, status, specs }: PublishInput) => {
      const { data, error } = await createModel(
        username,
        {
          // The createModel bodySerializer converts File → Blob in FormData.
          // The schema type for `file` is `string | null` but the actual runtime
          // value passed to the serializer is a File (Blob). Cast via unknown.
          file: file as unknown as string,
          name,
          description: description ?? '',
          license,
          format: 'FCStd',
          tags: tags ?? '',
          thumbnail: thumbnail as unknown as string | undefined,
          status: status ?? 'published',
          specs: specs ? JSON.stringify(specs) : undefined,
        },
        token,
      )
      if (error) throw new Error(typeof error === 'string' ? error : JSON.stringify(error))
      return data
    },
    onSuccess: (_data, { username }) => {
      queryClient.invalidateQueries({ queryKey: modelKeys.byActor(username) })
    },
  })
}

export interface BuiltInput {
  authorUsername: string
  modelSlug: string
  material?: string
  machine?: string
  notes?: string
  photoCids?: string[]
  token: string
}

export function useBuiltModel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ authorUsername, modelSlug, material, machine, notes, photoCids, token }: BuiltInput) => {
      const body = {
        material,
        machine,
        notes,
        photo_cids: photoCids ?? [],
        photo_cid: photoCids?.[0] ?? null,
      } as unknown as BuiltActivity
      const { data, error } = await submitBuilt(authorUsername, modelSlug, body, token)
      if (error) throw new Error(typeof error === 'string' ? error : JSON.stringify(error))
      return data
    },
    onSuccess: (_data, { authorUsername, modelSlug }) => {
      queryClient.invalidateQueries({ queryKey: modelKeys.detail(authorUsername, modelSlug) })
      queryClient.invalidateQueries({ queryKey: modelKeys.byActor(authorUsername) })
    },
  })
}

export interface PinInput {
  authorUsername: string
  modelSlug: string
  token: string
  currentlyPinned: boolean
}

export function usePinModel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ authorUsername, modelSlug, token, currentlyPinned }: PinInput) => {
      const result = currentlyPinned
        ? await unpinModel(authorUsername, modelSlug, token)
        : await pinModel(authorUsername, modelSlug, token)
      if (result.error) throw new Error(typeof result.error === 'string' ? result.error : JSON.stringify(result.error))
      return result.data
    },
    onMutate: async ({ authorUsername, modelSlug, currentlyPinned }) => {
      await queryClient.cancelQueries({ queryKey: modelKeys.detail(authorUsername, modelSlug) })
      const prev = queryClient.getQueryData(modelKeys.detail(authorUsername, modelSlug))
      queryClient.setQueryData(modelKeys.detail(authorUsername, modelSlug), (old: unknown) => {
        if (!old || typeof old !== 'object') {
          return { data: { pinned_by_viewer: !currentlyPinned, pin_count: currentlyPinned ? 0 : 1 } }
        }
        const wrapper = old as { data?: Record<string, unknown> } & Record<string, unknown>
        const isWrapped = !!wrapper.data && typeof wrapper.data === 'object'
        const inner = (isWrapped ? wrapper.data : wrapper) as Record<string, unknown>
        const patched = {
          ...inner,
          pinned_by_viewer: !currentlyPinned,
          pin_count: Math.max(0, (Number(inner.pin_count) || 0) + (currentlyPinned ? -1 : 1)),
        }
        return isWrapped ? { ...wrapper, data: patched } : patched
      })
      return { prev }
    },
    onError: (_err, { authorUsername, modelSlug }, context) => {
      if (context?.prev !== undefined) {
        queryClient.setQueryData(modelKeys.detail(authorUsername, modelSlug), context.prev)
      }
    },
    onSettled: (_data, _err, { authorUsername, modelSlug }) => {
      queryClient.invalidateQueries({ queryKey: modelKeys.detail(authorUsername, modelSlug) })
    },
  })
}

export interface RemixInput {
  parentUsername: string
  parentSlug: string
  file: File
  name: string
  description?: string
  license: string
  tags?: string
  whatChanged?: string
  hardwareParent?: string
  hardwareFork?: string
  attributionThanks?: string
  visibility?: 'public' | 'unlisted' | 'followers'
  builderUsername: string
  token: string
}

export function useRemixModel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      parentUsername,
      parentSlug,
      file,
      name,
      description,
      license,
      tags,
      whatChanged,
      hardwareParent,
      hardwareFork,
      attributionThanks,
      visibility,
      token,
    }: RemixInput) => {
      const { data, error } = await createRemix(
        parentUsername,
        parentSlug,
        ({
          file: file as unknown as string,
          body: {
            name,
            description: description ?? '',
            license,
            format: 'FCStd',
            tags: tags ?? '',
            what_changed: whatChanged ?? '',
            hardware_parent: hardwareParent ?? '',
            hardware_fork: hardwareFork ?? '',
            attribution_thanks: attributionThanks ?? '',
            visibility: visibility ?? 'public',
          },
        } as unknown) as Parameters<typeof createRemix>[2],
        token,
      )
      if (error) throw new Error(typeof error === 'string' ? error : JSON.stringify(error))
      return data
    },
    onSuccess: (_data, { builderUsername }) => {
      queryClient.invalidateQueries({ queryKey: modelKeys.byActor(builderUsername) })
    },
  })
}

export function useModelLineage(username: string, slug: string) {
  return useQuery({
    queryKey: modelKeys.lineage(username, slug),
    queryFn: () => getModelLineage(username, slug),
  })
}

export function useModelComments(
  username: string,
  slug: string,
  options?: { initialData?: unknown },
) {
  return useQuery({
    queryKey: modelKeys.comments(username, slug),
    queryFn: () => getModelComments(username, slug),
    initialData: options?.initialData as ReturnType<typeof useQuery>['data'],
  })
}

interface PostCommentInput {
  username: string
  slug: string
  body: CreateCommentRequest
  token: string
}

export function usePostComment() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ username, slug, body, token }: PostCommentInput) => {
      const { data, error } = await postModelComment(username, slug, body, token)
      if (error) throw new Error(typeof error === 'string' ? error : JSON.stringify(error))
      return data
    },
    onSuccess: (_data, { username, slug }) => {
      queryClient.invalidateQueries({ queryKey: modelKeys.comments(username, slug) })
    },
  })
}

export function useModelFiles(username: string, slug: string) {
  return useQuery({
    queryKey: modelKeys.files(username, slug),
    queryFn: () => getModelFiles(username, slug),
  })
}

export interface BoostInput {
  authorUsername: string
  modelSlug: string
  token: string
}

export function useBoostModel() {
  return useMutation({
    mutationFn: async ({ authorUsername, modelSlug, token }: BoostInput) => {
      const { data, error } = await boostModel(authorUsername, modelSlug, token)
      if (error) throw new Error(typeof error === 'string' ? error : JSON.stringify(error))
      return data
    },
  })
}

export interface LikeInput {
  authorUsername: string
  modelSlug: string
  token: string
  currentlyLiked: boolean
}

export function useLikeModel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ authorUsername, modelSlug, token, currentlyLiked }: LikeInput) => {
      const result = currentlyLiked
        ? await unlikeModel(authorUsername, modelSlug, token)
        : await likeModel(authorUsername, modelSlug, token)
      if (result.error) throw new Error(typeof result.error === 'string' ? result.error : JSON.stringify(result.error))
      return result.data
    },

    onMutate: async ({ authorUsername, modelSlug, currentlyLiked }) => {
      await queryClient.cancelQueries({ queryKey: modelKeys.detail(authorUsername, modelSlug) })
      const prev = queryClient.getQueryData(modelKeys.detail(authorUsername, modelSlug))
      queryClient.setQueryData(modelKeys.detail(authorUsername, modelSlug), (old: unknown) => {
        if (!old || typeof old !== 'object') {
          return { data: { liked_by_viewer: !currentlyLiked, like_count: currentlyLiked ? 0 : 1 } }
        }
        const wrapper = old as { data?: Record<string, unknown> } & Record<string, unknown>
        const isWrapped = !!wrapper.data && typeof wrapper.data === 'object'
        const inner = (isWrapped ? wrapper.data : wrapper) as Record<string, unknown>
        const patched = {
          ...inner,
          liked_by_viewer: !currentlyLiked,
          like_count: Math.max(0, (Number(inner.like_count) || 0) + (currentlyLiked ? -1 : 1)),
        }
        return isWrapped ? { ...wrapper, data: patched } : patched
      })
      return { prev }
    },

    onError: (_err, { authorUsername, modelSlug }, context) => {
      if (context?.prev !== undefined) {
        queryClient.setQueryData(modelKeys.detail(authorUsername, modelSlug), context.prev)
      }
    },

    onSettled: (_data, _err, { authorUsername, modelSlug }) => {
      queryClient.invalidateQueries({ queryKey: modelKeys.detail(authorUsername, modelSlug) })
    },
  })
}

export interface BookmarkInput {
  authorUsername: string
  modelSlug: string
  token: string
  currentlyBookmarked: boolean
}

export function useBookmarkModel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ authorUsername, modelSlug, token, currentlyBookmarked }: BookmarkInput) => {
      const result = currentlyBookmarked
        ? await unbookmarkModel(authorUsername, modelSlug, token)
        : await bookmarkModel(authorUsername, modelSlug, token)
      if (result.error) throw new Error(typeof result.error === 'string' ? result.error : JSON.stringify(result.error))
      return result.data
    },
    onMutate: async ({ authorUsername, modelSlug, currentlyBookmarked }) => {
      await queryClient.cancelQueries({ queryKey: modelKeys.detail(authorUsername, modelSlug) })
      const prev = queryClient.getQueryData(modelKeys.detail(authorUsername, modelSlug))
      queryClient.setQueryData(modelKeys.detail(authorUsername, modelSlug), (old: unknown) => {
        if (!old || typeof old !== 'object') {
          return { data: { bookmarked_by_viewer: !currentlyBookmarked } }
        }
        const wrapper = old as { data?: Record<string, unknown> } & Record<string, unknown>
        const isWrapped = !!wrapper.data && typeof wrapper.data === 'object'
        const inner = (isWrapped ? wrapper.data : wrapper) as Record<string, unknown>
        const patched = {
          ...inner,
          bookmarked_by_viewer: !currentlyBookmarked,
        }
        return isWrapped ? { ...wrapper, data: patched } : patched
      })
      return { prev }
    },
    onError: (_err, { authorUsername, modelSlug }, context) => {
      if (context?.prev !== undefined) {
        queryClient.setQueryData(modelKeys.detail(authorUsername, modelSlug), context.prev)
      }
    },
    onSettled: (_data, _err, { authorUsername, modelSlug }) => {
      queryClient.invalidateQueries({ queryKey: modelKeys.detail(authorUsername, modelSlug) })
    },
  })
}
