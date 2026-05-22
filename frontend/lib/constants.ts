export const ROUTES = {
  home: '/',
  // Actor URLs use /username (no @ prefix) — @folder syntax conflicts with Next.js parallel routes.
  // The @ is shown in the UI display but not in the URL path.
  actorProfile: (username: string) => `/${username.replace(/^@/, '')}`,
  modelDetail: (username: string, slug: string) => `/${username.replace(/^@/, '')}/${slug}`,
  collectionDetail: (username: string, slug: string) =>
    `/${username.replace(/^@/, '')}/collections/${slug}`,
  collectionsNew: '/collections/new',
  remix: (username: string, slug: string) => `/remix/${username}/${slug}`,
  collections: '/collections',
  search: '/search',
  publish: '/publish',
  settings: '/settings',
  timeline: '/timeline',
  builds: '/builds',
  buildDetail: (modelUsername: string, modelSlug: string, buildId: string) =>
    `/${modelUsername.replace(/^@/, '')}/${modelSlug}/builds/${buildId}`,
  notifications: '/notifications',
  onboarding: '/onboarding',
  signin: '/auth/signin',
  signup: '/auth/signup',
} as const

export const PAGINATION = { defaultPageSize: 20, maxPageSize: 100 } as const

export const MODEL_FORMATS = ['FCStd', 'OpenSCAD', 'CadQuery', 'Build123d', 'KiCad'] as const

export const SPDX_COMMON = [
  'CC-BY-SA-4.0',
  'CC-BY-4.0',
  'MIT',
  'GPL-3.0-only',
  'CERN-OHL-S-2.0',
] as const

export const INSTANCE = {
  domain: process.env.NEXT_PUBLIC_INSTANCE_DOMAIN ?? 'built.club',
  operator: process.env.NEXT_PUBLIC_INSTANCE_OPERATOR ?? '',
} as const
