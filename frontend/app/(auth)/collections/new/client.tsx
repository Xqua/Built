// uses useState/useEffect for form state, autosave, live preview, model search
"use client"

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import Link from 'next/link'
import { XIcon, ChevronUpIcon, ChevronDownIcon } from 'lucide-react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/ui/field'
import { CheckRow } from '@/components/ui/check-row'
import { Eyebrow } from '@/components/ui/eyebrow'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { useCreateCollection, useAddModelToCollection } from '@/lib/queries/collections'
import { CoverMosaic } from '@/components/cards/collections/cover'
import { searchModels } from '@/lib/sdk'
import { copy } from '@/lib/copy'
import { ROUTES, INSTANCE } from '@/lib/constants'
import { cn } from '@/lib/utils'

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------
const schema = z.object({
  name: z.string().min(1, 'Title is required').max(200),
  slug: z
    .string()
    .min(2, 'Slug must be at least 2 characters')
    .max(80)
    .regex(/^[a-z0-9][a-z0-9-]*[a-z0-9]$/, 'Lowercase letters, numbers, and hyphens only'),
  description: z.string().max(5000).optional(),
})

type FormData = z.infer<typeof schema>

function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface ModelEntry {
  slug: string
  actorUsername: string
  name: string
  format: string | null
  thumbnailUrl: string | null
  curatorNote: string
  position: number
}

interface ModelResult {
  slug: string
  author: string
  name: string
  format: string | null
  thumbnail_url?: string | null
}

interface Props {
  token: string
  username: string
}

// ---------------------------------------------------------------------------
// Autosave indicator
// ---------------------------------------------------------------------------
function AutosaveStatus({ status }: { status: 'idle' | 'saving' | 'saved' }) {
  if (status === 'idle') return null
  return (
    <span className={cn('font-mono text-[11px]', status === 'saved' ? 'text-steel' : 'text-ink-3')}>
      {status === 'saving' ? copy.collections.autosaving : copy.collections.autosaved}
    </span>
  )
}

// ---------------------------------------------------------------------------
// Live preview card
// ---------------------------------------------------------------------------
function PreviewCard({
  name,
  description,
  username,
  modelCount,
  thumbnails,
}: {
  name: string
  description: string
  username: string
  modelCount: number
  thumbnails: (string | null)[]
}) {
  return (
    <div className="border border-rule rounded bg-paper overflow-hidden">
      <CoverMosaic thumbnails={thumbnails} className="border-b border-rule" />
      <div className="p-4 space-y-1.5">
        <Eyebrow>Collection</Eyebrow>
        <h3 className="font-serif text-[18px] font-medium text-ink leading-tight mt-1.5">
          {name || 'Untitled collection'}
        </h3>
        <p className="font-mono text-[11px] text-ink-3">by @{username}</p>
        {description && (
          <p className="font-sans text-[13px] text-ink-2 italic line-clamp-2 leading-snug mt-1">
            &ldquo;{description}&rdquo;
          </p>
        )}
        <p className="font-mono text-[11px] text-ink-3 mt-1">
          {copy.collections.models(modelCount)}
        </p>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Model search
// ---------------------------------------------------------------------------
function ModelSearch({ onAdd }: { onAdd: (m: ModelResult) => void }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<ModelResult[]>([])
  const [searching, setSearching] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!query.trim()) {
      setResults([])
      return
    }
    if (timerRef.current) clearTimeout(timerRef.current)
    let cancelled = false
    timerRef.current = setTimeout(async () => {
      setSearching(true)
      try {
        const res = await searchModels(query, { page_size: 8 })
        if (cancelled) return
        const items = (() => {
          const d = res as { data?: unknown } | unknown
          const payload =
            d && typeof d === 'object' && 'data' in (d as object)
              ? (d as { data: unknown }).data
              : d
          if (!payload || typeof payload !== 'object') return []
          const p = payload as Record<string, unknown>
          // backend may use items, results, or models
          const arr = p.items ?? p.results ?? p.models
          if (!Array.isArray(arr)) return []
          return arr.map((r) => {
            const item = r as Record<string, unknown>
            // Slug may be direct or must be extracted from url/id (same logic as CardModelSummary)
            const extractTail = (s: unknown) =>
              typeof s === 'string' ? s.replace(/\/$/, '').split('/').at(-1) ?? '' : ''
            const slug =
              typeof item.slug === 'string' && item.slug
                ? item.slug
                : extractTail(item.url) || extractTail(item.id)
            return {
              slug,
              author: String(item.author ?? item.actor_username ?? ''),
              name: String(item.name ?? item.title ?? ''),
              format: typeof item.format === 'string' ? item.format : null,
              thumbnail_url: typeof item.thumbnail_url === 'string' && item.thumbnail_url ? item.thumbnail_url : null,
            } satisfies ModelResult
          })
        })()
        setResults(items)
      } catch {
        if (!cancelled) setResults([])
      } finally {
        if (!cancelled) setSearching(false)
      }
    }, 300)
    return () => {
      cancelled = true
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [query])

  return (
    <div className="space-y-2">
      <Input
        placeholder={copy.collections.addModelPlaceholder}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="w-full"
      />
      {searching && (
        <p className="font-mono text-[11px] text-ink-3">{copy.common.loading}</p>
      )}
      {results.length > 0 && (
        <div className="border border-rule rounded bg-paper divide-y divide-rule-soft">
          {results.map((r, i) => (
            <button
              key={i}
              type="button"
              className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-paper-2 transition-colors"
              onClick={() => { onAdd(r); setQuery(''); setResults([]) }}
            >
              <div className="relative size-8 rounded border border-rule bg-paper-2 overflow-hidden shrink-0">
                {r.thumbnail_url && (
                  <Image src={r.thumbnail_url} alt={r.name} fill unoptimized className="object-cover" sizes="32px" />
                )}
              </div>
              <div className="min-w-0">
                <p className="font-sans text-sm text-ink truncate">{r.name}</p>
                <p className="font-mono text-[11px] text-ink-3">@{r.author}</p>
              </div>
              {r.format && <Badge size="sm" variant="secondary">{r.format}</Badge>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Model row (editable)
// ---------------------------------------------------------------------------
function EditableModelRow({
  entry,
  onRemove,
  onMoveUp,
  onMoveDown,
  onNoteChange,
  isFirst,
  isLast,
}: {
  entry: ModelEntry
  onRemove: () => void
  onMoveUp: () => void
  onMoveDown: () => void
  onNoteChange: (note: string) => void
  isFirst: boolean
  isLast: boolean
}) {
  return (
    <div className="flex gap-3 py-3 border-b border-rule last:border-b-0">
      {/* Position controls */}
      <div className="flex flex-col items-center gap-0.5 shrink-0 mt-1">
        <span className="font-mono text-[10px] text-ink-4 tabular-nums w-4 text-center">
          {String(entry.position + 1).padStart(2, '0')}
        </span>
        <button
          type="button"
          disabled={isFirst}
          onClick={onMoveUp}
          aria-label="Move up"
          className="p-0.5 text-ink-3 hover:text-ink disabled:opacity-30 transition-colors"
        >
          <ChevronUpIcon className="size-3.5" />
        </button>
        <button
          type="button"
          disabled={isLast}
          onClick={onMoveDown}
          aria-label="Move down"
          className="p-0.5 text-ink-3 hover:text-ink disabled:opacity-30 transition-colors"
        >
          <ChevronDownIcon className="size-3.5" />
        </button>
      </div>

      {/* Thumbnail */}
      <div className="relative size-14 rounded border border-rule bg-paper-2 overflow-hidden shrink-0">
        {entry.thumbnailUrl && (
          <Image
            src={entry.thumbnailUrl}
            alt={entry.name}
            fill
            unoptimized
            className="object-cover"
            sizes="56px"
          />
        )}
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0 space-y-1.5">
        <div className="flex items-center gap-2">
          <p className="font-serif text-[15px] font-medium text-ink truncate">{entry.name}</p>
          {entry.format && <Badge size="sm" variant="secondary">{entry.format}</Badge>}
        </div>
        <p className="font-mono text-[11px] text-ink-3">@{entry.actorUsername}</p>
        <Input
          placeholder={copy.collections.curatorNotePlaceholder}
          value={entry.curatorNote}
          onChange={(e) => onNoteChange(e.target.value)}
          className="text-[13px] h-7"
        />
      </div>

      {/* Remove */}
      <button
        type="button"
        onClick={onRemove}
        aria-label="Remove model"
        className="shrink-0 mt-1 text-ink-3 hover:text-oxide transition-colors"
      >
        <XIcon className="size-4" />
      </button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main composer client
// ---------------------------------------------------------------------------
export function CreateCollectionClient({ token, username }: Props) {
  const router = useRouter()
  const [models, setModels] = useState<ModelEntry[]>([])
  const [tags, setTags] = useState<string[]>([])
  const [tagInput, setTagInput] = useState('')
  const [autosave, setAutosave] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [serverError, setServerError] = useState<string | null>(null)

  const { mutateAsync: createCollection, isPending: isCreating } = useCreateCollection()
  const { mutateAsync: addModel } = useAddModelToCollection()

  const {
    register,
    handleSubmit,
    control,
    setValue,
    watch,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', slug: '', description: '' },
  })

  // useWatch subscribes per-field and guarantees re-renders on every keystroke
  const watchedName = useWatch({ control, name: 'name', defaultValue: '' })
  const watchedSlug = useWatch({ control, name: 'slug', defaultValue: '' })
  const watchedDescription = useWatch({ control, name: 'description', defaultValue: '' })

  // Auto-derive slug from name (only if user hasn't manually edited slug yet)
  const slugTouched = useRef(false)
  useEffect(() => {
    if (!slugTouched.current && watchedName) {
      setValue('slug', slugify(watchedName), { shouldValidate: true })
    }
  }, [watchedName, setValue])

  // Tag helpers
  function addTag(val: string) {
    const t = val.trim().replace(/,/g, '')
    if (!t || tags.includes(t) || tags.length >= 5) return
    setTags((prev) => [...prev, t])
    setTagInput('')
  }
  function removeTag(tag: string) {
    setTags((prev) => prev.filter((t) => t !== tag))
  }

  // Model helpers
  function addModelEntry(m: ModelResult) {
    setModels((prev) => {
      if (prev.some((e) => e.slug === m.slug && e.actorUsername === m.author && m.slug !== '')) return prev
      return [...prev, {
        slug: m.slug,
        actorUsername: m.author,
        name: m.name,
        format: m.format,
        thumbnailUrl: m.thumbnail_url ?? null,
        curatorNote: '',
        position: prev.length,
      }]
    })
  }

  function removeModelEntry(idx: number) {
    setModels((prev) => prev.filter((_, i) => i !== idx).map((e, i) => ({ ...e, position: i })))
  }

  function moveModel(idx: number, dir: 'up' | 'down') {
    setModels((prev) => {
      const next = [...prev]
      const swap = dir === 'up' ? idx - 1 : idx + 1
      if (swap < 0 || swap >= next.length) return prev
      ;[next[idx], next[swap]] = [next[swap], next[idx]]
      return next.map((e, i) => ({ ...e, position: i }))
    })
  }

  function updateNote(idx: number, note: string) {
    setModels((prev) => prev.map((e, i) => i === idx ? { ...e, curatorNote: note } : e))
  }

  // Pre-flight
  const titleOk = !!watchedName?.trim()
  const slugOk = !!watchedSlug?.trim() && !errors.slug
  const hasModels = models.length > 0
  const canPublish = titleOk && slugOk && hasModels

  // Submit
  async function onSubmit(data: FormData) {
    setServerError(null)
    setAutosave('saving')
    try {
      const col = await createCollection({
        username,
        body: { name: data.name, slug: data.slug, description: data.description ?? '' },
        token,
      })
      const slug = (col as { data?: { slug?: string } }).data?.slug ?? data.slug
      // Add models sequentially
      for (const m of models) {
        await addModel({
          username,
          collectionSlug: slug,
          body: {
            model_slug: m.slug,
            model_author_username: m.actorUsername,
            position: m.position,
            curator_note: m.curatorNote || null,
          },
          token,
        })
      }
      setAutosave('saved')
      router.push(ROUTES.collectionDetail(username, slug))
    } catch (err) {
      setAutosave('idle')
      setServerError(err instanceof Error ? err.message : copy.collections.errorCreate)
    }
  }

  return (
    <div>
      {/* Header breadcrumb bar */}
      <div className="bg-paper-2 border-b border-rule">
        <div className="container-page flex items-center justify-between h-8">
          <div className="flex items-center gap-1.5 font-mono text-[12px] text-ink-3">
            <Link href="/" className="hover:text-ink transition-colors">{INSTANCE.domain}</Link>
            <span className="text-ink-4">·</span>
            <Link href={ROUTES.actorProfile(username)} className="hover:text-ink transition-colors">
              @{username}
            </Link>
            <span className="text-ink-4">·</span>
            <span className="text-ink">{copy.collections.newCollection}</span>
          </div>
          <div className="flex items-center gap-2">
            <AutosaveStatus status={autosave} />
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-3 border border-rule rounded-sm px-2 py-0.5">
              {copy.collections.draftBadge}
            </span>
          </div>
        </div>
      </div>

      {/* Main content */}
      <div className="container-page py-10">
        {/* Page title */}
        <div className="mb-8">
          <Eyebrow className="block mb-2">{copy.collections.newCollection}</Eyebrow>
          <h1 className="text-hero">{copy.collections.createTitle}</h1>
          <p className="font-sans text-[17px] text-ink-2 max-w-lg mt-2">
            {copy.collections.createSubtitle}
          </p>
        </div>

        {/* Two-column layout */}
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_400px] gap-8 items-start">

          {/* LEFT: Form */}
          <form id="collection-form" onSubmit={handleSubmit(onSubmit)} className="space-y-0">

            <Field label={copy.collections.titleLabel} id="col-name" required>
              <Input
                id="col-name"
                placeholder={copy.collections.titlePlaceholder}
                aria-invalid={!!errors.name}
                {...register('name')}
              />
              {errors.name && (
                <p className="text-xs text-oxide mt-1">{errors.name.message}</p>
              )}
            </Field>

            <Field label={copy.collections.slugLabel} id="col-slug" required hint={copy.collections.slugHint}>
              <Input
                id="col-slug"
                placeholder={copy.collections.slugPlaceholder}
                aria-invalid={!!errors.slug}
                {...register('slug', {
                  onChange: () => { slugTouched.current = true },
                })}
              />
              {errors.slug && (
                <p className="text-xs text-oxide mt-1">{errors.slug.message}</p>
              )}
            </Field>

            <Field label={copy.collections.descriptionLabel} id="col-desc" hint={copy.collections.descriptionHint}>
              <Textarea
                id="col-desc"
                placeholder={copy.collections.descriptionPlaceholder}
                rows={4}
                {...register('description')}
              />
            </Field>

            <Field label={copy.collections.tagsLabel} id="col-tags" hint={copy.collections.tagsHint}>
              <div className={cn(
                'flex min-h-9 w-full flex-wrap gap-1.5 rounded border border-rule bg-transparent px-2.5 py-1.5 transition-colors focus-within:border-steel focus-within:ring-2 focus-within:ring-steel/30',
              )}>
                {tags.map((tag) => (
                  <span key={tag} className="inline-flex items-center gap-1 rounded bg-paper-2 px-2 py-0.5 text-xs font-medium text-ink">
                    #{tag}
                    <button
                      type="button"
                      onClick={() => removeTag(tag)}
                      aria-label={`Remove tag ${tag}`}
                      className="ml-0.5 opacity-60 hover:opacity-100"
                    >
                      <XIcon className="size-3" />
                    </button>
                  </span>
                ))}
                {tags.length < 5 && (
                  <input
                    id="col-tags"
                    type="text"
                    value={tagInput}
                    placeholder={tags.length === 0 ? copy.collections.tagsPlaceholder : ''}
                    className="min-w-24 flex-1 bg-transparent text-sm focus-visible:outline-none placeholder:text-ink-3"
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === ',' || e.key === 'Enter') {
                        e.preventDefault()
                        addTag(tagInput)
                      }
                      if (e.key === 'Backspace' && !tagInput && tags.length > 0) {
                        setTags((prev) => prev.slice(0, -1))
                      }
                    }}
                    onBlur={() => { if (tagInput.trim()) addTag(tagInput) }}
                  />
                )}
              </div>
            </Field>

            {/* Models section */}
            <div className="mb-5">
              <div className="flex items-baseline justify-between mb-2">
                <label className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-3">
                  {copy.collections.modelsLabel}
                  {models.length > 0 && <span className="ml-1 text-ink-4">· {models.length}</span>}
                </label>
              </div>

              {models.length > 0 && (
                <div className="border border-rule rounded mb-3">
                  {models.map((entry, i) => (
                    <EditableModelRow
                      key={`${entry.actorUsername}/${entry.slug}/${entry.position}`}
                      entry={entry}
                      isFirst={i === 0}
                      isLast={i === models.length - 1}
                      onRemove={() => removeModelEntry(i)}
                      onMoveUp={() => moveModel(i, 'up')}
                      onMoveDown={() => moveModel(i, 'down')}
                      onNoteChange={(note) => updateNote(i, note)}
                    />
                  ))}
                </div>
              )}

              <ModelSearch onAdd={addModelEntry} />
            </div>

            {/* Visibility (UI only — not yet in backend schema) */}
            <Field label={copy.collections.visibilityLabel} id="col-visibility">
              <div className="space-y-2">
                {([
                  ['public', copy.collections.visibilityPublic, copy.collections.visibilityPublicDesc],
                  ['unlisted', copy.collections.visibilityUnlisted, copy.collections.visibilityUnlistedDesc],
                  ['followers', copy.collections.visibilityFollowers, copy.collections.visibilityFollowersDesc],
                ] as const).map(([val, label, desc]) => (
                  <label key={val} className="flex items-start gap-3 cursor-pointer">
                    <input type="radio" name="visibility" value={val} defaultChecked={val === 'public'} className="mt-0.5 accent-steel" />
                    <div>
                      <p className="font-sans text-[14px] font-medium text-ink">{label}</p>
                      <p className="font-mono text-[12px] text-ink-3">{desc}</p>
                    </div>
                  </label>
                ))}
              </div>
            </Field>

            {serverError && (
              <p className="text-sm text-oxide py-2">{serverError}</p>
            )}
          </form>

          {/* RIGHT: Preview + pre-flight */}
          <div className="sticky top-8 space-y-5">
            <PreviewCard
              name={watchedName}
              description={watchedDescription ?? ''}
              username={username}
              modelCount={models.length}
              thumbnails={models.slice(0, 4).map((m) => m.thumbnailUrl)}
            />

            <Separator variant="soft" />

            <div>
              <Eyebrow className="block mb-3">{copy.collections.preflightTitle}</Eyebrow>
              <div className="border border-rule rounded">
                <CheckRow state={titleOk ? 'ok' : 'warn'} text={copy.collections.checkTitle} />
                <CheckRow state={slugOk ? 'ok' : 'warn'} text={copy.collections.checkSlug} />
                <CheckRow state={hasModels ? 'ok' : 'warn'} text={copy.collections.checkOneModel} />
                <CheckRow state="info" text={copy.collections.checkWillSync} last />
              </div>
            </div>

            <div className="bg-paper-2 border border-rule rounded p-4">
              <Eyebrow className="block mb-3">{copy.collections.curatingWellTitle}</Eyebrow>
              <ul className="space-y-1.5">
                {[
                  copy.collections.tip1,
                  copy.collections.tip2,
                  copy.collections.tip3,
                  copy.collections.tip4,
                ].map((tip) => (
                  <li key={tip} className="font-sans text-[13px] text-ink-2 leading-snug flex gap-2">
                    <span className="text-ink-4 shrink-0">·</span>
                    {tip}
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex gap-2">
              <Button
                type="submit"
                form="collection-form"
                disabled={isCreating || !canPublish}
                className="flex-1"
              >
                {isCreating ? copy.collections.publishing : copy.collections.publishButton}
              </Button>
              <Button
                variant="secondary"
                type="button"
                disabled={!titleOk}
                onClick={handleSubmit(async (data) => {
                  // Save draft = create with current data, no models added yet
                  setServerError(null)
                  setAutosave('saving')
                  try {
                    const col = await createCollection({
                      username,
                      body: { name: data.name, slug: data.slug, description: data.description ?? '' },
                      token,
                    })
                    const slug = (col as { data?: { slug?: string } }).data?.slug ?? data.slug
                    setAutosave('saved')
                    router.push(ROUTES.collectionDetail(username, slug))
                  } catch (err) {
                    setAutosave('idle')
                    setServerError(err instanceof Error ? err.message : copy.collections.errorCreate)
                  }
                })}
              >
                {copy.collections.saveDraft}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
