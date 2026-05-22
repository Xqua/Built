// use client: react-hook-form with zodResolver requires browser context
"use client"

import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'

const schema = z.object({
  content: z.string().min(1, 'Comment cannot be empty').max(2000),
})

type CommentFormValues = z.infer<typeof schema>

interface FormModelCommentProps {
  onSubmit: (data: CommentFormValues) => Promise<void>
  disabled?: boolean
  /** Pre-fill the textarea (e.g. `@username ` for replies). */
  initialValue?: string
}

export function FormModelComment({ onSubmit, disabled, initialValue = '' }: FormModelCommentProps) {
  const form = useForm<CommentFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { content: initialValue },
  })

  const handleSubmit = form.handleSubmit(async (data) => {
    await onSubmit(data)
    form.reset()
  })

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <Textarea
        {...form.register('content')}
        placeholder="Add a comment…"
        rows={3}
        className="resize-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-steel"
        disabled={disabled}
      />
      {form.formState.errors.content && (
        <p className="text-sm text-oxide">{form.formState.errors.content.message}</p>
      )}
      <Button
        type="submit"
        variant="secondary"
        size="sm"
        disabled={form.formState.isSubmitting || disabled}
      >
        {form.formState.isSubmitting ? 'Posting…' : 'Post comment'}
      </Button>
    </form>
  )
}
