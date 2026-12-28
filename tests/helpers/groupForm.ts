/** A group form that passes validation, as the client sends it for an existing or new group. */
export const VALID_GROUP_FIELDS: Record<string, string> = {
  membersCount: "4",
  groupGender: "MIXED",
  ageMin: "20",
  ageMax: "28",
  searchGender: "MIXED",
  searchAgeMin: "18",
  searchAgeMax: "35",
  maxDistance: "10",
  publicProfile: "false",
  description: "",
  agreedToTerms: "true",
};

/** Valid fields plus `overrides`; `undefined` leaves a field out. Photos are appended by the caller. */
export function validGroupForm(overrides: Record<string, string | undefined> = {}): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries({ ...VALID_GROUP_FIELDS, ...overrides })) {
    if (value !== undefined) data.append(key, value);
  }
  return data;
}
