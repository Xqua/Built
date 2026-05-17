// Wrapper functions for model-related Built API endpoints.
// These functions are the ONLY sanctioned way to call model endpoints.
// Direct openapi-fetch client calls outside this file are a playbook violation.

// TODO: Replace `unknown` with proper schema types after `npm run generate`

export async function getModel(_baseUrl: string, _username: string, _modelSlug: string): Promise<unknown> {
  throw new Error('Not implemented — run npm run generate and wire up openapi-fetch');
}

export async function getModelAP(_baseUrl: string, _username: string, _modelSlug: string): Promise<unknown> {
  throw new Error('Not implemented — run npm run generate and wire up openapi-fetch');
}

export async function getModelVersion(
  _baseUrl: string,
  _username: string,
  _modelSlug: string,
  _versionId: string,
): Promise<unknown> {
  throw new Error('Not implemented — run npm run generate and wire up openapi-fetch');
}

export async function createModel(
  _baseUrl: string,
  _username: string,
  _body: Record<string, unknown>,
): Promise<unknown> {
  throw new Error('Not implemented — run npm run generate and wire up openapi-fetch');
}

export async function publishVersion(
  _baseUrl: string,
  _username: string,
  _modelSlug: string,
  _body: Record<string, unknown>,
): Promise<unknown> {
  throw new Error('Not implemented — run npm run generate and wire up openapi-fetch');
}

export async function submitBuilt(
  _baseUrl: string,
  _username: string,
  _modelSlug: string,
  _versionId: string,
  _body: Record<string, unknown>,
): Promise<unknown> {
  throw new Error('Not implemented — run npm run generate and wire up openapi-fetch');
}

export async function pinModel(
  _baseUrl: string,
  _username: string,
  _modelSlug: string,
): Promise<unknown> {
  throw new Error('Not implemented — run npm run generate and wire up openapi-fetch');
}

export async function createRemix(
  _baseUrl: string,
  _username: string,
  _modelSlug: string,
  _body: Record<string, unknown>,
): Promise<unknown> {
  throw new Error('Not implemented — run npm run generate and wire up openapi-fetch');
}
