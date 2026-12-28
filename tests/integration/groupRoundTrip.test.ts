import { describe, it, expect, afterAll, vi } from "vitest";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { createGroupAction, loadOwnGroup } from "@/app/actions/group";
import { sessionCookiesFor } from "./helpers/session";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

const stamp = Date.now();
const createdUserIds: string[] = [];

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
});

describe("saving a loaded group without changes (integration, local test DB)", () => {
  it("leaves the row as it was, apart from updatedAt", async () => {
    const user = await prisma.user.create({
      data: {
        email: `roundtrip_${stamp}@test.com`,
        password: "x",
        name: "Round trip",
        birthDate: new Date("1997-01-01"),
        group: {
          create: {
            membersCount: 7,
            gender: "FEMALE",
            ageMin: 23,
            ageMax: 41,
            searchGender: "DIVERSE",
            searchAgeMin: 25,
            searchAgeMax: 44,
            maxDistance: 37,
            publicProfile: false,
            latitude: 50.11,
            longitude: 8.68,
            description: `${"a".repeat(99)}\n${"b".repeat(100)}`,
            instagram: ["first.one", "second_2"],
            photos: ["groups/roundtrip/one.webp", "groups/roundtrip/two.webp"],
          },
        },
      },
      include: { group: true },
    });
    createdUserIds.push(user.id);
    vi.mocked(cookies).mockResolvedValue((await sessionCookiesFor(user.id)) as never);

    const loaded = await loadOwnGroup();
    if (!loaded.ok || !loaded.data) throw new Error("group not loaded");
    const group = loaded.data;

    // What the edit screen sends: the loaded values, no coordinates.
    const data = new FormData();
    data.set("membersCount", String(group.membersCount));
    data.set("groupGender", group.gender);
    data.set("ageMin", String(group.ageMin));
    data.set("ageMax", String(group.ageMax));
    data.set("searchGender", group.searchGender);
    data.set("searchAgeMin", String(group.searchAgeMin));
    data.set("searchAgeMax", String(group.searchAgeMax));
    data.set("maxDistance", String(group.maxDistance));
    data.set("publicProfile", group.publicProfile ? "true" : "false");
    // A browser sends line breaks as CRLF.
    data.set("description", group.description!.replace(/\n/g, "\r\n"));
    group.instagram.forEach((handle, i) => data.set(`instagram_${i}`, handle));
    group.photos.forEach((photo) => data.append("existingPhotos", photo));

    expect(await createGroupAction(data, "en")).toBeUndefined();

    const stored = await prisma.group.findUniqueOrThrow({ where: { userId: user.id } });
    expect(stored).toEqual({ ...user.group!, updatedAt: expect.any(Date) });
  });
});
