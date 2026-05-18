# 11 — Review Checklist

*Applied by the review sub-agent to every code round. Work against the diff only — do not re-read passing files. Answer each item yes/no. Any HIGH or CRITICAL finding blocks acceptance.*

---

## How to use this checklist

1. Obtain the diff for the round (`git diff main...HEAD` or equivalent).
2. Work through every item below in order.
3. For each item: search the changed lines for the forbidden pattern. If found, record a finding with severity, file, line, and the offending text.
4. When all items are checked, produce a findings summary. No HIGH or CRITICAL findings may remain open for work to be accepted.
5. LOW findings are advisory; record them but do not block.

Cite this file as `11-review-checklist.md § <Category> / <Item ID>` in findings.

---

## ARCH — Architecture

### ARCH-1: SDK import outside `lib/sdk.ts`
**Check:** Any changed file outside `lib/sdk.ts` containing `import ... from '@built/client'`.
**Pass:** No changed file outside `lib/sdk.ts` imports from `@built/client`.
**Severity:** CRITICAL

### ARCH-2: Direct backend fetch in client code
**Check:** Changed files for `fetch(` targeting backend API paths or `NEXT_PUBLIC_BUILT_API_URL`. Includes template literals containing that env var and string literals matching `/api/`.
**Pass:** No changed file calls `fetch(` against backend API paths directly. All API access goes through the SDK wrapper in `lib/sdk.ts`.
**Severity:** CRITICAL

### ARCH-3: Business logic in page files
**Check:** Changed files under `app/*/page.tsx` for: conditionals and calculations that encode domain rules, direct service/SDK calls in the component body (outside of a top-level `async` data fetch), or any code that is not data fetching or JSX.
**Pass:** Every changed `page.tsx` contains only data fetching and JSX. All domain logic lives in hooks, utilities, or server actions.
**Severity:** HIGH

### ARCH-4: `"use client"` without justification comment
**Check:** Changed files that add `"use client"` where the directive is not accompanied by a comment citing which condition from `06-server-vs-client.md` applies (e.g. `// uses browser event listeners`, `// requires useState`).
**Pass:** Every new `"use client"` directive in changed files has an inline comment explaining the requirement.
**Severity:** HIGH

### ARCH-5: Compound primitive used inline instead of extracted
**Check:** Changed files under `app/` or `components/` (excluding `components/ui/`) for raw `<Dialog`, `<Card`, `<Sheet`, `<AlertDialog`, `<Drawer`, `<Popover`, `<DropdownMenu`, `<Select`, `<Tabs`, or `<Accordion` tags used inline.
**Pass:** No compound shadcn primitive is composed inline. Each is extracted to `components/[type]/[feature]/name.tsx` following the componentization convention.
**Severity:** HIGH

### ARCH-6: New `components/ui/` primitive without all five gates
**Check:** Any new file added under `components/ui/` in the diff. For each, verify all five gates pass: (1) not already in shadcn, (2) not composable from existing primitives, (3) behaviorally novel (not just visually different), (4) truly domain-agnostic (no feature vocabulary in name/props), (5) used or planned for 3+ unrelated feature areas.
**Pass:** Every new `components/ui/` file in the diff satisfies all five gates: (1) not already in shadcn, (2) not composable from existing primitives, (3) behaviorally novel (not just visually different), (4) zero Built domain vocabulary in name or props, (5) used or planned for 3+ unrelated feature areas.
**Severity:** HIGH

### ARCH-7: Upward import from `components/` into `app/`
**Check:** Changed files under `components/` for any `import` statement referencing a path under `app/`.
**Pass:** No changed file under `components/` imports from `app/`.
**Severity:** HIGH

### ARCH-8: Interactive route missing `client.tsx` companion
**Check:** Changed or new `app/*/page.tsx` files that contain `"use client"`, or interactive route directories that have no `client.tsx` companion file alongside the `page.tsx`.
**Pass:** Every interactive route uses a `page.tsx` (server component, no `"use client"`) paired with a `client.tsx` companion that carries the `"use client"` directive and all client-side logic.
**Severity:** HIGH

---

## DATA — Data fetching

### DATA-1: `useEffect` used for data fetching
**Check:** Changed files for `useEffect` whose callback body contains a fetch, SDK call, or `async function` that loads data — with no TanStack `useQuery` present in the same component for the same data.
**Pass:** No changed component fetches data inside `useEffect`. All data fetching uses `useQuery` from TanStack Query.
**Severity:** CRITICAL

### DATA-2: SDK call outside a `queryFn`
**Check:** Changed client component files (files with `"use client"`) for SDK function calls at the component body level (i.e. outside a `queryFn:` argument or a mutation handler).
**Pass:** Every SDK call in a changed client component appears inside a `queryFn`, `mutationFn`, or event handler — never at the component body level.
**Severity:** CRITICAL

### DATA-3: Mutation `onSuccess` missing `invalidateQueries`
**Check:** Changed files containing `useMutation` for `onSuccess` callbacks that do not call `queryClient.invalidateQueries` on all query keys affected by the mutation.
**Pass:** Every `onSuccess` in a changed mutation hook calls `queryClient.invalidateQueries` on every affected key.
**Severity:** HIGH

### DATA-4: `initial*` prop wrapped in `useState` without sync effect
**Check:** Changed client components that accept an `initial*` prop (e.g. `initialItems`, `initialData`) and pass it directly to `useState(initialProp)` without a corresponding `useEffect(() => { setState(initialProp) }, [initialProp])`.
**Pass:** Every `useState(initialProp)` in a changed file is accompanied by a sync `useEffect([initialProp])` to stay in sync with server-side refreshes.
**Severity:** HIGH

### DATA-5: Dialog data fetched in `onOpenChange`
**Check:** Changed dialog component files for data-fetching logic (fetch calls, SDK calls, state-setting) inside `onOpenChange` handlers.
**Pass:** All dialog data fetching in changed files uses `useEffect([open])`. The `onOpenChange` prop only propagates close events to the parent.
**Severity:** HIGH

### DATA-6: Query keys inlined at call site
**Check:** Changed hook files for `queryKey:` arrays defined inline inside `useQuery` or `useInfiniteQuery` calls instead of referencing a named `*Keys` constant object defined at the top of the hook file.
**Pass:** All query keys in changed hook files are defined in a `*Keys` const object and referenced by name at the call site.
**Severity:** LOW

### DATA-7: SDK error swallowed in `queryFn` or server component
**Check:** Changed files for a `try/catch` block inside a `queryFn` or server component that catches an SDK error and returns `null`, `undefined`, or any fallback value instead of letting the error propagate.
**Pass:** SDK errors are never silently swallowed. They either propagate to TanStack Query's `isError`, are mapped to `AppError` at the `lib/` boundary, or are re-thrown.
**Severity:** HIGH

---

## UI — User interface

### UI-1: Async component missing all three state branches
**Check:** Changed components that call `useQuery` or otherwise fetch async data, looking for any missing explicit `if` block among: loading (skeleton), empty (with CTA), and error (with retry). All three must be present as separate `if` blocks in that order before the happy-path render.
**Pass:** Every changed async component has all three explicit branches: loading skeleton, empty state with CTA, error state with retry.
**Severity:** HIGH

### UI-2: Skeleton does not mirror content shape
**Check:** Changed loading states for generic `<Loader2 className="animate-spin" />` or `<Spinner />` in a content area, or `<Skeleton />` blocks that bear no structural resemblance to the loaded content shape (e.g. a single bar where a card grid is expected).
**Pass:** Every loading skeleton in changed files mirrors the shape of the content it replaces (list of cards → skeleton cards, detail header → skeleton header).
**Severity:** HIGH

### UI-3: Error state missing retry action
**Check:** Changed error state JSX for the absence of a retry button or link that calls `refetch` (from the TanStack `useQuery` return value) passed as the `onRetry` prop.
**Pass:** Every error state in changed files includes a retry action wired to `refetch`.
**Severity:** HIGH

### UI-4: `<img>` used for content images
**Check:** Changed JSX files for `<img ` tags used to render content images (not in SVG or email templates).
**Pass:** No changed file uses `<img>` for content images. All content images use `next/image`.
**Severity:** HIGH

### UI-5: `next/image` missing size constraints
**Check:** Changed files using `<Image` (from `next/image`) for instances that lack both `width` + `height` props and the `fill` prop with a sized parent container.
**Pass:** Every `<Image>` in changed files has either explicit `width` + `height` or `fill` with a sized parent.
**Severity:** HIGH

### UI-6: Custom color without `dark:` variant
**Check:** Changed JSX/TSX files for inline Tailwind color classes (e.g. `text-slate-700`, `bg-zinc-100`) that have no corresponding `dark:` variant and are not referencing a CSS custom property from the design token set.
**Pass:** Every custom color in changed files either has a `dark:` counterpart or uses a CSS custom property that handles dark mode centrally.
**Severity:** LOW

---

## FORM — Forms

### FORM-1: Form not using react-hook-form + Zod + shadcn `Form`
**Check:** Changed files under `components/forms/` or any JSX with `<form` for: `useState` per field (e.g. `const [name, setName] = useState("")`), manual validation in the submit handler (`if (!name) { setError(...) }`), or absence of `useForm` from react-hook-form.
**Pass:** Every form in changed files uses `useForm` with `zodResolver`, a co-located Zod schema, and the shadcn `Form` wrapper.
**Severity:** CRITICAL

### FORM-2: Zod schema imported from another file
**Check:** Changed form component files for `import ... from` statements that import a Zod schema (any `z.object(` or `z.infer` type) from a path outside the current file.
**Pass:** Every Zod schema used in a changed form component is defined in the same file, not imported.
**Severity:** HIGH

### FORM-3: Separate `useState<boolean>` for form loading state
**Check:** Changed form component files for `useState<boolean>` or `useState(false)` variables used to track submission loading state alongside a `useForm` call.
**Pass:** No changed form component uses a separate boolean `useState` for loading. All loading state comes from `form.formState.isSubmitting`.
**Severity:** HIGH

### FORM-4: Field missing required shadcn wrapper chain
**Check:** Changed form component files for any `<Input>`, `<Textarea>`, `<Select>`, or other form control that is not nested inside the full `FormField` → `FormItem` → `FormLabel` + `FormControl` + `FormMessage` chain.
**Pass:** Every form field in changed files uses the complete `FormField` → `FormItem` → `FormLabel` + `FormControl` + `FormMessage` structure.
**Severity:** HIGH

### FORM-5: Form component calls SDK directly
**Check:** Changed form component files for direct SDK calls or `fetch(` inside the form's `handleSubmit` or `onSubmit` callback.
**Pass:** No changed form component calls the SDK or any API directly. The form component receives and calls `onSubmit: (data: T) => Promise<void>` only. All API logic lives in the parent dialog or page.
**Severity:** HIGH

---

## SEO — Search engine optimization

### SEO-1: New page missing metadata export
**Check:** Any new `page.tsx` in the diff that lacks either a `generateMetadata` function export or a static `metadata` object export containing `title`, `description`, and `openGraph` fields.
**Pass:** Every new `page.tsx` in the diff exports `metadata` or `generateMetadata` with at least `title`, `description`, and `openGraph`.
**Severity:** HIGH

### SEO-2: Model page missing JSON-LD
**Check:** New or changed model detail `page.tsx` files for the absence of a `<script type="application/ld+json">` tag containing a schema.org/3DModel structured data block.
**Pass:** Every model detail page in the diff includes a `<script type="application/ld+json">` with schema.org/3DModel JSON-LD.
**Severity:** HIGH

### SEO-3: Public page missing `og:image`
**Check:** New or changed public-facing `page.tsx` files (no auth guard) for the absence of `openGraph.images` in the metadata export.
**Pass:** Every public-facing changed page has `og:image` declared in its metadata.
**Severity:** HIGH

### SEO-4: Auth-required page missing `robots: { index: false }`
**Check:** New or changed `page.tsx` files behind an auth guard (e.g. inside a `(dashboard)` or `(auth)` route group) for the absence of `robots: { index: false }` in the metadata export.
**Pass:** Every auth-required page in the diff includes `robots: { index: false }` in its metadata.
**Severity:** LOW

---

## A11Y — Accessibility

### A11Y-1: Interactive element missing accessible label
**Check:** Changed JSX for `<button>`, `<a>`, or `<input>` elements that have no visible text content, no `aria-label`, and no `aria-labelledby`.
**Pass:** Every interactive element in changed files has a visible text label, `aria-label`, or `aria-labelledby`.
**Severity:** HIGH

### A11Y-2: Icon-only button missing `aria-label`
**Check:** Changed JSX for `<Button>` or `<button>` elements whose only child is an icon component (e.g. from lucide-react) with no sibling text node and no `aria-label` prop.
**Pass:** Every icon-only button in changed files has an `aria-label` that describes the action.
**Severity:** HIGH

### A11Y-3: Focus outline suppressed without `focus-visible` replacement
**Check:** Changed CSS or Tailwind classes for `outline-none` or `outline-0` (or the CSS properties `outline: none` / `outline: 0`) without a `focus-visible:` variant or a `focus-visible` CSS selector that restores a visible focus indicator.
**Pass:** No changed file removes the focus outline without replacing it with a `focus-visible` alternative.
**Severity:** HIGH

### A11Y-4: Color as sole indicator of meaning
**Check:** Changed UI components for cases where color alone distinguishes states, categories, or actions — with no accompanying text label, icon, or shape difference.
**Pass:** Every meaning-bearing color in changed files is accompanied by at least one non-color indicator (text, icon, or shape).
**Severity:** LOW

---

## TEST — Testing

### TEST-1: New page missing Playwright E2E happy-path test
**Check:** Any new `app/*/page.tsx` in the diff for a corresponding new or updated Playwright test file covering the happy path (page loads, primary content renders, primary CTA works).
**Pass:** Every new page in the diff has at least one Playwright E2E test covering the happy path.
**Severity:** HIGH

### TEST-2: New feature component missing RTL smoke test
**Check:** Any new file under `components/[type]/[feature]/` in the diff for a corresponding new or updated React Testing Library test file verifying that the component renders without throwing.
**Pass:** Every new feature component in the diff has at least one RTL smoke test.
**Severity:** HIGH

### TEST-3: New mutation hook missing `invalidateQueries` test
**Check:** Any new `useMutation` hook in the diff for a corresponding test that asserts `queryClient.invalidateQueries` is called with the correct keys on `onSuccess`.
**Pass:** Every new mutation hook in the diff has a test verifying cache invalidation fires on success.
**Severity:** HIGH

### TEST-4: New async component missing three-state tests
**Check:** Any new component using `useQuery` in the diff for corresponding tests covering the loading, empty, and error branches.
**Pass:** Every new async component in the diff has tests for all three states: loading skeleton renders, empty state renders with CTA, error state renders with retry.
**Severity:** HIGH

---

## COPY — Content vocabulary

### COPY-1: "upload" used as primary CTA
**Check:** Changed JSX and string literals for button labels, page headings, or link text that use the word "upload" as the primary call to action for publishing a model.
**Pass:** No changed file uses "upload" as the primary CTA. The correct term is "publish".
**Severity:** HIGH

### COPY-2: Build count phrased incorrectly
**Check:** Changed JSX and string literals for build count display text that is not phrased as "X people have built this".
**Pass:** Every build count in changed files uses exactly "X people have built this". The standalone noun phrase "X builds" is forbidden in UI copy per `00-meta.md`.
**Severity:** HIGH

### COPY-3: Forbidden federation/protocol vocabulary in user-visible text
**Check:** Changed JSX, string literals, and i18n translation files for any of: "federation", "ActivityPub", "IPFS", "instance", "inbox", "outbox".
**Pass:** None of the forbidden terms appear in any user-visible string in changed files.
**Severity:** CRITICAL

### COPY-4: `user` used where `actor` is the correct domain term
**Check:** Changed TypeScript files for variable names, parameter names, or type aliases named `user`, `currentUser`, `loggedInUser`, or `authUser` in contexts where the domain model is an `Actor`.
**Pass:** No new code in changed files introduces `user` as a variable name in a domain context where `actor` is the correct term.
**Severity:** LOW

---

## Findings format

Each finding must include:

| Field | Content |
|---|---|
| ID | Checklist item (e.g. `ARCH-1`) |
| Severity | CRITICAL / HIGH / LOW |
| File | Absolute path to the file |
| Line(s) | Line number(s) from the diff |
| Excerpt | The offending line(s), verbatim |
| Resolution | What must change for this finding to be cleared |

A round passes when zero CRITICAL and zero HIGH findings remain open.

---

## Findings table (per round)

| ID | Severity | Status | Note |
|---|---|---|---|
| ARCH-1 | CRITICAL | — | |
| ARCH-2 | CRITICAL | — | |
| ARCH-3 | HIGH | — | |
| ARCH-4 | HIGH | — | |
| ARCH-5 | HIGH | — | |
| ARCH-6 | HIGH | — | |
| ARCH-7 | HIGH | — | |
| ARCH-8 | HIGH | — | |
| DATA-1 | CRITICAL | — | |
| DATA-2 | CRITICAL | — | |
| DATA-3 | HIGH | — | |
| DATA-4 | HIGH | — | |
| DATA-5 | HIGH | — | |
| DATA-6 | LOW | — | |
| DATA-7 | HIGH | — | |
| UI-1 | HIGH | — | |
| UI-2 | HIGH | — | |
| UI-3 | HIGH | — | |
| UI-4 | HIGH | — | |
| UI-5 | HIGH | — | |
| UI-6 | LOW | — | |
| FORM-1 | CRITICAL | — | |
| FORM-2 | HIGH | — | |
| FORM-3 | HIGH | — | |
| FORM-4 | HIGH | — | |
| FORM-5 | HIGH | — | |
| SEO-1 | HIGH | — | |
| SEO-2 | HIGH | — | |
| SEO-3 | HIGH | — | |
| SEO-4 | LOW | — | |
| A11Y-1 | HIGH | — | |
| A11Y-2 | HIGH | — | |
| A11Y-3 | HIGH | — | |
| A11Y-4 | LOW | — | |
| TEST-1 | HIGH | — | |
| TEST-2 | HIGH | — | |
| TEST-3 | HIGH | — | |
| TEST-4 | HIGH | — | |
| COPY-1 | HIGH | — | |
| COPY-2 | HIGH | — | |
| COPY-3 | CRITICAL | — | |
| COPY-4 | LOW | — | |
