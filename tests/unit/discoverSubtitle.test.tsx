import { describe, it, expect, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import de from "@/messages/de.json";
import en from "@/messages/en.json";
import es from "@/messages/es.json";
import fr from "@/messages/fr.json";
import it_ from "@/messages/it.json";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/en/search-groups",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/app/actions/discoverGroups", () => ({ getDiscoveryGroups: vi.fn() }));
vi.mock("@/app/actions/group", () => ({ getGroupByUser: vi.fn() }));
vi.mock("@/app/actions/guest", () => ({ checkIsGuest: vi.fn() }));

import SearchGroupsPage from "@/app/[locale]/search-groups/page";

describe("Discover subtitle", () => {
  // While the radius is loading, the number is a dash.
  it.each([
    ["de", de, "— km um dich herum"],
    ["en", en, "— km around you"],
    ["es", es, "— km a tu alrededor"],
    ["fr", fr, "— km autour de vous"],
    ["it", it_, "— km intorno a te"],
  ])("shows the unit once (%s)", (locale, messages, expected) => {
    const html = renderToString(
      <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
        <SearchGroupsPage />
      </NextIntlClientProvider>,
    );

    expect(html).toContain(`>${expected}<`);
  });
});
