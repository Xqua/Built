// Wrapper functions for actor-related Built API endpoints.
// These functions are the ONLY sanctioned way to call actor endpoints.
// Direct openapi-fetch client calls outside this file are a playbook violation.

import { _makeRawClient } from './base.js';
import type { components } from '../generated/schema.js';

export type ActorSignupRequest = components['schemas']['ActorSignupRequest'];
export type ActorLoginRequest = components['schemas']['ActorLoginRequest'];
export type AuthTokenResponse = components['schemas']['AuthTokenResponse'];
export type FollowRequest = components['schemas']['FollowRequest'];

// --------------------------------------------------------------------------
// GET /users/{username}  — application/json (REST shape)
// --------------------------------------------------------------------------
export async function getActorJson(username: string, baseUrl = 'https://built.xqua.org', accessToken?: string) {
  const client = _makeRawClient({ baseUrl, accessToken });
  const { data, error } = await client.GET('/users/{username}', {
    params: { path: { username } },
    headers: { Accept: 'application/json' },
    parseAs: 'json',
  });
  return { data: data as Record<string, unknown> | undefined, error };
}

// Alias used in smoke tests (getActorJson is the canonical name from the playbook).
export const getActor = getActorJson;

// --------------------------------------------------------------------------
// GET /users/{username}  — application/activity+json (AP shape)
// --------------------------------------------------------------------------
export async function getActorAP(username: string, baseUrl = 'https://built.xqua.org') {
  const client = _makeRawClient({ baseUrl });
  const { data, error } = await client.GET('/users/{username}', {
    params: { path: { username } },
    headers: { Accept: 'application/activity+json' },
    parseAs: 'json',
  });
  return { data: data as Record<string, unknown> | undefined, error };
}

// --------------------------------------------------------------------------
// POST /auth/signup
// --------------------------------------------------------------------------
export async function signup(baseUrl: string, body: ActorSignupRequest) {
  const client = _makeRawClient({ baseUrl });
  const { data, error } = await client.POST('/auth/signup', { body });
  return {
    data: data as AuthTokenResponse | undefined,
    error,
  };
}

// --------------------------------------------------------------------------
// POST /auth/login
// --------------------------------------------------------------------------
export async function login(baseUrl: string, body: ActorLoginRequest) {
  const client = _makeRawClient({ baseUrl });
  const { data, error } = await client.POST('/auth/login', { body });
  return {
    data: data as AuthTokenResponse | undefined,
    error,
  };
}

// --------------------------------------------------------------------------
// GET /users/{username}/followers
// --------------------------------------------------------------------------
export async function getFollowers(username: string, baseUrl = 'https://built.xqua.org') {
  const client = _makeRawClient({ baseUrl });
  const { data, error } = await client.GET('/users/{username}/followers', {
    params: { path: { username } },
    headers: { Accept: 'application/json' },
    parseAs: 'json',
  });
  return { data: data as Record<string, unknown> | undefined, error };
}

// --------------------------------------------------------------------------
// GET /users/{username}/following
// --------------------------------------------------------------------------
export async function getFollowing(username: string, baseUrl = 'https://built.xqua.org') {
  const client = _makeRawClient({ baseUrl });
  const { data, error } = await client.GET('/users/{username}/following', {
    params: { path: { username } },
    headers: { Accept: 'application/json' },
    parseAs: 'json',
  });
  return { data: data as Record<string, unknown> | undefined, error };
}

// --------------------------------------------------------------------------
// POST /users/{username}/follow
// --------------------------------------------------------------------------
export async function followActor(
  baseUrl: string,
  actorUsername: string,
  targetActorUrl: string,
  accessToken: string,
) {
  const client = _makeRawClient({ baseUrl, accessToken });
  const body: FollowRequest = { target_actor_url: targetActorUrl };
  const { data, error } = await client.POST('/users/{username}/follow', {
    params: {
      path: { username: actorUsername },
      header: { authorization: `Bearer ${accessToken}` },
    },
    body,
  });
  return { data: data as Record<string, unknown> | undefined, error };
}

// --------------------------------------------------------------------------
// GET /users/{username}/outbox
// --------------------------------------------------------------------------
export async function getOutbox(username: string, baseUrl = 'https://built.xqua.org') {
  const client = _makeRawClient({ baseUrl });
  const { data, error } = await client.GET('/users/{username}/outbox', {
    params: { path: { username } },
    headers: { Accept: 'application/json' },
    parseAs: 'json',
  });
  return { data: data as Record<string, unknown> | undefined, error };
}

// --------------------------------------------------------------------------
// GET /users/{username}/built
// --------------------------------------------------------------------------
export async function getBuiltList(username: string, baseUrl = 'https://built.xqua.org') {
  const client = _makeRawClient({ baseUrl });
  const { data, error } = await client.GET('/users/{username}/built', {
    params: { path: { username } },
    headers: { Accept: 'application/json' },
    parseAs: 'json',
  });
  return { data: data as Record<string, unknown> | undefined, error };
}

// --------------------------------------------------------------------------
// GET /users/{username}/pinned
// --------------------------------------------------------------------------
export async function getPinnedList(username: string, baseUrl = 'https://built.xqua.org') {
  const client = _makeRawClient({ baseUrl });
  const { data, error } = await client.GET('/users/{username}/pinned', {
    params: { path: { username } },
    headers: { Accept: 'application/json' },
    parseAs: 'json',
  });
  return { data: data as Record<string, unknown> | undefined, error };
}

// --------------------------------------------------------------------------
// POST /users/{username}/notes  — create a standalone Note (status post)
// --------------------------------------------------------------------------
export async function createNote(
  baseUrl: string,
  accessToken: string,
  username: string,
  content: string,
) {
  const client = _makeRawClient({ baseUrl, accessToken });
  const { data, error } = await client.POST('/users/{username}/notes', {
    params: { path: { username } },
    body: { content },
    headers: { Accept: 'application/json' },
    parseAs: 'json',
  });
  return { data: data as Record<string, unknown> | undefined, error };
}
