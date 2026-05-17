import createClient from 'openapi-fetch';
// Note: schema.d.ts is gitignored and generated at build time.
// The type import below will fail until `npm run generate` is run.
// In CI, generate runs before typecheck.
// import type { paths } from '../generated/schema.js';

export interface BuiltClientOptions {
  baseUrl: string;
  accessToken?: string;
}

export interface BuiltClient {
  baseUrl: string;
  // Extend with specific client types once schema is generated
}

export function createBuiltClient(options: BuiltClientOptions): BuiltClient {
  // The raw client is created here and passed to domain-specific clients.
  // Direct use of the raw client outside sdk/typescript/src/ is a playbook violation.
  const _client = createClient<Record<string, never>>({ baseUrl: options.baseUrl });

  return {
    baseUrl: options.baseUrl,
    // Domain clients will be attached here once schema types are available
  };
}
