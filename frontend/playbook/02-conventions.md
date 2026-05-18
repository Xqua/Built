# 02 — Conventions

## 1. Component Naming

Pattern: `[PrimitiveSingular][FeaturePascalCase][ActionPascalCase]`

The primitive is the root shadcn primitive being wrapped, singular PascalCase. The
feature is the domain area. The action is the specific variant or operation.

| Component name | File path |
|---|---|
| `CardModelSummary` | `components/cards/models/summary.tsx` |
| `DialogActorFollow` | `components/dialogs/actors/follow.tsx` |
| `FormModelPublish` | `components/forms/models/publish.tsx` |
| `SheetSearchFilters` | `components/sheets/search/filters.tsx` |
| `AlertModelDeleteConfirm` | `components/alerts/models/delete-confirm.tsx` |
| `TabsActorProfile` | `components/tabs/actors/profile.tsx` |

No inline `<Dialog>`, `<Card>`, `<Sheet>`, `<AlertDialog>`, `<Drawer>`,
`<Popover>`, `<DropdownMenu>`, `<Select>`, `<Tooltip>`, `<HoverCard>`, `<Tabs>`,
or `<Accordion>` in page files or other feature components. Every compound
primitive usage is wrapped in a named component.

**Correct:**
```tsx
<DialogActorFollow open={open} onOpenChange={setOpen} actor={actor} />
```

**Forbidden:**
```tsx
<Dialog open={open} onOpenChange={setOpen}>
  <DialogContent>...</DialogContent>
</Dialog>
```

---

## 2. Hook Naming

Pattern: `use[Action?][Domain][Detail?]`

**Read hooks** — no action prefix:

| Hook | Signature |
|---|---|
| `useModels` | `useModels()` |
| `useModel` | `useModel(slug: string)` |
| `useActor` | `useActor(username: string)` |
| `useModelVersions` | `useModelVersions(username: string, slug: string)` |
| `useTimeline` | `useTimeline()` |
| `useSearch` | `useSearch(query: string)` |

**Mutation hooks** — action prefix:

| Hook | Operation |
|---|---|
| `usePublishModel` | Create a new model |
| `usePinModel` | Pin/unpin a model |
| `useBuiltModel` | Record a build activity |
| `useFollowActor` | Follow/unfollow an actor |
| `useRemixModel` | Create a remix |

Hook files live in `lib/queries/[domain].ts`. They are the only client-side
data-fetching layer — no `useEffect` + `fetch` anywhere in components.

---

## 3. File Naming

- All files: kebab-case (`model-summary.tsx`, `use-model-versions.ts`)
- Named exports everywhere
- Default export exception: Next.js required files only — `page.tsx`,
  `layout.tsx`, `error.tsx`, `not-found.tsx`, `loading.tsx`

---

## 4. Constants (`lib/constants.ts`)

All routes, pagination limits, and domain enum values used in more than one file
live in `lib/constants.ts`. Never define them inline in JSX or in a component
file.

```typescript
export const ROUTES = {
  home: '/',
  actorProfile: (username: string) => `/@${username}`,
  modelDetail: (username: string, slug: string) => `/@${username}/${slug}`,
  modelVersion: (u: string, s: string, v: number) => `/@${u}/${s}/v/${v}`,
  search: '/search',
  publish: '/publish',
  settings: '/settings',
  timeline: '/timeline',
} as const

export const PAGINATION = { defaultPageSize: 20, maxPageSize: 100 } as const
export const MODEL_FORMATS = ['FCStd', 'OpenSCAD', 'CadQuery', 'Build123d', 'KiCad'] as const
export const SPDX_COMMON = ['CC-BY-SA-4.0', 'CC-BY-4.0', 'MIT', 'GPL-3.0-only', 'CERN-OHL-S-2.0'] as const
```

Magic numbers (timeouts, poll intervals, file size limits) get a named constant
wherever they appear. If the meaning is not self-evident, it needs a name.

---

## 5. Copy Vocabulary (`lib/copy.ts`)

No hardcoded strings in JSX. Every user-visible string comes from `lib/copy.ts`.

```typescript
export const copy = {
  common: {
    save: 'Save',
    cancel: 'Cancel',
    loading: 'Loading…',
    tryAgain: 'Try again',
    delete: 'Delete',
  },
  models: {
    publish: 'Publish model',
    buildCount: (n: number) => `${n} ${n === 1 ? 'person has' : 'people have'} built this`,
    remixCount: (n: number) => `${n} ${n === 1 ? 'remix' : 'remixes'}`,
  },
  actors: {
    follow: 'Follow',
    following: 'Following',
    unfollow: 'Unfollow',
  },
  nav: {
    signIn: 'Sign in',
    signOut: 'Sign out',
    publish: 'Publish',
  },
} as const
```

Copy strings must use the locked domain vocabulary from `00-meta.md`: `publish`,
`remix`, `build`, `pin`, `actor`, `model`. Never `upload`, `fork`, `user` in
any user-facing string.

---

## 6. TypeScript Conventions

- `strict: true` in `tsconfig.json`. No `any`. No `as any`.
- API response shapes come from `@built/client` via `lib/types/`. Never
  hand-write API response types — import from the SDK.
- `interface` for object shapes (props, domain objects). `type` for unions and
  intersections.
- Form data types are always `z.infer<typeof schema>` — never hand-written.
- Props inline for fewer than 4 props; `interface Props` for 4 or more.

```tsx
// ✅ fewer than 4 props — inline
export function CardModelSummary({ model, onPin }: { model: Model; onPin: () => void }) {}

// ✅ 4 or more props — interface
interface Props {
  model: Model
  onPin: () => void
  onRemix: () => void
  showLineage: boolean
}
export function CardModelDetail({ model, onPin, onRemix, showLineage }: Props) {}
```

**Import order** (enforced by ESLint):
1. Node builtins
2. Third-party packages
3. `@/lib/`
4. `@/components/`
5. Relative imports

---

## 7. Domain Vocabulary in Code

These terms are fixed in variable names, function names, and type names. Treat
them the same as the user-facing copy vocabulary.

| Use | Never use |
|---|---|
| `actor` | `user`, `account`, `member` |
| `model` | `file`, `asset`, `thing` |
| `modelVersion` | `version`, `release` |
| `buildActivity` | `build`, `fabrication` |
| `pinActivity` | `pin`, `save`, `star` |
| `remixActivity` | `remix`, `fork` |

Examples: `useActor`, `CardModelSummary`, `buildActivity.actorId`,
`pinActivity.modelSlug`. A variable named `user` or `file` in a Built component
is a playbook violation.
