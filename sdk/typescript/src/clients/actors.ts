// Wrapper functions for actor-related Built API endpoints.
// These functions are the ONLY sanctioned way to call actor endpoints.
// Direct openapi-fetch client calls outside this file are a playbook violation.

export interface PersonREST {
  id: string;
  username: string;
  display_name: string;
  bio: string | null;
  follower_count: number;
  following_count: number;
  model_count: number;
  joined_at: string;
}

// TODO: Replace `unknown` with proper schema types after `npm run generate`
export async function getActor(_baseUrl: string, _username: string): Promise<unknown> {
  throw new Error('Not implemented — run npm run generate and wire up openapi-fetch');
}

export async function getActorAP(_baseUrl: string, _username: string): Promise<unknown> {
  throw new Error('Not implemented — run npm run generate and wire up openapi-fetch');
}
