// Wrapper functions for federation-related Built API endpoints.
// These functions are the ONLY sanctioned way to call federation endpoints.
// Direct openapi-fetch client calls outside this file are a playbook violation.

// TODO: Replace `unknown` with proper schema types after `npm run generate`

export async function followActor(_baseUrl: string, _actorIri: string): Promise<unknown> {
  throw new Error('Not implemented — run npm run generate and wire up openapi-fetch');
}

export async function getWebFinger(_baseUrl: string, _resource: string): Promise<unknown> {
  throw new Error('Not implemented — run npm run generate and wire up openapi-fetch');
}

export async function getNodeInfo(_baseUrl: string): Promise<unknown> {
  throw new Error('Not implemented — run npm run generate and wire up openapi-fetch');
}
