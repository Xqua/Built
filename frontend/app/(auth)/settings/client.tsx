// use client: useState for active section, controlled form fields, dirty tracking, TanStack Query mutations
"use client"

import { useState } from 'react'
import { NavGroup, NavLink } from '@/components/layouts/nav-link'
import { SettingSection, SettingRow, ToggleRow } from '@/components/layouts/setting-section'
import { SaveBar } from '@/components/layouts/save-bar'
import { PageHeader } from '@/components/layouts/page-header'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { INSTANCE } from '@/lib/constants'
import {
  useActorSettings,
  useUpdateActorProfile,
  useUpdatePrivacy,
  useUpdateNotificationPrefs,
  useRequestExport,
  useListExports,
  useDeleteActor,
} from '@/lib/queries/settings'

interface Props {
  actorHandle: string
  token: string
  initialSettings: unknown
}

type SettingsSection = 'profile' | 'account' | 'privacy' | 'notifications' | 'export' | 'danger'

export function SettingsClient({ actorHandle, token, initialSettings: _initialSettings }: Props) {
  const [activeSection, setActiveSection] = useState<SettingsSection>('profile')
  const [isDirty, setIsDirty] = useState(false)
  const [profileDisplayName, setProfileDisplayName] = useState('')
  const [profileBio, setProfileBio] = useState('')

  const { data: settingsData } = useActorSettings(actorHandle)
  const { mutateAsync: updateProfile, isPending: profileSaving } = useUpdateActorProfile()

  // Extract settings from query data or initial prop
  const settings = settingsData && typeof settingsData === 'object' && 'data' in (settingsData as object)
    ? (settingsData as { data: unknown }).data
    : (settingsData ?? _initialSettings)

  return (
    <div className="container-page py-8 grid grid-cols-[230px_1fr] gap-9">

      {/* Sidebar nav */}
      <aside>
        <h1 className="text-sidebar-h mb-5">Settings</h1>
        <NavGroup label="Account">
          <NavLink
            active={activeSection === 'profile'}
            label="Profile"
            href="#"
            onClick={() => setActiveSection('profile')}
          />
          <NavLink
            active={activeSection === 'account'}
            label="Account"
            href="#"
            onClick={() => setActiveSection('account')}
            sub="email, password, GitHub"
          />
        </NavGroup>
        <NavGroup label="The commons">
          <NavLink
            active={activeSection === 'privacy'}
            label="Privacy & visibility"
            href="#"
            onClick={() => setActiveSection('privacy')}
          />
          <NavLink
            active={activeSection === 'notifications'}
            label="Notifications"
            href="#"
            onClick={() => setActiveSection('notifications')}
          />
        </NavGroup>
        <NavGroup label="Your data">
          <NavLink
            active={activeSection === 'export'}
            label="Export your data"
            href="#"
            onClick={() => setActiveSection('export')}
          />
          <NavLink
            active={activeSection === 'danger'}
            label="Delete account"
            href="#"
            onClick={() => setActiveSection('danger')}
            muted
          />
        </NavGroup>
      </aside>

      {/* Content area */}
      <main>
        {activeSection === 'profile' && (
          <SettingsProfile
            onDirty={() => setIsDirty(true)}
            actorHandle={actorHandle}
            settings={settings}
            displayName={profileDisplayName}
            bio={profileBio}
            onDisplayNameChange={setProfileDisplayName}
            onBioChange={setProfileBio}
          />
        )}
        {activeSection === 'account' && <SettingsAccount />}
        {activeSection === 'privacy' && <SettingsPrivacy actorHandle={actorHandle} token={token} />}
        {activeSection === 'notifications' && <SettingsNotifications actorHandle={actorHandle} token={token} />}
        {activeSection === 'export' && <SettingsExport actorHandle={actorHandle} token={token} />}
        {activeSection === 'danger' && <SettingsDanger actorHandle={actorHandle} token={token} />}
      </main>

      {/* Sticky save bar — shows when form is dirty */}
      {isDirty && (
        <div className="col-span-2">
          <SaveBar
            actions={
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-paper border border-paper/30 hover:bg-paper/10"
                  onClick={() => setIsDirty(false)}
                >
                  Discard
                </Button>
                <Button
                  size="sm"
                  className="bg-paper text-ink border-paper hover:bg-paper/90"
                  disabled={profileSaving}
                  onClick={async () => {
                    await updateProfile({
                      username: actorHandle,
                      body: {
                        display_name: profileDisplayName || undefined,
                        bio: profileBio || undefined,
                      },
                      token,
                    })
                    setIsDirty(false)
                  }}
                >
                  {profileSaving ? 'Saving…' : 'Save changes'}
                </Button>
              </>
            }
          />
        </div>
      )}
    </div>
  )
}

interface SettingsProfileProps {
  onDirty: () => void
  actorHandle: string
  settings: unknown
  displayName: string
  bio: string
  onDisplayNameChange: (v: string) => void
  onBioChange: (v: string) => void
}

function SettingsProfile({
  onDirty,
  actorHandle,
  settings: _settings,
  displayName,
  bio,
  onDisplayNameChange,
  onBioChange,
}: SettingsProfileProps) {
  const initial = (displayName[0] ?? actorHandle[0])?.toUpperCase() ?? '?'
  return (
    <div>
      <PageHeader
        eyebrow="Settings · Profile"
        title="How you appear"
        withRule
        blurb="Changes sync to connected servers within a few minutes."
      />
      <div className="mt-7 grid grid-cols-[1fr_280px] gap-8">
        <div>
          <SettingSection label="Avatar">
            <div className="flex items-center gap-4">
              <Avatar size="lg">{initial}</Avatar>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm">Change image</Button>
                <Button variant="outline" size="sm">Remove</Button>
              </div>
            </div>
          </SettingSection>
          <SettingSection label="Identity">
            <SettingRow label="Display name" hint="Can include spaces, accents, emoji" inline>
              <Input
                placeholder="Your name"
                value={displayName}
                onChange={(e) => { onDisplayNameChange(e.target.value); onDirty() }}
              />
            </SettingRow>
            <SettingRow label="Bio" hint="One line or several. Markdown OK." inline>
              <Textarea
                placeholder="What you make, where you are, the toolbox of your trade."
                rows={3}
                value={bio}
                onChange={(e) => { onBioChange(e.target.value); onDirty() }}
              />
            </SettingRow>
          </SettingSection>
        </div>

        {/* Live preview card */}
        <div className="border border-rule rounded bg-paper p-4">
          <p className="font-mono text-[11px] text-ink-3 uppercase tracking-[0.14em] mb-3">Preview</p>
          <div className="flex gap-3 items-start">
            <Avatar size="md">{initial}</Avatar>
            <div>
              <p className="font-serif text-[17px] font-medium">{displayName || actorHandle}</p>
              <p className="font-mono text-xs text-ink-3">
                @{actorHandle}@{INSTANCE.domain}
              </p>
              {bio && <p className="text-sm text-ink-2 mt-1">{bio}</p>}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function SettingsAccount() {
  return (
    <div>
      <PageHeader eyebrow="Settings · Account" title="Account details" withRule />
      <div className="mt-7">
        <SettingSection label="Email">
          <SettingRow label="Email address" inline>
            <Input type="email" placeholder="your@email.com" disabled />
          </SettingRow>
          <p className="font-mono text-xs text-ink-3 mt-2">Email management coming soon.</p>
        </SettingSection>
        <SettingSection label="GitHub">
          <p className="text-sm text-ink-2">
            You signed in via GitHub OAuth. Manage your GitHub connection in account settings.
          </p>
        </SettingSection>
      </div>
    </div>
  )
}

function SettingsPrivacy({ actorHandle, token }: { actorHandle: string; token: string }) {
  const { mutate: updatePrivacy } = useUpdatePrivacy()
  const [publicProfile, setPublicProfile] = useState(true)
  const [appearInSuggestions, setAppearInSuggestions] = useState(true)
  const [allowRemoteFollows, setAllowRemoteFollows] = useState(true)

  function savePrivacy(patch: Partial<{ public_profile: boolean; appear_in_suggestions: boolean; allow_remote_follows: boolean }>) {
    updatePrivacy({
      username: actorHandle,
      body: {
        public_profile: publicProfile,
        appear_in_suggestions: appearInSuggestions,
        allow_remote_follows: allowRemoteFollows,
        ...patch,
      },
      token,
    })
  }

  return (
    <div>
      <PageHeader
        eyebrow="Settings · Privacy"
        title="Privacy & visibility"
        withRule
        blurb="Your models are always public by default. These settings control who can interact with you."
      />
      <div className="mt-7">
        <SettingSection label="Visibility">
          <ToggleRow
            label="Public profile"
            description="Your profile page is visible to logged-out visitors and search engines."
            defaultChecked={publicProfile}
            onCheckedChange={(checked) => { setPublicProfile(checked); savePrivacy({ public_profile: checked }) }}
          />
          <ToggleRow
            label="Appear in follow suggestions"
            description="Let this server suggest you to new signups with matching interests."
            defaultChecked={appearInSuggestions}
            onCheckedChange={(checked) => { setAppearInSuggestions(checked); savePrivacy({ appear_in_suggestions: checked }) }}
          />
          <ToggleRow
            label="Allow remote follows"
            description="Makers on other servers can follow you and see your content in their timelines."
            defaultChecked={allowRemoteFollows}
            onCheckedChange={(checked) => { setAllowRemoteFollows(checked); savePrivacy({ allow_remote_follows: checked }) }}
          />
        </SettingSection>
      </div>
    </div>
  )
}

function SettingsNotifications({ actorHandle, token }: { actorHandle: string; token: string }) {
  const { mutate: updateNotifPrefs } = useUpdateNotificationPrefs()
  const [prefs, setPrefs] = useState({
    follow: true,
    pin: true,
    build: true,
    remix: true,
    mention: true,
    pin_milestones: false,
  })

  function savePrefs(patch: Partial<typeof prefs>) {
    const next = { ...prefs, ...patch }
    setPrefs(next)
    updateNotifPrefs({ username: actorHandle, body: next, token })
  }

  return (
    <div>
      <PageHeader eyebrow="Settings · Notifications" title="Notification preferences" withRule />
      <div className="mt-7">
        <SettingSection label="What to show" hint="No badges manufactured to drive sessions.">
          <ToggleRow
            label="Someone built your design"
            defaultChecked={prefs.build}
            onCheckedChange={(checked) => savePrefs({ build: checked })}
          />
          <ToggleRow
            label="Someone remixed your design"
            defaultChecked={prefs.remix}
            onCheckedChange={(checked) => savePrefs({ remix: checked })}
          />
          <ToggleRow
            label="New follower"
            defaultChecked={prefs.follow}
            onCheckedChange={(checked) => savePrefs({ follow: checked })}
          />
          <ToggleRow
            label="Comment on your model"
            defaultChecked={prefs.pin}
            onCheckedChange={(checked) => savePrefs({ pin: checked })}
          />
          <ToggleRow
            label="Mention"
            defaultChecked={prefs.mention}
            onCheckedChange={(checked) => savePrefs({ mention: checked })}
          />
          <ToggleRow
            label="Pin count milestones"
            description="E.g. when a model reaches 100 pins. We do not make a big deal of this."
            defaultChecked={prefs.pin_milestones}
            onCheckedChange={(checked) => savePrefs({ pin_milestones: checked })}
          />
        </SettingSection>
      </div>
    </div>
  )
}

function SettingsExport({ actorHandle, token }: { actorHandle: string; token: string }) {
  const { mutate: requestExport, isPending: exportPending } = useRequestExport()
  const { data: exportsData } = useListExports(actorHandle)

  const exports: Array<Record<string, unknown>> = (() => {
    const d = exportsData && typeof exportsData === 'object' && 'data' in (exportsData as object)
      ? (exportsData as { data: unknown }).data
      : exportsData
    if (!d || typeof d !== 'object') return []
    const arr = (d as Record<string, unknown>).exports
    return Array.isArray(arr) ? arr as Array<Record<string, unknown>> : []
  })()

  return (
    <div>
      <PageHeader
        eyebrow="Settings · Export"
        title="Export your data"
        withRule
        blurb="Your models, builds, and profile data. Download anytime. No vendor lock-in."
      />
      <div className="mt-7 space-y-4">
        <div className="border border-rule rounded p-6 space-y-3">
          <p className="text-sm text-ink-2">
            Download all your models, builds, follows, and profile data as a ZIP archive.
          </p>
          <Button
            variant="secondary"
            disabled={exportPending}
            onClick={() => requestExport({ username: actorHandle, token })}
          >
            {exportPending ? 'Requesting…' : 'Request export'}
          </Button>
        </div>

        {exports.length > 0 && (
          <div className="border border-rule rounded overflow-hidden">
            <div className="px-4 py-3 border-b border-rule-soft">
              <span className="font-serif text-[15px]">Previous exports</span>
            </div>
            {exports.map((exp, i) => (
              <div key={String(exp.job_id ?? i)} className="px-4 py-3 flex items-center justify-between border-b border-rule-soft last:border-0">
                <span className="font-mono text-xs text-ink-3">{String(exp.created_at ?? '')}</span>
                <span className="font-mono text-xs text-ink">{String(exp.status ?? 'pending')}</span>
                {typeof exp.download_url === 'string' && exp.download_url && (
                  <a href={exp.download_url} className="font-mono text-xs text-steel hover:opacity-70">
                    Download
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function SettingsDanger({ actorHandle, token }: { actorHandle: string; token: string }) {
  const { mutate: deleteAccount, isPending: deleting } = useDeleteActor()
  const [confirmed, setConfirmed] = useState(false)

  return (
    <div>
      <PageHeader eyebrow="Settings · Danger zone" title="Delete account" withRule />
      <div className="mt-7 border border-oxide rounded p-6 space-y-4">
        <p className="text-sm text-ink-2">
          Deleting your account removes your profile and sends delete activities to connected servers.
          Your published models will be removed from this server but may remain cached on others.
        </p>
        {!confirmed ? (
          <Button variant="oxide" onClick={() => setConfirmed(true)}>
            Delete my account
          </Button>
        ) : (
          <div className="space-y-3">
            <p className="text-sm font-medium text-oxide">
              Are you sure? This cannot be undone.
            </p>
            <div className="flex gap-2">
              <Button
                variant="oxide"
                disabled={deleting}
                onClick={() => deleteAccount({ username: actorHandle, body: { confirm: 'delete' }, token })}
              >
                {deleting ? 'Deleting…' : 'Yes, delete my account'}
              </Button>
              <Button variant="secondary" onClick={() => setConfirmed(false)}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
