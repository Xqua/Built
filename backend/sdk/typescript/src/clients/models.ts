// Wrapper functions for model-related Built API endpoints.
// These functions are the ONLY sanctioned way to call model endpoints.
// Direct openapi-fetch client calls outside this file are a playbook violation.

import { _makeRawClient } from './base.js';
import type { components } from '../generated/schema.js';

export type ModelVersionREST = components['schemas']['ModelVersionREST'];
export type BuiltActivity = components['schemas']['BuiltActivity'];
export type Body_create_model = components['schemas']['Body_create_model_users__username__models_post'];
export type Body_create_model_version = components['schemas']['Body_create_model_version_users__username___model_slug__versions_post'];
export type Body_post_remix = components['schemas']['Body_post_remix_users__username___model_slug__remix_post'];

// --------------------------------------------------------------------------
// GET /users/{username}/{model_slug}  — application/json (REST shape)
// --------------------------------------------------------------------------
export async function getModel(
  baseUrl: string,
  username: string,
  slug: string,
  accessToken?: string,
) {
  const client = _makeRawClient({ baseUrl, accessToken });
  const { data, error } = await client.GET('/users/{username}/{model_slug}', {
    params: { path: { username, model_slug: slug } },
    headers: { Accept: 'application/json' },
    parseAs: 'json',
  });
  return { data: data as Record<string, unknown> | undefined, error };
}

// --------------------------------------------------------------------------
// GET /users/{username}/{model_slug}  — application/activity+json
// --------------------------------------------------------------------------
export async function getModelAP(
  baseUrl: string,
  username: string,
  slug: string,
) {
  const client = _makeRawClient({ baseUrl });
  const { data, error } = await client.GET('/users/{username}/{model_slug}', {
    params: { path: { username, model_slug: slug } },
    headers: { Accept: 'application/activity+json' },
    parseAs: 'json',
  });
  return { data: data as Record<string, unknown> | undefined, error };
}

// --------------------------------------------------------------------------
// GET /users/{username}/{model_slug}/v/{version}
// --------------------------------------------------------------------------
export async function getModelVersion(
  baseUrl: string,
  username: string,
  slug: string,
  version: number,
) {
  const client = _makeRawClient({ baseUrl });
  const { data, error } = await client.GET('/users/{username}/{model_slug}/v/{version}', {
    params: { path: { username, model_slug: slug, version } },
    headers: { Accept: 'application/json' },
    parseAs: 'json',
  });
  return { data: data as Record<string, unknown> | undefined, error };
}

// --------------------------------------------------------------------------
// GET /users/{username}/{model_slug}/versions
// --------------------------------------------------------------------------
export async function listModelVersions(
  baseUrl: string,
  username: string,
  slug: string,
) {
  const client = _makeRawClient({ baseUrl });
  const { data, error } = await client.GET('/users/{username}/{model_slug}/versions', {
    params: { path: { username, model_slug: slug } },
    headers: { Accept: 'application/json' },
    parseAs: 'json',
  });
  return { data: data as Record<string, unknown> | undefined, error };
}

// --------------------------------------------------------------------------
// GET /users/{username}/{model_slug}/builds
// --------------------------------------------------------------------------
export async function getModelBuilds(
  baseUrl: string,
  username: string,
  slug: string,
) {
  const client = _makeRawClient({ baseUrl });
  const { data, error } = await client.GET('/users/{username}/{model_slug}/builds', {
    params: { path: { username, model_slug: slug } },
    headers: { Accept: 'application/json' },
    parseAs: 'json',
  });
  return { data: data as Record<string, unknown> | undefined, error };
}

// --------------------------------------------------------------------------
// POST /users/{username}/models  (multipart/form-data)
// --------------------------------------------------------------------------
export async function createModel(
  baseUrl: string,
  username: string,
  formData: Body_create_model,
  accessToken: string,
) {
  const client = _makeRawClient({ baseUrl, accessToken });
  const { data, error } = await client.POST('/users/{username}/models', {
    params: {
      path: { username },
      header: { authorization: `Bearer ${accessToken}` },
    },
    body: formData,
    bodySerializer: (body) => {
      const fd = new FormData();
      const b = body as Record<string, unknown>;
      for (const [key, value] of Object.entries(b)) {
        if (value !== null && value !== undefined) {
          if (key === 'thumbnail' && value instanceof Blob) {
            // Send thumbnail as a named file so the server gets a filename hint.
            fd.append('thumbnail', value, 'thumbnail.png');
          } else if (value instanceof Blob) {
            fd.append(key, value);
          } else {
            fd.append(key, String(value));
          }
        }
      }
      return fd;
    },
  });
  return { data: data as ModelVersionREST | undefined, error };
}

// --------------------------------------------------------------------------
// POST /users/{username}/{model_slug}/versions  (multipart/form-data)
// --------------------------------------------------------------------------
export async function publishVersion(
  baseUrl: string,
  username: string,
  slug: string,
  formData: Body_create_model_version,
  accessToken: string,
) {
  const client = _makeRawClient({ baseUrl, accessToken });
  const { data, error } = await client.POST('/users/{username}/{model_slug}/versions', {
    params: {
      path: { username, model_slug: slug },
      header: { authorization: `Bearer ${accessToken}` },
    },
    body: formData,
    bodySerializer: (body) => {
      const b = body as Body_create_model_version;
      const fd = new FormData();
      // Server expects changelog as a flat Form field (not a nested JSON blob).
      if (b.changelog != null) {
        fd.append('changelog', b.changelog);
      }
      if (b.file !== null && b.file !== undefined) {
        fd.append('file', b.file as unknown as Blob);
      }
      return fd;
    },
  });
  return { data: data as ModelVersionREST | undefined, error };
}

// --------------------------------------------------------------------------
// POST /users/{username}/{model_slug}/built
// --------------------------------------------------------------------------
export async function submitBuilt(
  baseUrl: string,
  username: string,
  slug: string,
  body: BuiltActivity,
  accessToken: string,
) {
  const client = _makeRawClient({ baseUrl, accessToken });
  const { data, error } = await client.POST('/users/{username}/{model_slug}/built', {
    params: {
      path: { username, model_slug: slug },
      header: { authorization: `Bearer ${accessToken}` },
    },
    body,
  });
  return { data: data as Record<string, unknown> | undefined, error };
}

// --------------------------------------------------------------------------
// POST /users/{username}/{model_slug}/pin
// --------------------------------------------------------------------------
export async function pinModel(
  baseUrl: string,
  username: string,
  slug: string,
  accessToken: string,
) {
  const client = _makeRawClient({ baseUrl, accessToken });
  const { data, error } = await client.POST('/users/{username}/{model_slug}/pin', {
    params: {
      path: { username, model_slug: slug },
    },
  });
  return { data: data as Record<string, unknown> | undefined, error };
}

// --------------------------------------------------------------------------
// DELETE /users/{username}/{model_slug}/pin
// --------------------------------------------------------------------------
export async function unpinModel(
  baseUrl: string,
  username: string,
  slug: string,
  accessToken: string,
) {
  const client = _makeRawClient({ baseUrl, accessToken });
  const { data, error } = await client.DELETE('/users/{username}/{model_slug}/pin', {
    params: {
      path: { username, model_slug: slug },
    },
  });
  return { data: data as Record<string, unknown> | undefined, error };
}

// --------------------------------------------------------------------------
// POST /users/{username}/{model_slug}/remix  (multipart/form-data)
// --------------------------------------------------------------------------
export async function createRemix(
  baseUrl: string,
  username: string,
  slug: string,
  formData: Body_post_remix,
  accessToken: string,
) {
  const client = _makeRawClient({ baseUrl, accessToken });
  const { data, error } = await client.POST('/users/{username}/{model_slug}/remix', {
    params: {
      path: { username, model_slug: slug },
    },
    body: formData,
    bodySerializer: (body) => {
      const b = body as Body_post_remix;
      const fd = new FormData();
      // Server expects ModelCreateRequest fields as flat Form fields.
      const req = b as unknown as Record<string, unknown>;
      fd.append('name', String(req.name ?? ''));
      fd.append('description', String(req.description ?? ''));
      fd.append('license', String(req.license ?? 'CC-BY-SA-4.0'));
      fd.append('format', String(req.format ?? 'FCStd'));
      // tags: array → comma-separated string
      if (Array.isArray(req.tags)) {
        fd.append('tags', (req.tags as string[]).join(','));
      } else if (req.tags != null) {
        fd.append('tags', String(req.tags));
      }
      // Remix-specific optional fields (v0.2 wizard).
      if (req.what_changed != null) fd.append('what_changed', String(req.what_changed));
      if (req.hardware_parent != null) fd.append('hardware_parent', String(req.hardware_parent));
      if (req.hardware_fork != null) fd.append('hardware_fork', String(req.hardware_fork));
      if (req.attribution_thanks != null) fd.append('attribution_thanks', String(req.attribution_thanks));
      if (req.visibility != null) fd.append('visibility', String(req.visibility));
      if (b.file !== null && b.file !== undefined) {
        fd.append('file', b.file as unknown as Blob);
      }
      return fd;
    },
  });
  return { data: data as ModelVersionREST | undefined, error };
}
