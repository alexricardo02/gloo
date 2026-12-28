/**
 * Limits of a group profile. Used by the server validation (lib/groupSchema.ts),
 * the group form, the preferences page and the tests. No server imports.
 */
export const MIN_AGE = 18;
export const MAX_AGE = 50;

export const MIN_MEMBERS = 1;
export const MAX_MEMBERS = 50;

export const MAX_DESCRIPTION_LENGTH = 200;
export const MAX_INSTAGRAM_HANDLES = 10;
export const MAX_GROUP_PHOTOS = 6;

export const MIN_DISTANCE_KM = 1;
export const MAX_DISTANCE_KM = 50;

/** Placeholder values of the "GroupValidation" messages. */
export const GROUP_LIMIT_VALUES = {
  minAge: MIN_AGE,
  maxAge: MAX_AGE,
  minMembers: MIN_MEMBERS,
  maxMembers: MAX_MEMBERS,
  maxDescription: MAX_DESCRIPTION_LENGTH,
  maxHandles: MAX_INSTAGRAM_HANDLES,
  minDistance: MIN_DISTANCE_KM,
  maxDistance: MAX_DISTANCE_KM,
};
