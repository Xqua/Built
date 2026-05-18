export const ROUTES = {
  home: '/',
  // Actor URLs use /username (no @ prefix) — @folder syntax conflicts with Next.js parallel routes.
  // The @ is shown in the UI display but not in the URL path.
  actorProfile: (username: string) => `/${username.replace(/^@/, '')}`,
  modelDetail: (username: string, slug: string) => `/${username.replace(/^@/, '')}/${slug}`,
  remix: (username: string, slug: string) => `/remix/${username}/${slug}`,
  search: '/search',
  publish: '/publish',
  settings: '/settings',
  timeline: '/timeline',
  signin: '/auth/signin',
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
