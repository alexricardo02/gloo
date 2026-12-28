import { describe, it, expect, vi, beforeEach } from "vitest";
import { redirect } from "next/navigation";
import { createGroupAction } from "@/app/actions/group";
import { prisma } from "@/lib/prisma";
import { upload } from "@/lib/storage";
import { checkRateLimit } from "@/lib/rateLimit";
import { validGroupForm } from "../helpers/groupForm";

vi.mock("@/lib/prisma", () => ({
  prisma: { group: { findUnique: vi.fn(), upsert: vi.fn() } },
}));
vi.mock("@/lib/storage", () => ({
  upload: vi.fn().mockResolvedValue(undefined),
  remove: vi.fn(),
  removePrefix: vi.fn(),
  toPublicUrl: (v: string) => v,
  withPhotoUrls: (g: unknown) => g,
}));
vi.mock("@/lib/imageProcessing", () => ({
  processImage: vi.fn().mockResolvedValue({ buffer: Buffer.from("x"), contentType: "image/webp", extension: "webp" }),
}));
vi.mock("@/lib/rateLimit", () => ({ checkRateLimit: vi.fn().mockResolvedValue(true) }));
vi.mock("@/lib/session", () => ({
  getOptionalUserId: vi.fn().mockResolvedValue("user-1"),
  requireUserId: vi.fn().mockResolvedValue("user-1"),
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

const jpeg = () =>
  new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(60).fill(0)])], "p.jpg", { type: "image/jpeg" });

/** A valid form with a new photo and a location, so a missed check would upload and write. */
function form(overrides: Record<string, string | undefined> = {}) {
  const data = validGroupForm({ latitude: "49.99", longitude: "8.25", ...overrides });
  data.append("photos", jpeg());
  return data;
}

const written = () => vi.mocked(prisma.group.upsert).mock.calls[0][0];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prisma.group.findUnique).mockReset().mockResolvedValue(null);
});

describe("createGroupAction validates every field", () => {
  const handles = (values: string[]) => Object.fromEntries(values.map((v, i) => [`instagram_${i}`, v]));

  it.each<[string, Record<string, string | undefined>, string]>([
    ["ages 5 to 12", { ageMin: "5", ageMax: "12" }, "ageInvalid"],
    ["min age 40 with max age 20", { ageMin: "40", ageMax: "20" }, "ageOrder"],
    ["-3 members", { membersCount: "-3" }, "membersInvalid"],
    ["999999 members", { membersCount: "999999" }, "membersInvalid"],
    ["0 members", { membersCount: "0" }, "membersInvalid"],
    ["a decimal number of members", { membersCount: "4.5" }, "membersInvalid"],
    ["exponent notation", { membersCount: "1e1" }, "membersInvalid"],
    ["an empty number", { membersCount: "" }, "membersInvalid"],
    ["a missing number", { membersCount: undefined }, "membersInvalid"],
    ["a 200000 character description", { description: "a".repeat(200_000) }, "descriptionTooLong"],
    ["a distance of 99999 km", { maxDistance: "99999" }, "distanceInvalid"],
    ["a search age below 18", { searchAgeMin: "17" }, "searchAgeInvalid"],
    ["a search age above 50", { searchAgeMax: "51" }, "searchAgeInvalid"],
    ["a reversed search range", { searchAgeMin: "30", searchAgeMax: "20" }, "searchAgeOrder"],
    ["an invalid group gender", { groupGender: "OTHER" }, "groupGenderInvalid"],
    ["an invalid search gender", { searchGender: "" }, "searchGenderInvalid"],
    ["an invalid visibility", { publicProfile: "on" }, "visibilityInvalid"],
    ["a handle with a space", handles(["not a handle"]), "instagramInvalid"],
    ["a handle ending in a dot", handles(["crew."]), "instagramInvalid"],
    ["a handle with two dots", handles(["cr..ew"]), "instagramInvalid"],
    ["a handle of 31 characters", handles(["a".repeat(31)]), "instagramInvalid"],
    ["11 handles", handles(Array.from({ length: 11 }, (_, i) => `crew${i}`)), "tooManyHandles"],
    ["an out-of-range latitude", { latitude: "91" }, "locationInvalid"],
    ["only one coordinate", { longitude: "" }, "locationInvalid"],
    ["a new group without agreedToTerms", { agreedToTerms: undefined }, "termsRequired"],
    ["a new group that did not agree", { agreedToTerms: "false" }, "termsRequired"],
  ])("rejects %s and writes nothing", async (_name, overrides, messageKey) => {
    await expect(createGroupAction(form(overrides), "en")).resolves.toEqual({
      ok: false,
      code: "VALIDATION",
      messageKey,
    });
    expect(prisma.group.upsert).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
    expect(checkRateLimit).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it("accepts equal minimum and maximum ages", async () => {
    await createGroupAction(form({ ageMin: "25", ageMax: "25", searchAgeMin: "18", searchAgeMax: "18" }), "en");
    expect(written().create).toMatchObject({ ageMin: 25, ageMax: 25, searchAgeMin: 18, searchAgeMax: 18 });
  });

  it("accepts a 200 character description with line breaks and stores it with LF", async () => {
    const description = `${"a".repeat(99)}\r\n${"b".repeat(100)}`;
    await createGroupAction(form({ description: `  ${description}\r\n` }), "en");
    expect(written().create.description).toBe(description.replace("\r\n", "\n"));
    expect(written().create.description).toHaveLength(200);
  });

  it("trims handles, removes one @ and drops empty rows before counting", async () => {
    const values = ["@first.one", "  second_2  ", "", "   ", "@"];
    await createGroupAction(form(handles(values)), "en");
    expect(written().create.instagram).toEqual(["first.one", "second_2"]);
  });

  it("does not require agreedToTerms from an existing group", async () => {
    vi.mocked(prisma.group.findUnique).mockResolvedValue({ id: "g1", photos: [] } as never);
    await createGroupAction(form({ agreedToTerms: undefined }), "en");
    expect(prisma.group.upsert).toHaveBeenCalled();
  });
});
