// Wrapper functions for search-related Built API endpoints.
// These functions are the ONLY sanctioned way to call search endpoints.
// Direct openapi-fetch client calls outside this file are a playbook violation.

// TODO: Replace `unknown` with proper schema types after `npm run generate`

export async function searchModels(_baseUrl: string, _query: string): Promise<unknown> {
  throw new Error('Not implemented — run npm run generate and wire up openapi-fetch');
}
