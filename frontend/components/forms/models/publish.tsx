// use client: react-hook-form state, event handlers, controlled inputs
"use client"

import { useCallback, useRef, useState } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { UploadIcon, XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { copy } from '@/lib/copy'
import { SPDX_COMMON } from '@/lib/constants'

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------
const schema = z.object({
  name: z.string().min(1, 'Name is required').max(200),
  description: z.string().max(5000).optional(),
  license: z.string().min(1, 'License is required'),
  tags: z.string().optional(), // comma-separated
})

type FormData = z.infer<typeof schema>

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------
interface Props {
  file: File
  onSubmit: (data: FormData & { file: File }) => Promise<void>
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function parseTags(raw: string): string[] {
  return raw
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 5)
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export function FormModelPublish({ file, onSubmit }: Props) {
  const [tagInput, setTagInput] = useState('')

  const defaultName = file.name.replace(/\.[^.]+$/, '')

  const {
    register,
    handleSubmit,
    control,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: defaultName,
      description: '',
      license: '',
      tags: '',
    },
  })

  const rawTags = watch('tags') ?? ''
  const tags = parseTags(rawTags)

  function addTag(value: string) {
    const next = parseTags(rawTags)
    if (next.length >= 5) return
    const trimmed = value.trim().replace(/,/g, '')
    if (!trimmed || next.includes(trimmed)) return
    setValue('tags', [...next, trimmed].join(','))
    setTagInput('')
  }

  function removeTag(tag: string) {
    setValue(
      'tags',
      parseTags(rawTags)
        .filter((t) => t !== tag)
        .join(','),
    )
  }

  function handleTagKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === ',' || e.key === 'Enter') {
      e.preventDefault()
      addTag(tagInput)
    } else if (e.key === 'Backspace' && tagInput === '' && tags.length > 0) {
      removeTag(tags[tags.length - 1])
    }
  }

  async function handleFormSubmit(data: FormData) {
    await onSubmit({ ...data, file })
  }

  // Format derived from file extension
  const format = file.name.split('.').pop()?.toUpperCase() ?? 'FCSTD'

  return (
    <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-5">
      {/* File info banner */}
      <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
        <UploadIcon className="size-4 shrink-0 text-muted-foreground" />
        <span className="flex-1 truncate text-foreground">{file.name}</span>
        <Badge variant="secondary">{format}</Badge>
      </div>

      {/* Name */}
      <div className="space-y-1.5">
        <Label htmlFor="publish-name">Model name</Label>
        <Input
          id="publish-name"
          placeholder={copy.models.namePlaceholder}
          aria-invalid={!!errors.name}
          {...register('name')}
        />
        {errors.name && (
          <p className="text-sm text-destructive">{errors.name.message}</p>
        )}
      </div>

      {/* Description */}
      <div className="space-y-1.5">
        <Label htmlFor="publish-description">Description</Label>
        <Textarea
          id="publish-description"
          rows={3}
          placeholder={copy.models.descriptionPlaceholder}
          aria-invalid={!!errors.description}
          {...register('description')}
        />
        {errors.description && (
          <p className="text-sm text-destructive">{errors.description.message}</p>
        )}
      </div>

      {/* License */}
      <div className="space-y-1.5">
        <Label htmlFor="publish-license">{copy.models.licenseLabel}</Label>
        <Controller
          name="license"
          control={control}
          render={({ field }) => (
            <Select
              value={field.value}
              onValueChange={(val) => field.onChange(val)}
            >
              <SelectTrigger
                id="publish-license"
                className="w-full"
                aria-invalid={!!errors.license}
              >
                <SelectValue placeholder={copy.models.licensePlaceholder} />
              </SelectTrigger>
              <SelectContent>
                {SPDX_COMMON.map((spdx) => (
                  <SelectItem key={spdx} value={spdx}>
                    {spdx}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
        {errors.license && (
          <p className="text-sm text-destructive">{errors.license.message}</p>
        )}
      </div>

      {/* Tags */}
      <div className="space-y-1.5">
        <Label htmlFor="publish-tags">{copy.models.tagsLabel}</Label>
        {/* Hidden field keeps the comma-separated value */}
        <input type="hidden" {...register('tags')} />
        <div
          className={cn(
            'flex min-h-8 w-full flex-wrap gap-1.5 rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50',
          )}
        >
          {tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground"
            >
              {tag}
              <button
                type="button"
                onClick={() => removeTag(tag)}
                className="ml-0.5 rounded-sm opacity-60 hover:opacity-100 focus:outline-none"
                aria-label={`Remove tag ${tag}`}
              >
                <XIcon className="size-3" />
              </button>
            </span>
          ))}
          {tags.length < 5 && (
            <input
              id="publish-tags"
              type="text"
              value={tagInput}
              placeholder={tags.length === 0 ? copy.models.tagsPlaceholder : ''}
              className="min-w-24 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={handleTagKeyDown}
              onBlur={() => {
                if (tagInput.trim()) addTag(tagInput)
              }}
            />
          )}
        </div>
        {errors.tags && (
          <p className="text-sm text-destructive">{errors.tags.message}</p>
        )}
      </div>

      {/* Submit */}
      <Button
        type="submit"
        className="w-full"
        size="lg"
        disabled={isSubmitting}
      >
        {isSubmitting ? copy.models.publishing : copy.models.publishButton}
      </Button>
    </form>
  )
}
