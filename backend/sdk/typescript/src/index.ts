// @built/client — public API surface.
// Import from here; never import individual client files directly.

export { createBuiltClient } from './clients/base.js';
export type { BuiltClient, BuiltClientOptions } from './clients/base.js';

export {
  getActor,
  getActorJson,
  getActorAP,
  signup,
  login,
  getFollowers,
  getFollowing,
  followActor,
  getOutbox,
  getBuiltList,
} from './clients/actors.js';
export type {
  ActorSignupRequest,
  ActorLoginRequest,
  AuthTokenResponse,
  FollowRequest,
} from './clients/actors.js';

export {
  getModel,
  getModelAP,
  getModelVersion,
  listModelVersions,
  getModelBuilds,
  createModel,
  publishVersion,
  submitBuilt,
  pinModel,
  createRemix,
} from './clients/models.js';
export type {
  ModelVersionREST,
  BuiltActivity,
} from './clients/models.js';

export {
  getWebFinger,
  getNodeInfo,
} from './clients/federation.js';
export type { NodeInfoResponse } from './clients/federation.js';

export { searchModels } from './clients/search.js';
export type { SearchOptions } from './clients/search.js';
