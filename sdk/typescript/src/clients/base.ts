// Internal base client factory.
// The raw openapi-fetch client is NOT exported — domain modules receive it via
// the internal _makeRawClient helper. Callers outside sdk/typescript/src/ must
// never import createClient from openapi-fetch directly (playbook violation).

import createClient from 'openapi-fetch';
import type { paths } from '../generated/schema.js';

export interface BuiltClientOptions {
  baseUrl: string;
  accessToken?: string;
}

export interface BuiltClient {
  baseUrl: string;
  accessToken?: string;
}

// Internal helper used by domain modules. NOT part of the public API.
export function _makeRawClient(options: BuiltClientOptions) {
  return createClient<paths>({
    baseUrl: options.baseUrl,
    headers: options.accessToken
      ? { Authorization: `Bearer ${options.accessToken}` }
      : {},
  });
}

export function createBuiltClient(options: BuiltClientOptions): BuiltClient {
  // Validate that the raw client can be created (type-checks the schema).
  // The raw client itself is not exposed; callers use domain functions.
  _makeRawClient(options);

  return {
    baseUrl: options.baseUrl,
    accessToken: options.accessToken,
  };
}
