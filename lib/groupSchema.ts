import { Gender } from "@prisma/client";
import { z } from "zod";
import { parseCoarseLocation } from "@/lib/geo";
import {
  MAX_AGE,
  MAX_DESCRIPTION_LENGTH,
  MAX_DISTANCE_KM,
  MAX_INSTAGRAM_HANDLES,
  MAX_MEMBERS,
  MIN_AGE,
  MIN_DISTANCE_KM,
  MIN_MEMBERS,
} from "@/lib/groupLimits";

/**
 * Server-side validation of the group form. Nothing falls back to a default.
 * Every error message is a key of the "GroupValidation" message namespace.
 */

/** A whole decimal number sent as a string, within min..max. */
function wholeNumber(min: number, max: number, key: string) {
  return z
    .string({ error: key })
    .regex(/^\d+$/, key)
    .transform(Number)
    .pipe(z.number({ error: key }).min(min, key).max(max, key));
}

const gender = (key: string) => z.enum(Gender, { error: key });

// Letters, digits, "." and "_"; no dot at either end, no two dots in a row.
const INSTAGRAM_HANDLE = /^(?!\.)(?!.*\.\.)(?!.*\.$)[A-Za-z0-9._]{1,30}$/;

const searchShape = {
  searchGender: gender("searchGenderInvalid"),
  searchAgeMin: wholeNumber(MIN_AGE, MAX_AGE, "searchAgeInvalid"),
  searchAgeMax: wholeNumber(MIN_AGE, MAX_AGE, "searchAgeInvalid"),
  maxDistance: wholeNumber(MIN_DISTANCE_KM, MAX_DISTANCE_KM, "distanceInvalid"),
};

const groupShape = {
  membersCount: wholeNumber(MIN_MEMBERS, MAX_MEMBERS, "membersInvalid"),
  groupGender: gender("groupGenderInvalid"),
  ageMin: wholeNumber(MIN_AGE, MAX_AGE, "ageInvalid"),
  ageMax: wholeNumber(MIN_AGE, MAX_AGE, "ageInvalid"),
  ...searchShape,
  publicProfile: z.enum(["true", "false"], { error: "visibilityInvalid" }).transform((v) => v === "true"),
  description: z
    .string({ error: "descriptionTooLong" })
    // multipart/form-data sends line breaks as CRLF.
    .transform((v) => v.replace(/\r\n/g, "\n").trim())
    .pipe(z.string().max(MAX_DESCRIPTION_LENGTH, "descriptionTooLong")),
  instagram: z
    .array(z.string({ error: "instagramInvalid" }))
    .transform((values) => values.map((v) => v.trim().replace(/^@/, "")).filter(Boolean))
    .pipe(
      z
        .array(z.string().regex(INSTAGRAM_HANDLE, "instagramInvalid"))
        .max(MAX_INSTAGRAM_HANDLES, "tooManyHandles"),
    ),
};

const searchRangeOrdered = (v: { searchAgeMin: number; searchAgeMax: number }) => v.searchAgeMin <= v.searchAgeMax;

const groupSchema = z
  .object(groupShape)
  .refine((v) => v.ageMin <= v.ageMax, "ageOrder")
  .refine(searchRangeOrdered, "searchAgeOrder");

const preferencesSchema = z.object(searchShape).refine(searchRangeOrdered, "searchAgeOrder");

type Location = { latitude: number; longitude: number };

type Parsed<T> = { ok: true; data: T } | { ok: false; messageKey: string };

function toParsed<T>(result: z.ZodSafeParseResult<T>): Parsed<T> {
  if (result.success) return { ok: true, data: result.data };
  return { ok: false, messageKey: result.error.issues[0].message };
}

/** `location` is null when neither coordinate was sent ("not provided"). */
function parseLocation(formData: FormData): Parsed<Location | null> {
  const latitude = formData.get("latitude");
  const longitude = formData.get("longitude");
  if (!latitude && !longitude) return { ok: true, data: null };
  const location = parseCoarseLocation(latitude, longitude);
  return location ? { ok: true, data: location } : { ok: false, messageKey: "locationInvalid" };
}

export function parsePreferencesForm(formData: FormData) {
  return toParsed(preferencesSchema.safeParse(Object.fromEntries(formData)));
}

export function parseGroupForm(formData: FormData) {
  const instagram = [...formData.entries()]
    .filter(([key]) => key.startsWith("instagram"))
    .map(([, value]) => value);

  const fields = toParsed(groupSchema.safeParse({ ...Object.fromEntries(formData), instagram }));
  if (!fields.ok) return fields;

  const location = parseLocation(formData);
  if (!location.ok) return location;

  return { ok: true as const, data: { ...fields.data, location: location.data } };
}
