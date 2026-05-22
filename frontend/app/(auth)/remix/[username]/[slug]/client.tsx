// use client: multi-step wizard state + file upload + useMutation
"use client"

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { FileDropzone } from '@/components/forms/models/file-dropzone'
import { ModelViewerPanel } from '@/components/forms/models/model-viewer-panel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Eyebrow } from '@/components/ui/eyebrow'
import { useRemixModel, useModelLineage } from '@/lib/queries/models'
import { copy } from '@/lib/copy'
import { ROUTES, SPDX_COMMON, INSTANCE } from '@/lib/constants'
import { cn } from '@/lib/utils'

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------
interface Props {
  parentUsername: string
  parentSlug: string
  parentName: string
  parentLicense: string
  parentDescription: string
  parentVersion: number
  parentTags: string[]
  parentFormat: string
  parentFileSize: number
  parentContentHash: string
  token: string
  builderUsername: string
}

type Step = 'source' | 'changes' | 'publish'
type Visibility = 'public' | 'unlisted' | 'followers'
type OriginalDesc = 'keep' | 'edit' | 'drop'

// ---------------------------------------------------------------------------
// License compatibility check (mirrors backend _COPYLEFT_LICENSES)
// ---------------------------------------------------------------------------
const COPYLEFT = new Set([
  'GPL-2.0', 'GPL-3.0', 'AGPL-3.0', 'LGPL-2.1', 'LGPL-3.0',
  'CC-BY-SA-4.0', 'CC-BY-NC-SA-4.0', 'MPL-2.0', 'EUPL-1.2',
])

function isCompatible(parent: string, child: string): boolean {
  if (parent === child) return true
  if (COPYLEFT.has(parent)) return COPYLEFT.has(child)
  return true
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}

function fileSizeKB(bytes: number): string {
  return `${Math.round(bytes / 1024)} kB`
}

// ---------------------------------------------------------------------------
// Stepper
// ---------------------------------------------------------------------------
function Stepper({ current }: { current: Step }) {
  const steps: { id: Step; n: number; label: string }[] = [
    { id: 'source', n: 1, label: copy.models.remixStepSource },
    { id: 'changes', n: 2, label: copy.models.remixStepChanges },
    { id: 'publish', n: 3, label: copy.models.remixStepPublish },
  ]
  return (
    <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-wider">
      {steps.map((s, i) => {
        const active = s.id === current
        const done = steps.findIndex(x => x.id === current) > i
        return (
          <div key={s.id} className="flex items-center gap-3">
            <span
              className={cn(
                'inline-flex items-center justify-center w-5 h-5 border rounded-sm',
                active ? 'bg-ink text-paper border-ink' :
                done ? 'border-ink text-ink' : 'border-rule text-ink-3',
              )}
              aria-current={active ? 'step' : undefined}
            >
              {s.n}
            </span>
            <span className={cn(active ? 'text-ink' : 'text-ink-3')}>
              {s.label.toUpperCase()}
            </span>
            {i < steps.length - 1 && <span className="text-ink-3">———</span>}
          </div>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Sticky top banner
// ---------------------------------------------------------------------------
function TopBanner({
  parentUsername,
  builderUsername,
  savedAt,
}: { parentUsername: string; builderUsername: string; savedAt: string }) {
  const host = INSTANCE.domain
  return (
    <div className="border-b border-rule bg-paper-2/60">
      <div className="container-page py-2 flex items-center justify-between font-mono text-[11px] text-ink-3">
        <span>
          ◇ {copy.models.remixRemixingOn(host, parentUsername)}
        </span>
        <span>
          {copy.models.remixAutoSaved(savedAt)} · {copy.models.remixDraftStatus}
          {builderUsername ? ` · @${builderUsername}` : ''}
        </span>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Forking-from / Becomes banner
// ---------------------------------------------------------------------------
function ForkContext({
  parentUsername, parentSlug, parentName, parentLicense, parentVersion,
  builderUsername, remixSlug, remixVersion,
}: {
  parentUsername: string
  parentSlug: string
  parentName: string
  parentLicense: string
  parentVersion: number
  builderUsername: string
  remixSlug: string
  remixVersion: string
}) {
  return (
    <div className="border-b border-rule bg-paper-2/40">
      <div className="container-page py-5 grid grid-cols-[1fr_auto_1fr] items-center gap-6">
        {/* From */}
        <div className="border border-rule bg-paper rounded-sm p-3 flex items-center gap-3">
          <div className="shrink-0 w-10 h-12 border border-rule bg-paper-2 rounded-sm" aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-wider text-ink-3">
              {copy.models.remixForkingFrom}
            </p>
            <p className="font-serif text-[15px] text-ink truncate">{parentName}</p>
            <p className="font-mono text-[11px] text-ink-3 truncate">
              @{parentUsername}@{INSTANCE.domain} · v{parentVersion}.0 · {parentLicense}
            </p>
          </div>
        </div>

        {/* Arrow */}
        <div className="font-mono text-[10px] uppercase tracking-wider text-ink-3 whitespace-nowrap">
          ———— {copy.models.remixAttributionPreserved} ————— →
        </div>

        {/* Becomes */}
        <div className="border border-rule bg-paper rounded-sm p-3">
          <p className="font-mono text-[10px] uppercase tracking-wider text-ink-3">
            {copy.models.remixBecomes}
          </p>
          <p className="font-serif text-[15px] text-ink truncate">
            @{builderUsername || 'you'}/{remixSlug || parentSlug} · {remixVersion}
          </p>
          <p className="font-mono text-[11px] text-ink-3 truncate">
            {INSTANCE.domain} · publishes as remix
          </p>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Right rail: Lineage
// ---------------------------------------------------------------------------
function LineageRail({
  parentUsername, parentSlug, parentName, parentLicense, parentVersion,
  builderUsername, remixSlug, remixVersion,
}: {
  parentUsername: string
  parentSlug: string
  parentName: string
  parentLicense: string
  parentVersion: number
  builderUsername: string
  remixSlug: string
  remixVersion: string
}) {
  const { data } = useModelLineage(parentUsername, parentSlug)
  const lineageData = data?.data as { ancestors?: unknown[] } | undefined
  const ancestors = Array.isArray(lineageData?.ancestors) ? lineageData.ancestors : []
  const descendantOrdinal = ancestors.length + 2

  type LineageNode = { title: string; handle: string; tag?: string; current?: boolean }
  const items: LineageNode[] = []
  // Ancestors (newest → oldest in API; render oldest first for visual chain)
  const sorted = [...ancestors].reverse()
  for (const a of sorted) {
    const r = a as Record<string, unknown>
    items.push({
      title: String(r.name ?? r.title ?? '—'),
      handle: `@${String(r.author_username ?? 'unknown')}`,
      tag: r.version ? `v${r.version}` : undefined,
    })
  }
  // Parent (always present)
  items.push({
    title: parentName,
    handle: `@${parentUsername}@${INSTANCE.domain}`,
    tag: `v${parentVersion}.0 · ${parentLicense}`,
  })
  // Current remix
  items.push({
    title: remixSlug ? `@${builderUsername || 'you'}/${remixSlug}` : 'Your remix',
    handle: `@${builderUsername || 'you'}@${INSTANCE.domain}`,
    tag: `${remixVersion} · publishing now`,
    current: true,
  })

  return (
    <section className="border border-rule bg-paper rounded-sm p-4">
      <p className="font-mono text-[10px] uppercase tracking-wider text-ink-3 mb-3">
        {copy.models.remixLineageHeading}
      </p>
      <ol className="space-y-2.5">
        {items.map((item, i) => (
          <li key={`${item.handle}-${i}`} className="flex items-start gap-2">
            <span
              className={cn(
                'mt-1 size-2.5 rounded-full shrink-0',
                item.current ? 'bg-ink' : 'border border-rule bg-paper-2',
              )}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="font-serif text-[13px] text-ink truncate">{item.title}</p>
              <p className="font-mono text-[11px] text-ink-3 truncate">
                {item.handle}
                {item.tag ? ` · ${item.tag}` : ''}
              </p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-3 font-mono text-[11px] text-ink-3">
        {copy.models.remixLineageDescendantOrdinal(descendantOrdinal)
          .replace(/\b\d+(st|nd|rd|th)\b/, ordinal(descendantOrdinal))}
      </p>
    </section>
  )
}

// ---------------------------------------------------------------------------
// Right rail: What changes from parent
// ---------------------------------------------------------------------------
function ChangesRail({
  parentVersion, remixVersion,
  whatChanged, titleSuffix, hardwareFork, newTags, removedTags, license, parentLicense,
}: {
  parentVersion: number
  remixVersion: string
  whatChanged: string
  titleSuffix: string
  hardwareFork: string
  newTags: string[]
  removedTags: string[]
  license: string
  parentLicense: string
}) {
  type Row = { sign: '+' | '·' | '−' | '='; text: string }
  const rows: Row[] = []
  if (whatChanged.trim()) rows.push({ sign: '+', text: whatChanged.split('\n')[0].slice(0, 80) })
  for (const t of newTags) rows.push({ sign: '+', text: `Tag · ${t}` })
  if (hardwareFork.trim()) rows.push({ sign: '+', text: 'Hardware diff documented' })
  if (titleSuffix.trim()) rows.push({ sign: '·', text: `Title gains suffix · ${titleSuffix}` })
  for (const t of removedTags) rows.push({ sign: '−', text: `Tag · ${t}` })
  if (license !== parentLicense) rows.push({ sign: '·', text: `License · ${parentLicense} → ${license}` })
  if (rows.length === 0) rows.push({ sign: '=', text: copy.models.remixChangesUnchanged })

  return (
    <section className="border border-rule bg-paper rounded-sm p-4">
      <p className="font-mono text-[10px] uppercase tracking-wider text-ink-3 mb-3">
        {copy.models.remixChangesHeading(`v${parentVersion}.0`, remixVersion)}
      </p>
      <ul className="space-y-2 font-mono text-[12px]">
        {rows.map((r, i) => (
          <li key={i} className="flex items-start gap-2">
            <span
              className={cn(
                'inline-block w-3 text-center shrink-0',
                r.sign === '+' ? 'text-ink' :
                r.sign === '−' ? 'text-steel' :
                'text-ink-3',
              )}
            >
              {r.sign}
            </span>
            <span className="text-ink-2 leading-snug">{r.text}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

// ---------------------------------------------------------------------------
// Right rail: Compatibility pre-flight
// ---------------------------------------------------------------------------
function CompatRail({
  parentUsername, parentLicense, license, parentName, title, hasFile,
}: {
  parentUsername: string
  parentLicense: string
  license: string
  parentName: string
  title: string
  hasFile: boolean
}) {
  const checks: { ok: boolean; text: string }[] = [
    {
      ok: isCompatible(parentLicense, license),
      text: copy.models.remixCompatLicense(parentLicense.replace(/-4\.0$/, ''), license.replace(/-4\.0$/, '')),
    },
    { ok: true, text: copy.models.remixCompatAttribution(parentUsername) },
    { ok: true, text: copy.models.remixCompatSource },
    { ok: title.trim().length > 0 && title.trim() !== parentName, text: copy.models.remixCompatTitle },
    { ok: hasFile, text: copy.models.remixCompatFile },
  ]
  return (
    <section className="border border-rule bg-paper rounded-sm p-4">
      <p className="font-mono text-[10px] uppercase tracking-wider text-ink-3 mb-3">
        {copy.models.remixCompatHeading}
      </p>
      <ul className="space-y-2 font-mono text-[12px]">
        {checks.map((c, i) => (
          <li key={i} className="flex items-start gap-2">
            <span className={cn('inline-block w-3 text-center shrink-0', c.ok ? 'text-ink' : 'text-ink-3')}>
              {c.ok ? '✓' : '·'}
            </span>
            <span className="text-ink-2 leading-snug">{c.text}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

// ---------------------------------------------------------------------------
// Right rail: On publish
// ---------------------------------------------------------------------------
function OnPublishRail({ parentUsername }: { parentUsername: string }) {
  const items = [
    copy.models.remixOnPublishNotify(parentUsername),
    copy.models.remixOnPublishLineage,
    'Servers cache your remix on matching tags',
    copy.models.remixOnPublishLink,
  ]
  return (
    <section className="border border-rule bg-paper rounded-sm p-4">
      <p className="font-mono text-[10px] uppercase tracking-wider text-ink-3 mb-3">
        ◇ {copy.models.remixOnPublishHeading}
      </p>
      <ul className="space-y-1.5 font-mono text-[12px] text-ink-2">
        {items.map((t, i) => <li key={i}>{t}</li>)}
      </ul>
    </section>
  )
}

// ---------------------------------------------------------------------------
// Section header used across steps
// ---------------------------------------------------------------------------
function SectionLabel({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 mb-2">
      <p className="font-mono text-[11px] uppercase tracking-wider text-ink-3">{children}</p>
      {hint && <p className="font-mono text-[11px] text-ink-3">{hint}</p>}
    </div>
  )
}

// ---------------------------------------------------------------------------
// License radio card
// ---------------------------------------------------------------------------
function LicenseCard({
  spdx, selected, blocked, onSelect, parentLicense,
}: {
  spdx: string
  selected: boolean
  blocked: boolean
  onSelect: () => void
  parentLicense: string
}) {
  const subline =
    spdx === parentLicense ? `Inherited from parent · the polite default` :
    blocked ? `Not compatible — parent requires ShareAlike` :
    `Optional later version · also compatible`
  return (
    <button
      type="button"
      onClick={blocked ? undefined : onSelect}
      disabled={blocked}
      className={cn(
        'text-left border rounded-sm p-3 transition-colors',
        selected ? 'border-ink bg-paper' :
        blocked ? 'border-rule bg-paper-2/40 opacity-60 cursor-not-allowed' :
        'border-rule bg-paper hover:border-ink/60',
      )}
      aria-pressed={selected}
    >
      <div className="flex items-center gap-2 mb-1">
        <span
          className={cn(
            'inline-flex items-center justify-center size-3 rounded-full border',
            selected ? 'border-ink' : 'border-rule',
          )}
        >
          {selected && <span className="size-1.5 rounded-full bg-ink" />}
        </span>
        <span className="font-mono text-[12px] text-ink">{spdx}</span>
        {blocked && <span className="ml-auto font-mono text-[10px] text-steel">BLOCKED</span>}
      </div>
      <p className="font-mono text-[11px] text-ink-3 leading-snug">{subline}</p>
    </button>
  )
}

// ---------------------------------------------------------------------------
// Visibility radio card
// ---------------------------------------------------------------------------
function VisibilityCard({
  label, hint, selected, onSelect,
}: { label: string; hint: string; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        'text-left border rounded-sm p-3 transition-colors flex-1',
        selected ? 'border-ink bg-paper' : 'border-rule bg-paper hover:border-ink/60',
      )}
      aria-pressed={selected}
    >
      <div className="flex items-center gap-2 mb-1">
        <span
          className={cn(
            'inline-flex items-center justify-center size-3 rounded-full border',
            selected ? 'border-ink' : 'border-rule',
          )}
        >
          {selected && <span className="size-1.5 rounded-full bg-ink" />}
        </span>
        <span className="font-mono text-[12px] text-ink">{label}</span>
      </div>
      <p className="font-mono text-[11px] text-ink-3 leading-snug">{hint}</p>
    </button>
  )
}

// ---------------------------------------------------------------------------
// Tag pill
// ---------------------------------------------------------------------------
function TagPill({
  label, isNew, onRemove,
}: { label: string; isNew?: boolean; onRemove: () => void }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 border rounded-sm px-2 py-1 font-mono text-[12px]',
        isNew ? 'border-ink bg-paper text-ink' : 'border-rule bg-paper-2 text-ink',
      )}
    >
      {label}
      {isNew && <span className="text-[10px] text-ink-3">{copy.models.remixTagNewBadge}</span>}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove tag ${label}`}
        className="text-ink-3 hover:text-ink"
      >
        ×
      </button>
    </span>
  )
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export function RemixClient({
  parentUsername, parentSlug, parentName, parentLicense,
  parentDescription, parentVersion, parentTags, parentFormat,
  parentFileSize, parentContentHash,
  token, builderUsername,
}: Props) {
  const router = useRouter()
  const { mutateAsync: remixModel, isPending } = useRemixModel()

  // Step state
  const [step, setStep] = useState<Step>('source')

  // Form state
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState(parentName)
  const [whatChanged, setWhatChanged] = useState('')
  const [origDescAction, setOrigDescAction] = useState<OriginalDesc>('keep')
  const [descDraft, setDescDraft] = useState(parentDescription)
  const [license, setLicense] = useState(parentLicense || 'CC-BY-SA-4.0')
  const [remixVersion, setRemixVersion] = useState('v0.1')
  const [versionNote, setVersionNote] = useState('')
  const [tags, setTags] = useState<string[]>(parentTags)
  const [newTagInput, setNewTagInput] = useState('')
  const [hardwareParent, setHardwareParent] = useState('')
  const [hardwareFork, setHardwareFork] = useState('')
  const [attributionThanks, setAttributionThanks] = useState('')
  const [visibility, setVisibility] = useState<Visibility>('public')
  const [error, setError] = useState<string | null>(null)

  // Switching the original-description action seeds the textarea sensibly:
  // edit  → start from the parent's text (so the maker can tweak it)
  // drop  → empty (start from scratch)
  // keep  → no change (textarea hidden anyway)
  function setOrigDescActionAndSeed(next: OriginalDesc) {
    setOrigDescAction(next)
    if (next === 'edit') setDescDraft(parentDescription)
    if (next === 'drop') setDescDraft('')
  }

  const remixSlug = useMemo(
    () => title.toLowerCase().trim().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, ''),
    [title],
  )

  const newTags = useMemo(() => tags.filter(t => !parentTags.includes(t)), [tags, parentTags])
  const removedTags = useMemo(() => parentTags.filter(t => !tags.includes(t)), [tags, parentTags])

  const titleSuffix = useMemo(() => {
    if (title.startsWith(parentName)) return title.slice(parentName.length).trim()
    return ''
  }, [title, parentName])

  const compatClean = isCompatible(parentLicense, license)
  const canPublish = !!file && title.trim().length > 0 && compatClean

  // ── Tags ─────────────────────────────────────────────────────────────────
  function addTag() {
    const t = newTagInput.trim().toLowerCase().replace(/^#/, '')
    if (!t || tags.includes(t)) return
    setTags(prev => [...prev, t])
    setNewTagInput('')
  }
  function removeTag(t: string) {
    setTags(prev => prev.filter(x => x !== t))
  }

  // ── Submit ───────────────────────────────────────────────────────────────
  async function handlePublish() {
    if (!file || !canPublish) return
    setError(null)
    try {
      const result = await remixModel({
        parentUsername,
        parentSlug,
        file,
        name: title,
        description:
          origDescAction === 'keep' ? parentDescription :
          origDescAction === 'edit' ? descDraft :
          '',
        license,
        tags: tags.join(','),
        whatChanged: whatChanged || undefined,
        hardwareParent: hardwareParent || undefined,
        hardwareFork: hardwareFork || undefined,
        attributionThanks: attributionThanks || undefined,
        visibility,
        builderUsername,
        token,
      })
      const responseData = result as Record<string, unknown> | undefined
      const url = responseData?.url as string | undefined
      let slug: string | undefined
      if (url) {
        const parts = url.split('/')
        slug = parts[parts.length - 1]
      }
      if (slug) {
        router.push(ROUTES.modelDetail(builderUsername, slug))
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to publish remix')
    }
  }

  function next() {
    if (step === 'source') setStep('changes')
    else if (step === 'changes') setStep('publish')
  }
  function back() {
    if (step === 'changes') setStep('source')
    else if (step === 'publish') setStep('changes')
  }

  // ── Render ───────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen flex flex-col bg-paper text-ink">
      <TopBanner
        parentUsername={parentUsername}
        builderUsername={builderUsername}
        savedAt="just now"
      />
      <ForkContext
        parentUsername={parentUsername}
        parentSlug={parentSlug}
        parentName={parentName}
        parentLicense={parentLicense}
        parentVersion={parentVersion}
        builderUsername={builderUsername}
        remixSlug={remixSlug}
        remixVersion={remixVersion}
      />

      <main className="flex-1">
        <div className="container-page py-10 grid grid-cols-[1fr_360px] gap-12">
          {/* ────────── LEFT COLUMN ────────── */}
          <div className="space-y-10">
            <header className="flex items-start justify-between gap-8">
              <div>
                <Eyebrow className="block mb-2">{copy.models.remixEyebrow}</Eyebrow>
                <h1 className="text-hero leading-tight">
                  {copy.models.remixPageTitle}{' '}
                  <em className="font-serif italic">yours</em>,{' '}
                  {copy.models.remixPageTitleEm}
                </h1>
                <p className="mt-4 max-w-prose text-ink-2 text-[15px] leading-relaxed">
                  {copy.models.remixPageIntro(parentUsername)}
                </p>
              </div>
              <div className="pt-2 shrink-0">
                <Stepper current={step} />
              </div>
            </header>

            {/* ───── STEP 1 · SOURCE ───── */}
            {step === 'source' && (
              <div className="space-y-8">
                {/* File: dropzone → file card + viewer, same component as Publish */}
                <section>
                  <SectionLabel>{copy.models.remixFileSectionLabel}</SectionLabel>
                  <FileDropzone
                    file={file}
                    onAccept={setFile}
                    accept=".FCStd,.fcstd,.STEP,.step"
                    className="mb-3"
                  />
                  {file && <ModelViewerPanel file={file} />}
                  <p className="mt-3 font-mono text-[11px] text-ink-3">
                    {file
                      ? `✓ ${fileSizeKB(file.size)} · sha will be computed on publish`
                      : parentFileSize
                        ? `Parent · ${fileSizeKB(parentFileSize)} · ${parentFormat}${parentContentHash ? ` · sha ${parentContentHash.replace(/^sha256:/, '').slice(0, 8)}…` : ''}`
                        : copy.models.remixFileHint}
                  </p>
                </section>

                {/* Title */}
                <section>
                  <SectionLabel hint={copy.models.remixTitleHint}>
                    {copy.models.remixTitleLabel}
                  </SectionLabel>
                  <div className="grid grid-cols-[200px_1fr] gap-2">
                    <Input value={parentName} readOnly className="bg-paper-2 text-ink-3" />
                    <Input
                      value={title.startsWith(parentName) ? title.slice(parentName.length).trim() : title}
                      onChange={(e) => setTitle(`${parentName} ${e.target.value}`.trim())}
                      placeholder="tilt-arm remix"
                      aria-label={copy.models.remixTitleLabel}
                    />
                  </div>
                  <p className="mt-2 font-mono text-[11px] text-ink-3">
                    Renders as <span className="font-mono">{parentName} · {titleSuffix || '—'}</span> · the parent name stays so people find both.
                  </p>
                </section>

                {/* License */}
                <section>
                  <SectionLabel hint={copy.models.remixLicenseHint(parentLicense)}>
                    {copy.models.remixLicenseLabel}
                  </SectionLabel>
                  <div className="grid grid-cols-3 gap-3">
                    {[parentLicense, `${parentLicense.replace(/-4\.0$/, '')}-4.0+`, 'CC-BY-4.0']
                      .filter((v, i, a) => a.indexOf(v) === i)
                      .slice(0, 3)
                      .map((spdx) => (
                        <LicenseCard
                          key={spdx}
                          spdx={spdx}
                          selected={license === spdx}
                          blocked={!isCompatible(parentLicense, spdx)}
                          onSelect={() => setLicense(spdx)}
                          parentLicense={parentLicense}
                        />
                      ))}
                  </div>
                  <p className="mt-2 font-mono text-[11px] text-ink-3">
                    ✓ {copy.models.remixLicenseCompat}
                  </p>
                  <details className="mt-2">
                    <summary className="font-mono text-[11px] text-ink-3 cursor-pointer">
                      Other SPDX licenses…
                    </summary>
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      {SPDX_COMMON.filter(s => s !== license).map((spdx) => (
                        <button
                          key={spdx}
                          type="button"
                          onClick={() => setLicense(spdx)}
                          className="text-left font-mono text-[11px] text-ink-3 hover:text-ink border border-rule rounded-sm px-2 py-1"
                        >
                          {spdx}
                        </button>
                      ))}
                    </div>
                  </details>
                </section>
              </div>
            )}

            {/* ───── STEP 2 · CHANGES ───── */}
            {step === 'changes' && (
              <div className="space-y-8">
                {/* What changed */}
                <section>
                  <SectionLabel hint={copy.models.remixWhatChangedHint}>
                    {copy.models.remixWhatChangedLabel}
                  </SectionLabel>
                  <Textarea
                    rows={3}
                    value={whatChanged}
                    onChange={(e) => setWhatChanged(e.target.value)}
                    placeholder={copy.models.remixWhatChangedPlaceholder}
                  />
                </section>

                {/* Original description — edit / keep / drop are wired */}
                {parentDescription && (
                  <section className="border border-rule bg-paper rounded-sm p-4">
                    <div className="flex items-center justify-between mb-2">
                      <p className="font-mono text-[11px] uppercase tracking-wider text-ink-3">
                        {copy.models.remixOriginalDescLabel(parentUsername)}
                      </p>
                      <div className="flex items-center gap-3 font-mono text-[11px]">
                        {(['edit', 'keep', 'drop'] as OriginalDesc[]).map(action => (
                          <button
                            key={action}
                            type="button"
                            onClick={() => setOrigDescActionAndSeed(action)}
                            className={cn(
                              'text-ink-3 hover:text-ink',
                              origDescAction === action && 'text-ink underline underline-offset-2',
                            )}
                          >
                            {action}
                          </button>
                        ))}
                      </div>
                    </div>
                    {origDescAction === 'keep' ? (
                      <p className="font-serif italic text-[14px] text-ink-2 leading-relaxed">
                        {parentDescription}
                      </p>
                    ) : (
                      <Textarea
                        rows={4}
                        value={descDraft}
                        onChange={(e) => setDescDraft(e.target.value)}
                        placeholder={
                          origDescAction === 'drop'
                            ? 'Write a fresh description for your remix.'
                            : "Edit @${parentUsername}'s words."
                        }
                      />
                    )}
                    <p className="mt-3 font-mono text-[11px] text-ink-3">
                      {copy.models.remixOriginalDescHint}
                    </p>
                  </section>
                )}

                {/* Version */}
                <section>
                  <SectionLabel hint={copy.models.remixVersionHint}>
                    {copy.models.remixVersionLabel}
                  </SectionLabel>
                  <div className="grid grid-cols-[120px_1fr] gap-2">
                    <Input
                      value={remixVersion}
                      onChange={(e) => setRemixVersion(e.target.value)}
                      placeholder={copy.models.remixVersionPlaceholder}
                    />
                    <Input
                      value={versionNote}
                      onChange={(e) => setVersionNote(e.target.value)}
                      placeholder={copy.models.remixVersionDefault(`v${parentVersion}.0`)}
                    />
                  </div>
                  <p className="mt-2 font-mono text-[11px] text-ink-3">
                    Parent ref locked: @{parentUsername}@{INSTANCE.domain} / {parentSlug} / v{parentVersion}.0
                  </p>
                </section>

                {/* Tags */}
                <section>
                  <SectionLabel hint={copy.models.remixTagsHint}>
                    {copy.models.remixTagsLabel}
                  </SectionLabel>
                  <div className="flex flex-wrap gap-2">
                    {tags.map(t => (
                      <TagPill
                        key={t}
                        label={t}
                        isNew={!parentTags.includes(t)}
                        onRemove={() => removeTag(t)}
                      />
                    ))}
                    <span className="inline-flex items-center gap-1.5 border border-dashed border-rule rounded-sm px-2 py-1 font-mono text-[12px] text-ink-3">
                      <input
                        type="text"
                        value={newTagInput}
                        onChange={(e) => setNewTagInput(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addTag())}
                        placeholder="+ tag"
                        className="bg-transparent outline-none w-20"
                        aria-label="Add tag"
                      />
                    </span>
                  </div>
                </section>

                {/* Hardware diff */}
                <section>
                  <SectionLabel hint={copy.models.remixHardwareHint}>
                    {copy.models.remixHardwareLabel}
                  </SectionLabel>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-wider text-ink-3 mb-1">
                        {copy.models.remixHardwareParent}
                      </p>
                      <Textarea
                        rows={4}
                        value={hardwareParent}
                        onChange={(e) => setHardwareParent(e.target.value)}
                        placeholder={'4 × M5 × 12 mm flat-head screws\n4 × M5 T-nut for 2020 V-slot'}
                        className="font-mono text-[12px]"
                      />
                    </div>
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-wider text-ink-3 mb-1">
                        {copy.models.remixHardwareFork}
                      </p>
                      <Textarea
                        rows={4}
                        value={hardwareFork}
                        onChange={(e) => setHardwareFork(e.target.value)}
                        placeholder={'4 × M5 × 12 mm flat-head screws\n4 × M5 T-nut for 2020 V-slot\n+ 1 × M5 wing bolt (tilt-lock)'}
                        className="font-mono text-[12px]"
                      />
                    </div>
                  </div>
                </section>
              </div>
            )}

            {/* ───── STEP 3 · PUBLISH ───── */}
            {step === 'publish' && (
              <div className="space-y-8">
                {/* Attribution */}
                <section className="border border-rule bg-paper rounded-sm p-4">
                  <div className="flex items-center justify-between mb-3">
                    <p className="font-mono text-[11px] uppercase tracking-wider text-ink-3">
                      {copy.models.remixAttributionLabel}
                    </p>
                    <p className="font-mono text-[11px] text-ink-3">{copy.models.remixAttributionHint}</p>
                  </div>
                  <div className="flex items-center gap-3 mb-3">
                    <div className="size-7 rounded-full border border-rule bg-paper-2 flex items-center justify-center font-mono text-[11px] text-ink">
                      {parentUsername[0]?.toUpperCase()}
                    </div>
                    <p className="font-mono text-[12px] text-ink">
                      @{parentUsername}@{INSTANCE.domain} —{' '}
                      <span className="text-ink-3">{copy.models.remixAttributionOriginal}</span>
                    </p>
                    <span className="ml-auto font-mono text-[10px] text-ink-3">
                      ✓ {copy.models.remixAttributionLocked.toUpperCase()}
                    </span>
                  </div>
                  <p className="font-mono text-[11px] text-ink-3 mb-3">
                    notification: {copy.models.remixAttributionNotice}
                  </p>
                  <Label htmlFor="thanks" className="font-mono text-[10px] uppercase tracking-wider text-ink-3">
                    {copy.models.remixThanksLabel}
                  </Label>
                  <Textarea
                    id="thanks"
                    rows={2}
                    value={attributionThanks}
                    onChange={(e) => setAttributionThanks(e.target.value)}
                    placeholder={copy.models.remixThanksPlaceholder}
                    className="mt-1"
                  />
                </section>

                {/* Visibility */}
                <section>
                  <SectionLabel hint={copy.models.remixVisibilityHint}>
                    {copy.models.remixVisibilityLabel}
                  </SectionLabel>
                  <div className="flex gap-3">
                    <VisibilityCard
                      label={copy.models.remixVisibilityPublic}
                      hint={copy.models.remixVisibilityPublicHint}
                      selected={visibility === 'public'}
                      onSelect={() => setVisibility('public')}
                    />
                    <VisibilityCard
                      label={copy.models.remixVisibilityUnlisted}
                      hint={copy.models.remixVisibilityUnlistedHint}
                      selected={visibility === 'unlisted'}
                      onSelect={() => setVisibility('unlisted')}
                    />
                    <VisibilityCard
                      label={copy.models.remixVisibilityFollowers}
                      hint={copy.models.remixVisibilityFollowersHint}
                      selected={visibility === 'followers'}
                      onSelect={() => setVisibility('followers')}
                    />
                  </div>
                </section>

                {error && (
                  <p className="font-mono text-[12px] text-steel border border-steel/30 rounded-sm px-3 py-2">
                    {error}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* ────────── RIGHT COLUMN ────────── */}
          <aside className="space-y-4">
            <LineageRail
              parentUsername={parentUsername}
              parentSlug={parentSlug}
              parentName={parentName}
              parentLicense={parentLicense}
              parentVersion={parentVersion}
              builderUsername={builderUsername}
              remixSlug={remixSlug}
              remixVersion={remixVersion}
            />
            <ChangesRail
              parentVersion={parentVersion}
              remixVersion={remixVersion}
              whatChanged={whatChanged}
              titleSuffix={titleSuffix}
              hardwareFork={hardwareFork}
              newTags={newTags}
              removedTags={removedTags}
              license={license}
              parentLicense={parentLicense}
            />
            <CompatRail
              parentUsername={parentUsername}
              parentLicense={parentLicense}
              license={license}
              parentName={parentName}
              title={title}
              hasFile={!!file}
            />
            <OnPublishRail parentUsername={parentUsername} />
          </aside>
        </div>
      </main>

      {/* Sticky bottom action bar */}
      <div className="sticky bottom-0 border-t border-rule bg-paper">
        <div className="container-page py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 font-mono text-[11px]">
            <span className={cn('text-ink-2', !compatClean && 'text-steel')}>
              ✓ {compatClean ? copy.models.remixReady : 'Compat needs fixing.'}
            </span>
            <span className="text-ink-3">
              {copy.models.remixSpecsLine(parentTags.length, newTags.length + removedTags.length, newTags.length)}
            </span>
            <button type="button" className="text-ink-3 hover:text-ink underline underline-offset-2">
              {copy.models.remixPreviewLineage}
            </button>
          </div>
          <div className="flex items-center gap-3">
            {step !== 'source' && (
              <Button variant="outline" onClick={back} disabled={isPending}>
                ← {copy.models.remixBack}
              </Button>
            )}
            {step !== 'publish' ? (
              <Button onClick={next} disabled={step === 'source' && !file}>
                {copy.models.remixContinue} →
              </Button>
            ) : (
              <Button
                onClick={handlePublish}
                disabled={!canPublish || isPending}
                className="bg-ink text-paper hover:bg-ink/90"
              >
                {isPending ? copy.models.remixPublishing : copy.models.remixPublishCta(remixVersion)} ↵
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
