// Wrapper functions for search-related Built API endpoints.
// These functions are the ONLY sanctioned way to call search endpoints.
// Direct openapi-fetch client calls outside this file are a playbook violation.

import { _makeRawClient } from './base.js';

export interface SearchOptions {
  format?: string | string[];
  license?: string | string[];
  instance?: string;
  cursor?: string;
  page_size?: number;
  has_builds?: boolean;
  has_remixes?: boolean;
  parametric?: boolean;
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
        format: options.format === undefined ? undefined : Array.isArray(options.format) ? options.format : [options.format],
        license: options.license === undefined ? undefined : Array.isArray(options.license) ? options.license : [options.license],
        instance: options.instance,
        cursor: options.cursor,
        page_size: options.page_size,
        has_builds: options.has_builds,
        has_remixes: options.has_remixes,
        parametric: options.parametric,
      },
    },
    headers: { Accept: 'application/json' },
    parseAs: 'json',
  });
  return { data: data as Record<string, unknown> | undefined, error };
}
