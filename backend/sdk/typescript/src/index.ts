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
  getPinnedList,
  createNote,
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
  unpinModel,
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

export {
  getBuildsRecent,
  getSuggestionsFollow,
  getTagsTrending,
} from './clients/feeds.js';
export type {
  BuildsRecentOptions,
  FollowSuggestionsOptions,
  TrendingTagsOptions,
} from './clients/feeds.js';

export {
  getTimelineHome,
  getTimelineLocal,
  getTimelineFederated,
} from './clients/timelines.js';
export type { TimelinePaginationOptions } from './clients/timelines.js';

export {
  getNotifications,
  markNotificationsRead,
} from './clients/notifications.js';
export type {
  NotificationsOptions,
  MarkReadRequest,
} from './clients/notifications.js';

export {
  getActorSettings,
  updateActorProfile,
  updateActorPrivacy,
  updateActorNotificationPrefs,
  requestExport,
  listExports,
  getExportStatus,
  deleteActor,
} from './clients/settings.js';
export type {
  UpdateProfileRequest,
  PrivacySettings,
  NotificationPrefs,
  DeleteAccountRequest,
  ExportJobResponse,
  ActorSettings,
} from './clients/settings.js';

export {
  getModelLineage,
  getModelComments,
  postModelComment,
  postObjectComment,
  getModelFiles,
  completeOnboarding,
} from './clients/content.js';
export type {
  CreateCommentRequest,
  OnboardingRequest,
  ModelCommentsOptions,
} from './clients/content.js';

export {
  listActorCollections,
  getCollection,
  createCollection,
  addItemToCollection,
  removeItemFromCollection,
} from './clients/collections.js';
export type {
  CollectionCreateRequest,
  CollectionAddItemRequest,
} from './clients/collections.js';

export {
  likeModel,
  unlikeModel,
  bookmarkModel,
  unbookmarkModel,
  boostModel,
  getModelReplies,
  getModerationLog,
} from './clients/social.js';
