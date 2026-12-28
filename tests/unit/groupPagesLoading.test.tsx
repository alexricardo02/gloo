import { describe, it, expect, vi } from "vitest";
import { renderToString } from "react-dom/server";

// First render of the group form and the preferences: the stored group has not
// loaded yet, so nothing may be saved.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => Object.assign((key: string) => `[${key}]`, { has: () => true, rich: (key: string) => key }),
}));
vi.mock("@/app/actions/group", () => ({
  createGroupAction: vi.fn(),
  getGroupByUser: vi.fn(),
  loadOwnGroup: vi.fn(),
  updatePreferencesAction: vi.fn(),
}));

import CreateGroupPage from "@/app/[locale]/profile/create-group/page";
import PreferencesPage from "@/app/[locale]/profile/preferences/page";

const tag = (html: string, testId: string) => html.match(new RegExp(`<[^>]*data-testid="${testId}"[^>]*>`))![0];

describe("saving is disabled while the group loads", () => {
  it("group form", () => {
    const html = renderToString(<CreateGroupPage />);

    expect(tag(html, "create-group-submit")).toContain('disabled=""');
    expect(tag(html, "create-group-submit")).toContain('aria-busy="true"');
    // The terms checkbox (the last one) is what would enable the button.
    expect(html.match(/<input[^>]*type="checkbox"[^>]*>/g)!.at(-1)).toContain('disabled=""');
  });

  it("preferences", () => {
    const html = renderToString(<PreferencesPage />);

    expect(tag(html, "preferences-save")).toContain('disabled=""');
    expect(tag(html, "preferences-save")).toContain('aria-busy="true"');
  });
});
