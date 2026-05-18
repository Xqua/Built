// Wrapper functions for search-related Built API endpoints.
// These functions are the ONLY sanctioned way to call search endpoints.
// Direct openapi-fetch client calls outside this file are a playbook violation.

import { _makeRawClient } from './base.js';

export interface SearchOptions {
  format?: string;
  license?: string;
  instance?: string;
  cursor?: string;
  page_size?: number;
}

// --------------------------------------------------------------------------
// GET /search?q={query}&format=...&license=...
// --------------------------------------------------------------------------
export async function searchModels(
  baseUrl: string,
  query: string | undefined,
  options: SearchOptions = {},
) {
  const client = _makeRawClient({ baseUrl });
  const { data, error } = await client.GET('/search', {
    params: {
      query: {
        q: query ?? undefined,
        format: options.format,
        license: options.license,
        instance: options.instance,
        cursor: options.cursor,
        page_size: options.page_size,
      },
    },
    headers: { Accept: 'application/json' },
    parseAs: 'json',
  });
  return { data: data as Record<string, unknown> | undefined, error };
}
