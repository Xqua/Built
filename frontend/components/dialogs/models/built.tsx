// "I built this" composer dialog — full redesign
"use client"

import { useState, useRef, useCallback } from 'react'
import Image from 'next/image'
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { X, Box, Cpu, Zap, Wrench, HelpCircle, Plus, ChevronDown, ChevronUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Eyebrow } from '@/components/ui/eyebrow'
import { useBuiltModel } from '@/lib/queries/models'
import { uploadToIpfs } from '@/lib/sdk'
import { copy } from '@/lib/copy'
import { cn } from '@/lib/utils'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
type MachineType = '3dprinter' | 'cnc' | 'laser' | 'handtools' | 'other' | null
type Outcome = 'great' | 'ok' | 'meh' | null

interface PhotoSlot {
  file: File
  preview: string
  caption: string
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const MACHINE_TYPES: { key: NonNullable<MachineType>; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { key: '3dprinter', label: '3D printer', Icon: Box },
  { key: 'cnc',       label: 'CNC',        Icon: Cpu },
  { key: 'laser',     label: 'Laser',      Icon: Zap },
  { key: 'handtools', label: 'Hand tools', Icon: Wrench },
  { key: 'other',     label: 'Other',      Icon: HelpCircle },
]

const OUTCOMES: { key: NonNullable<Outcome>; label: string }[] = [
  { key: 'great', label: copy.models.builtOutcomeGreat },
  { key: 'ok',    label: copy.models.builtOutcomeOk },
  { key: 'meh',   label: copy.models.builtOutcomeMeh },
]

const MAX_PHOTOS = 4

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------
interface Props {
  modelSlug: string
  modelTitle?: string
  modelVersion?: string
  authorUsername: string
  token: string
  builderUsername: string
  open: boolean
  onOpenChange: (open: boolean) => void
  peerCount?: number
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export function DialogModelBuilt({
  modelSlug,
  modelTitle,
  modelVersion,
  authorUsername,
  token,
  open,
  onOpenChange,
  peerCount = 0,
}: Props) {
  const photoInputRef = useRef<HTMLInputElement>(null)

  const [machineType, setMachineType] = useState<MachineType>(null)
  const [machineModel, setMachineModel] = useState('')
  const [material, setMaterial] = useState('')
  const [notes, setNotes] = useState('')
  const [outcome, setOutcome] = useState<Outcome>(null)
  const [thankYou, setThankYou] = useState('')
  const [showPrintSettings, setShowPrintSettings] = useState(false)
  const [printSettings, setPrintSettings] = useState('')
  const [photos, setPhotos] = useState<PhotoSlot[]>([])

  const { mutateAsync: recordBuild, isPending, isSuccess } = useBuiltModel()

  const machineValue = [
    machineType === '3dprinter' ? '3D printer'
    : machineType === 'cnc' ? 'CNC'
    : machineType === 'laser' ? 'Laser'
    : machineType === 'handtools' ? 'Hand tools'
    : machineType === 'other' ? 'Other'
    : null,
    machineModel.trim() || null,
  ].filter(Boolean).join(' · ') || undefined

  async function handlePublish() {
    // Upload all photos to IPFS in parallel (non-fatal if any fail)
    const photoCids: string[] = []
    if (photos.length > 0 && token) {
      const results = await Promise.allSettled(
        photos.map((slot) => uploadToIpfs(slot.file, token))
      )
      for (const r of results) {
        if (r.status === 'fulfilled') photoCids.push(r.value.cid)
      }
    }
    await recordBuild({
      authorUsername,
      modelSlug,
      material: material.trim() || undefined,
      machine: machineValue,
      notes: [notes.trim(), printSettings.trim()].filter(Boolean).join('\n\n') || undefined,
      photoCids: photoCids.length > 0 ? photoCids : undefined,
      token,
    })
  }

  const handleOpenChange = useCallback((nextOpen: boolean) => {
    if (!nextOpen) {
      setMachineType(null)
      setMachineModel('')
      setMaterial('')
      setNotes('')
      setOutcome(null)
      setThankYou('')
      setShowPrintSettings(false)
      setPrintSettings('')
      setPhotos([])
    }
    onOpenChange(nextOpen)
  }, [onOpenChange])

  function handlePhotoFiles(files: FileList | null) {
    if (!files) return
    const slots = Array.from(files).slice(0, MAX_PHOTOS - photos.length)
    const newSlots: PhotoSlot[] = slots.map(file => ({
      file,
      preview: URL.createObjectURL(file),
      caption: '',
    }))
    setPhotos(prev => [...prev, ...newSlots])
  }

  function removePhoto(idx: number) {
    setPhotos(prev => {
      URL.revokeObjectURL(prev[idx].preview)
      return prev.filter((_, i) => i !== idx)
    })
  }

  function updateCaption(idx: number, caption: string) {
    setPhotos(prev => prev.map((p, i) => i === idx ? { ...p, caption } : p))
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={handleOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/30 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-sm" />

        <DialogPrimitive.Popup
          className={cn(
            'fixed left-1/2 top-1/2 z-50 w-full max-w-2xl -translate-x-1/2 -translate-y-1/2',
            'flex flex-col max-h-[90vh] rounded border border-rule bg-paper shadow-xl',
            'data-ending-style:opacity-0 data-ending-style:scale-95 data-starting-style:opacity-0 data-starting-style:scale-95 transition-all duration-150',
          )}
        >
          {/* ── Header ────────────────────────────────────────────────── */}
          <div className="flex items-start justify-between px-7 pt-6 pb-5 border-b border-rule shrink-0">
            <div>
              <DialogPrimitive.Title className="font-serif text-[28px] leading-none font-normal m-0">
                {copy.models.builtDialogTitle}
              </DialogPrimitive.Title>
              <Eyebrow className="block mt-1.5">{copy.models.builtDialogSubtitle}</Eyebrow>
            </div>
            <DialogPrimitive.Close
              className="rounded p-1.5 text-ink-3 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-steel transition-colors"
              aria-label="Close"
            >
              <X className="size-4" />
            </DialogPrimitive.Close>
          </div>

          {/* ── Scrollable body ───────────────────────────────────────── */}
          <div className="flex-1 overflow-y-auto px-7 py-5 space-y-6">

            {isSuccess ? (
              <div className="py-10 text-center space-y-2">
                <p className="font-serif text-[22px] text-ink">{copy.models.builtSuccess}</p>
                <p className="font-mono text-[12px] text-ink-3">It will appear on your profile and the model page.</p>
              </div>
            ) : (
              <>
                {/* ── Model context banner ────────────────────────────── */}
                {modelTitle && (
                  <div className="flex items-center gap-3 px-4 py-2.5 rounded border border-rule bg-paper-2">
                    <Eyebrow as="span">{copy.models.builtBuilding}</Eyebrow>
                    <span className="font-serif text-[15px] text-ink flex-1 truncate">
                      {modelTitle}
                      {modelVersion && (
                        <span className="font-mono text-[12px] text-ink-3 ml-1.5">{modelVersion}</span>
                      )}
                    </span>
                    <span className="font-mono text-[11px] text-ink-3 shrink-0">by @{authorUsername}</span>
                  </div>
                )}

                {/* ── Build photos ────────────────────────────────────── */}
                <div>
                  <Eyebrow className="block mb-3">{copy.models.builtPhotosLabel}</Eyebrow>
                  <div className="grid grid-cols-4 gap-2.5">
                    {photos.map((slot, idx) => (
                      <div key={idx} className="flex flex-col gap-1">
                        <div className="relative aspect-square rounded border border-rule overflow-hidden group">
                          <Image
                            src={slot.preview}
                            alt=""
                            fill
                            unoptimized
                            className="object-cover"
                            sizes="150px"
                          />
                          <button
                            type="button"
                            onClick={() => removePhoto(idx)}
                            className="absolute top-1 right-1 size-5 flex items-center justify-center rounded bg-ink/60 text-paper opacity-0 group-hover:opacity-100 transition-opacity hover:bg-ink"
                            aria-label="Remove photo"
                          >
                            <X className="size-3" />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={slot.caption}
                          onChange={e => updateCaption(idx, e.target.value)}
                          placeholder="caption"
                          className="w-full font-mono text-[10.5px] text-ink-3 bg-transparent border-0 border-b border-rule-soft focus-visible:outline-none focus-visible:border-steel py-0.5 placeholder:text-ink-4"
                        />
                      </div>
                    ))}

                    {photos.length < MAX_PHOTOS && (
                      <button
                        type="button"
                        onClick={() => photoInputRef.current?.click()}
                        className="aspect-square rounded border border-dashed border-rule flex flex-col items-center justify-center gap-1.5 text-ink-3 hover:border-steel hover:text-ink transition-colors"
                      >
                        <Plus className="size-4" />
                        <span className="font-mono text-[10px] uppercase tracking-widest">{copy.models.builtAddPhoto}</span>
                      </button>
                    )}

                    {Array.from({ length: Math.max(0, MAX_PHOTOS - photos.length - 1) }).map((_, i) => (
                      <div key={`empty-${i}`} className="aspect-square rounded border border-dashed border-rule/50" />
                    ))}
                  </div>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="sr-only"
                    onChange={e => handlePhotoFiles(e.target.files)}
                  />
                </div>

                {/* ── Machine type toggles ─────────────────────────────── */}
                <div>
                  <Eyebrow className="block mb-3">{copy.models.builtMachineLabel}</Eyebrow>
                  <div className="grid grid-cols-5 gap-2">
                    {MACHINE_TYPES.map(({ key, label, Icon }) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setMachineType(machineType === key ? null : key)}
                        className={cn(
                          'flex flex-col items-center gap-2 py-3 px-2 rounded border text-sm transition-colors',
                          machineType === key
                            ? 'bg-ink text-paper border-ink'
                            : 'bg-paper text-ink-2 border-rule hover:border-ink hover:text-ink',
                        )}
                      >
                        <Icon className="size-4.5" />
                        <span className="font-mono text-[11px] leading-none">{label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* ── Machine model + Material ─────────────────────────── */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Eyebrow className="block mb-2">{copy.models.builtMachineModelLabel}</Eyebrow>
                    <input
                      type="text"
                      value={machineModel}
                      onChange={e => setMachineModel(e.target.value)}
                      placeholder={copy.models.builtMachineModelPlaceholder}
                      className="w-full h-10 px-3 border border-rule rounded bg-paper text-[14px] text-ink placeholder:text-ink-4 focus-visible:outline-none focus-visible:border-steel focus-visible:ring-1 focus-visible:ring-steel"
                    />
                  </div>
                  <div>
                    <Eyebrow className="block mb-2">{copy.models.materialLabel}</Eyebrow>
                    <input
                      type="text"
                      value={material}
                      onChange={e => setMaterial(e.target.value)}
                      placeholder={copy.models.materialPlaceholder}
                      className="w-full h-10 px-3 border border-rule rounded bg-paper text-[14px] text-ink placeholder:text-ink-4 focus-visible:outline-none focus-visible:border-steel focus-visible:ring-1 focus-visible:ring-steel"
                    />
                  </div>
                </div>

                {/* ── Print settings expandable ────────────────────────── */}
                <div>
                  <button
                    type="button"
                    onClick={() => setShowPrintSettings(v => !v)}
                    className="w-full flex items-center justify-between px-4 py-3 rounded border border-dashed border-rule hover:border-steel transition-colors text-left"
                  >
                    <div className="flex items-baseline gap-2">
                      <span className="font-mono text-[11px] text-ink-2 uppercase tracking-widest">{copy.models.builtPrintSettings}</span>
                      <span className="font-mono text-[11px] text-ink-3">{copy.models.builtPrintSettingsHint}</span>
                    </div>
                    <div className="flex items-center gap-2 text-ink-3">
                      {!showPrintSettings && (
                        <span className="font-mono text-[11px] text-steel">{copy.models.builtAddDetail}</span>
                      )}
                      {showPrintSettings ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                    </div>
                  </button>
                  {showPrintSettings && (
                    <Textarea
                      value={printSettings}
                      onChange={e => setPrintSettings(e.target.value)}
                      rows={3}
                      placeholder="Slicer: Bambu Studio 1.9 · Layer: 0.2 mm · Time: 4 h 12 min · Cost: ~€0.80"
                      className="mt-2 font-mono text-[13px]"
                    />
                  )}
                </div>

                {/* ── Notes ───────────────────────────────────────────── */}
                <div>
                  <Eyebrow className="block mb-2">{copy.models.notesLabel}</Eyebrow>
                  <Textarea
                    value={notes}
                    onChange={e => setNotes(e.target.value)}
                    rows={4}
                    placeholder={copy.models.notesPlaceholder}
                    className="font-serif text-[15px]"
                  />
                </div>

                {/* ── How did it go? ───────────────────────────────────── */}
                <div>
                  <Eyebrow className="block mb-3">{copy.models.builtHowDidItGo}</Eyebrow>
                  <div className="flex gap-2">
                    {OUTCOMES.map(({ key, label }) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setOutcome(outcome === key ? null : key)}
                        className={cn(
                          'flex-1 py-2 px-3 rounded border font-mono text-[12px] transition-colors',
                          outcome === key
                            ? 'bg-ink text-paper border-ink'
                            : 'text-ink-2 border-rule hover:border-ink hover:text-ink',
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* ── Thank the maker ──────────────────────────────────── */}
                <div>
                  <Eyebrow className="block mb-2">{copy.models.builtThankLabel}</Eyebrow>
                  <Textarea
                    value={thankYou}
                    onChange={e => setThankYou(e.target.value)}
                    rows={2}
                    placeholder={copy.models.builtThankPlaceholder}
                    className="font-serif text-[15px]"
                  />
                </div>
              </>
            )}
          </div>

          {/* ── Footer ────────────────────────────────────────────────── */}
          {!isSuccess && (
            <div className="shrink-0 border-t border-rule px-7 py-4 flex items-center gap-4 bg-paper">
              <p className="font-mono text-[11px] text-ink-3 flex-1 leading-relaxed">
                {copy.models.builtFedNotice(authorUsername, peerCount)}
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled
                  className="font-mono text-[12px]"
                >
                  {copy.models.builtSaveDraft}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={isPending}
                  onClick={handlePublish}
                  className="font-mono text-[12px] gap-1.5"
                >
                  {isPending ? copy.models.builtSubmitting : copy.models.builtPublishButton}
                  {!isPending && <span className="opacity-50 text-[10px]">↵</span>}
                </Button>
              </div>
            </div>
          )}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
