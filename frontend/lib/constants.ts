export const ROUTES = {
  home: '/',
  actorProfile: (username: string) => `/@${username}`,
  modelDetail: (username: string, slug: string) => `/@${username}/${slug}`,
  search: '/search',
  publish: '/publish',
  settings: '/settings',
  timeline: '/timeline',
} as const
