import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import path from "node:path";

/**
 * `prepare` empties the database, so it must stop at the guard. The targets are
 * unreachable (port 1, a ".invalid" host): a broken guard could not harm anything.
 */
function prepare(testDatabaseUrl: string) {
  return spawnSync(
    process.execPath,
    ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", path.join("scripts", "test-db.mjs"), "prepare"],
    { encoding: "utf8", env: { ...process.env, TEST_DATABASE_URL: testDatabaseUrl } },
  );
}

describe("scripts/test-db.mjs prepare", () => {
  it.each([
    ["a database without the _test suffix", "postgresql://u:p@127.0.0.1:1/gloo_db", /does not end in "_test"/],
    ["a remote host", "postgresql://u:p@db.example.invalid:1/gloo_test", /is not localhost/],
  ])("refuses %s and does nothing", (_label, url, message) => {
    const result = prepare(url);

    expect(result.stderr).toMatch(message);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
  });
});
