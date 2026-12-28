import { describe, it, expect, afterAll, vi } from "vitest";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { updatePreferencesAction } from "@/app/actions/group";
import { sessionCookiesFor } from "./helpers/session";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));

const stamp = Date.now();
const createdUserIds: string[] = [];

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
});

describe("updatePreferencesAction (integration, local test DB)", () => {
  it("changes only the four search fields, even next to old out-of-range values", async () => {
    const user = await prisma.user.create({
      data: {
        email: `prefs_${stamp}@test.com`,
        password: "x",
        name: "Prefs",
        birthDate: new Date("1997-01-01"),
        group: {
          create: {
            membersCount: 999,
            publicProfile: false,
            latitude: 50.11,
            longitude: 8.68,
            photos: ["groups/prefs/photo.webp"],
            instagram: ["not a handle"],
          },
        },
      },
      include: { group: true },
    });
    createdUserIds.push(user.id);
    vi.mocked(cookies).mockResolvedValue((await sessionCookiesFor(user.id)) as never);

    const data = new FormData();
    data.append("searchGender", "FEMALE");
    data.append("searchAgeMin", "21");
    data.append("searchAgeMax", "29");
    data.append("maxDistance", "33");

    expect(await updatePreferencesAction(data)).toEqual({ ok: true });

    const stored = await prisma.group.findUniqueOrThrow({ where: { userId: user.id } });
    expect(stored).toEqual({
      ...user.group!,
      searchGender: "FEMALE",
      searchAgeMin: 21,
      searchAgeMax: 29,
      maxDistance: 33,
      updatedAt: expect.any(Date),
    });
  });
});
