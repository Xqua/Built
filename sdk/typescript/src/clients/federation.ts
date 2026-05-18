// Wrapper functions for federation-related Built API endpoints.
// These functions are the ONLY sanctioned way to call federation endpoints.
// Direct openapi-fetch client calls outside this file are a playbook violation.

import { _makeRawClient } from './base.js';
import type { components } from '../generated/schema.js';

export type NodeInfoResponse = components['schemas']['NodeInfoResponse'];

// --------------------------------------------------------------------------
// GET /.well-known/webfinger?resource={resource}
// --------------------------------------------------------------------------
export async function getWebFinger(baseUrl: string, resource: string) {
  const client = _makeRawClient({ baseUrl });
  const { data, error } = await client.GET('/.well-known/webfinger', {
    params: { query: { resource } },
    headers: { Accept: 'application/jrd+json' },
    parseAs: 'json',
  });
  return { data: data as Record<string, unknown> | undefined, error };
}

// --------------------------------------------------------------------------
// GET /nodeinfo/2.1
// --------------------------------------------------------------------------
export async function getNodeInfo(baseUrl: string) {
  const client = _makeRawClient({ baseUrl });
  const { data, error } = await client.GET('/nodeinfo/2.1', {});
  return { data: data as NodeInfoResponse | undefined, error };
}
