// use client: useState for wizard step, selected intent, follow selections, display name, bio
"use client"

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Stepper } from '@/components/ui/stepper'
import { CardActorIntent } from '@/components/cards/actors/intent'
import { CardActorSuggestion } from '@/components/cards/actors/suggestion'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Avatar } from '@/components/ui/avatar'
import { Eyebrow } from '@/components/ui/eyebrow'
import { ROUTES, INSTANCE } from '@/lib/constants'
import { useCompleteOnboarding } from '@/lib/queries/actors'

type Intent = 'design' | 'build' | 'watch'

interface Props {
  suggestions: unknown[]
  token: string
}

export function OnboardingClient({ suggestions, token }: Props) {
  const router = useRouter()
  const [step, setStep] = useState(0)
  const [intent, setIntent] = useState<Intent>('design')
  const [displayName, setDisplayName] = useState('')
  const [bio, setBio] = useState('')
  const [pickedSuggestions, setPickedSuggestions] = useState<Set<number>>(new Set())

  const { mutateAsync: completeOnboarding } = useCompleteOnboarding()

  const steps = ['Welcome', 'Your handle', 'Follow some makers']

  async function finish() {
    const followActorUrls = Array.from(pickedSuggestions).map((i) => {
      const s = suggestions[i] as Record<string, unknown>
      return String(s.id ?? s.url ?? s.actor_url ?? '')
    }).filter(Boolean)

    try {
      await completeOnboarding({
        body: {
          intent,
          display_name: displayName || '',
          bio: bio || undefined,
          follow_actor_urls: followActorUrls,
        },
        token,
      })
    } catch {
      // Non-fatal — proceed to timeline even if onboarding save fails
    }
    router.push(ROUTES.timeline)
  }

  return (
    <div className="min-h-screen bg-paper flex flex-col">

      {/* Top bar */}
      <div className="flex items-center justify-between px-10 py-5 border-b border-rule">
        <div className="flex items-baseline gap-2 text-ink">
          <svg viewBox="0 0 22 22" className="w-5 h-5 shrink-0">
            <rect x="2" y="2" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.2" />
            <line x1="2" y1="11" x2="20" y2="11" stroke="currentColor" strokeWidth="1.2" />
            <line x1="11" y1="2" x2="11" y2="20" stroke="currentColor" strokeWidth="1.2" />
            <circle cx="11" cy="11" r="2.4" fill="currentColor" />
          </svg>
          <span className="font-serif font-medium text-[18px]">Built</span>
        </div>
        <Stepper steps={steps} active={step} />
        <button
          className="font-mono text-[11px] text-ink-3 uppercase tracking-[0.04em] bg-transparent border-0 cursor-pointer"
          onClick={() => router.push(ROUTES.timeline)}
        >
          Skip ›
        </button>
      </div>

      {/* Step content */}
      <div className="flex-1 flex items-center justify-center px-10 py-16">

        {step === 0 && (
          <div className="grid grid-cols-2 gap-14 max-w-[900px] w-full items-center">
            <div>
              <Eyebrow className="block mb-5">Welcome to {INSTANCE.domain}</Eyebrow>
              <h1 className="font-serif font-normal leading-none tracking-[-0.025em] m-0" style={{ fontSize: '3.5rem', lineHeight: 1.02 }}>
                What brings<br />you here?
              </h1>
              <p className="text-[16px] leading-relaxed text-ink-2 mt-5 max-w-[420px]">
                We'll tune the first suggestions around it. You can ignore this completely.
              </p>
              <p className="font-mono text-xs text-ink-3 mt-4">
                Your handle will be{' '}
                <span className="text-ink">@you@{INSTANCE.domain}</span>
              </p>
            </div>
            <div className="flex flex-col gap-3">
              <CardActorIntent
                icon="design"
                title="I design parametric models"
                description="FreeCAD · OpenSCAD · Build123d · KiCad. You'll publish your own work."
                selected={intent === 'design'}
                onClick={() => setIntent('design')}
              />
              <CardActorIntent
                icon="build"
                title="I build other people's designs"
                description="3D printer, CNC, laser, hand tools. You'll download and share builds."
                selected={intent === 'build'}
                onClick={() => setIntent('build')}
              />
              <CardActorIntent
                icon="watch"
                title="I'm here for the community"
                description="Following makers from Mastodon, learning, maybe later building."
                selected={intent === 'watch'}
                onClick={() => setIntent('watch')}
              />
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="grid grid-cols-2 gap-14 max-w-[860px] w-full items-center">
            <div>
              <Eyebrow className="block mb-5">Your account</Eyebrow>
              <h1 className="font-serif text-[52px] leading-[1.02] tracking-[-0.025em] font-normal m-0">
                Make it{' '}
                <em className="italic text-steel">yours.</em>
              </h1>
              <p className="text-[16px] leading-relaxed text-ink-2 mt-5 max-w-[400px]">
                Pick a display name and optionally say what you make. The handle is set from your GitHub login.
              </p>
              <div className="mt-8 space-y-4">
                <div>
                  <Eyebrow className="block mb-2">Display name</Eyebrow>
                  <Input
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Leo Karlsson"
                    className="text-base"
                  />
                </div>
                <div>
                  <Eyebrow className="block mb-2">
                    Bio{' '}
                    <span className="normal-case font-sans font-normal text-ink-3">· optional</span>
                  </Eyebrow>
                  <Input
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Mechanical generalist · Göteborg · FreeCAD"
                    className="text-base"
                  />
                </div>
              </div>
            </div>

            {/* Live preview */}
            <div className="border border-rule rounded bg-paper p-5">
              <Eyebrow className="block mb-4">Preview</Eyebrow>
              <div className="flex gap-3 items-start">
                <Avatar size="md">{displayName?.[0]?.toUpperCase() ?? '?'}</Avatar>
                <div>
                  <p className="font-serif text-[20px] font-medium leading-tight">
                    {displayName || 'Your name'}
                  </p>
                  <p className="font-mono text-xs text-ink-3 mt-1">
                    @you@{INSTANCE.domain}
                  </p>
                  {bio && (
                    <p className="text-sm text-ink-2 mt-2 leading-relaxed">{bio}</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="max-w-[900px] w-full">
            <div className="flex justify-between items-end mb-6">
              <div>
                <Eyebrow className="block mb-3">Who do you want in your home timeline?</Eyebrow>
                <h1 className="font-serif text-[40px] font-medium leading-[1.05] tracking-[-0.018em] m-0">
                  Follow a few makers.
                </h1>
                <p className="text-[14px] text-ink-3 mt-2">
                  Skip anyone you don't recognize. You can tune this later.
                </p>
              </div>
              <span className="font-mono text-sm text-ink-3">{pickedSuggestions.size} selected</span>
            </div>

            {suggestions.length === 0 ? (
              <div className="border border-rule rounded p-8 text-center">
                <p className="font-mono text-sm text-ink-3">No suggestions yet.</p>
                <p className="text-sm text-ink-2 mt-2">
                  You can follow makers from their profile pages after joining.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-3">
                {suggestions.map((s, i) => {
                  const actor = s as Record<string, unknown>
                  return (
                    <CardActorSuggestion
                      key={i}
                      name={String(actor.name ?? '')}
                      handle={String(actor.handle ?? '')}
                      bio={String(actor.bio ?? '')}
                      picked={pickedSuggestions.has(i)}
                      onClick={() =>
                        setPickedSuggestions((prev) => {
                          const next = new Set(prev)
                          next.has(i) ? next.delete(i) : next.add(i)
                          return next
                        })
                      }
                    />
                  )
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer nav */}
      <div className="px-10 py-5 border-t border-rule flex justify-between items-center">
        <span className="font-mono text-xs text-ink-3">{step + 1} of 3</span>
        <div className="flex gap-2">
          {step > 0 && (
            <Button variant="secondary" onClick={() => setStep((s) => s - 1)}>
              ‹ Back
            </Button>
          )}
          {step < 2 ? (
            <Button onClick={() => setStep((s) => s + 1)}>Continue ›</Button>
          ) : (
            <Button onClick={finish}>Open my timeline ›</Button>
          )}
        </div>
      </div>
    </div>
  )
}
