import { describe, it, expect, vi } from "vitest";
import { renderToString } from "react-dom/server";
import type { ReactNode } from "react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next-intl", () => ({
  useLocale: () => "de",
  useTranslations: () =>
    Object.assign((key: string) => `[${key}]`, {
      has: () => true,
      // Renders every rich-text tag, so the links show up in the HTML.
      rich: (_key: string, tags: Record<string, (chunks: ReactNode) => ReactNode>) =>
        Object.entries(tags).map(([name, render]) => <span key={name}>{render(name)}</span>),
    }),
}));
vi.mock("@/app/actions/group", () => ({ createGroupAction: vi.fn(), loadOwnGroup: vi.fn() }));

import CreateGroupPage from "@/app/[locale]/profile/create-group/page";
import TermsPage from "@/app/[locale]/termsOfService/page";

describe("legal links of the group form", () => {
  it("point to the localized terms page, the guidelines to its acceptable use section", () => {
    const html = renderToString(<CreateGroupPage />);
    const links = [...html.matchAll(/<a[^>]*>(?:terms|guidelines)<\/a>/g)].map(([a]) => a);

    expect(links).toHaveLength(2);
    expect(links[0]).toContain('href="/de/termsOfService"');
    expect(links[1]).toContain('href="/de/termsOfService#acceptable-use"');
    // A new tab, so the filled-in form is not lost.
    for (const link of links) expect(link).toContain('target="_blank"');
    expect(html).not.toContain("gloo.app");
  });

  it("the terms page has the anchor on section 2", () => {
    const html = renderToString(<TermsPage />);

    expect(html).toMatch(/<section[^>]*id="acceptable-use"[^>]*><h3[^>]*>\[section2Title\]/);
  });
});
