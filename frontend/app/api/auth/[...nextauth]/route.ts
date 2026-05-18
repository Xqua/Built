// NextAuth v5 route handler — re-exports GET and POST from root auth.ts handlers.
// The v5 pattern: `handlers` contains { GET, POST } already shaped as route handler functions.
import { handlers } from '@/auth'

export const GET = handlers.GET
export const POST = handlers.POST
