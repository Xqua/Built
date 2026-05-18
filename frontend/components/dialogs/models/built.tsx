// use client: needs useForm state and useMutation
"use client"

import { useRef } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useBuiltModel } from '@/lib/queries/models'
import { copy } from '@/lib/copy'
import { cn } from '@/lib/utils'

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------
const schema = z.object({
  material: z.string().max(200).optional(),
  machine: z.string().max(200).optional(),
  notes: z.string().max(2000).optional(),
})

type FormData = z.infer<typeof schema>

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------
interface Props {
  modelSlug: string
  authorUsername: string
  token: string
  builderUsername: string
  open: boolean
  onOpenChange: (open: boolean) => void
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export function DialogModelBuilt({
  modelSlug,
  authorUsername,
  token,
  open,
  onOpenChange,
}: Props) {
  const photoInputRef = useRef<HTMLInputElement>(null)

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { material: '', machine: '', notes: '' },
  })

  const { mutateAsync: recordBuild, isSuccess } = useBuiltModel()

  async function handleFormSubmit(data: FormData) {
    await recordBuild({
      authorUsername,
      modelSlug,
      material: data.material || undefined,
      machine: data.machine || undefined,
      notes: data.notes || undefined,
      token,
    })
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      reset()
    }
    onOpenChange(nextOpen)
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={handleOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop
          className="fixed inset-0 z-50 bg-black/20 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-xs"
        />
        <DialogPrimitive.Popup
          className={cn(
            'fixed left-1/2 top-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-background p-6 shadow-lg',
            'data-ending-style:opacity-0 data-ending-style:scale-95 data-starting-style:opacity-0 data-starting-style:scale-95 transition-all duration-150',
          )}
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <DialogPrimitive.Title className="text-base font-semibold">
                {copy.models.builtDialogTitle}
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="text-sm text-muted-foreground mt-0.5">
                {copy.models.builtDialogSubtitle}
              </DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close
              className="rounded-md p-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Close"
            >
              <XIcon className="size-4" />
            </DialogPrimitive.Close>
          </div>

          {isSuccess ? (
            <div className="rounded-lg border border-green-500/30 bg-green-500/10 px-4 py-3 text-sm text-green-600 dark:text-green-400">
              {copy.models.builtSuccess}
            </div>
          ) : (
            <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4">
              {/* Photo upload (optional) */}
              <div className="space-y-1.5">
                <Label htmlFor="built-photo">{copy.models.photoLabel}</Label>
                <Input
                  id="built-photo"
                  type="file"
                  accept="image/*"
                  ref={photoInputRef}
                  className="cursor-pointer"
                />
              </div>

              {/* Material */}
              <div className="space-y-1.5">
                <Label htmlFor="built-material">{copy.models.materialLabel}</Label>
                <Input
                  id="built-material"
                  placeholder={copy.models.materialPlaceholder}
                  aria-invalid={!!errors.material}
                  {...register('material')}
                />
                {errors.material && (
                  <p className="text-sm text-destructive">{errors.material.message}</p>
                )}
              </div>

              {/* Machine */}
              <div className="space-y-1.5">
                <Label htmlFor="built-machine">{copy.models.machineLabel}</Label>
                <Input
                  id="built-machine"
                  placeholder={copy.models.machinePlaceholder}
                  aria-invalid={!!errors.machine}
                  {...register('machine')}
                />
                {errors.machine && (
                  <p className="text-sm text-destructive">{errors.machine.message}</p>
                )}
              </div>

              {/* Notes */}
              <div className="space-y-1.5">
                <Label htmlFor="built-notes">{copy.models.notesLabel}</Label>
                <Textarea
                  id="built-notes"
                  rows={3}
                  placeholder={copy.models.notesPlaceholder}
                  aria-invalid={!!errors.notes}
                  {...register('notes')}
                />
                {errors.notes && (
                  <p className="text-sm text-destructive">{errors.notes.message}</p>
                )}
              </div>

              <Button type="submit" className="w-full" size="lg" disabled={isSubmitting}>
                {isSubmitting ? copy.models.builtSubmitting : copy.models.builtSubmitButton}
              </Button>
            </form>
          )}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
