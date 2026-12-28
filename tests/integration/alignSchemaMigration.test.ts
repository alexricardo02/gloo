import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { Client } from "pg";

/**
 * Runs migration 20261228120000_align_schema_drift against the local test DB
 * (guarded: localhost "*_test" only) on tables shaped as the earlier
 * migrations left them: no "verificationTokenExpiry" column and a
 * GameScore_userId_fkey with ON DELETE SET NULL.
 *
 * The tables live in a private schema (search_path), so the shared tables are
 * never altered while other test files use them.
 */
const MIGRATION = path.join(
  process.cwd(),
  "prisma",
  "migrations",
  "20261228120000_align_schema_drift",
  "migration.sql",
);
const SCHEMA = `align_drift_${Date.now()}`;

describe("align_schema_drift migration (integration, local test DB)", () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  const runMigration = () => client.query(fs.readFileSync(MIGRATION, "utf8"));

  beforeAll(async () => {
    await client.connect();
    await client.query(`CREATE SCHEMA ${SCHEMA}`);
    await client.query(`SET search_path TO ${SCHEMA}`);
    await client.query(`
      CREATE TABLE "User" ("id" TEXT PRIMARY KEY);
      CREATE TABLE "GameScore" (
        "id" TEXT PRIMARY KEY,
        "userId" TEXT,
        "guestId" TEXT,
        CONSTRAINT "GameScore_userId_fkey" FOREIGN KEY ("userId")
          REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
      );
    `);
  });

  afterAll(async () => {
    await client.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    await client.end();
  });

  it("adds User.verificationTokenExpiry", async () => {
    await runMigration();

    const { rows } = await client.query(
      `SELECT data_type FROM information_schema.columns
        WHERE table_schema = $1 AND table_name = 'User' AND column_name = 'verificationTokenExpiry'`,
      [SCHEMA],
    );
    expect(rows).toEqual([{ data_type: "timestamp without time zone" }]);
  });

  it("deletes a user's scores with the user and keeps guest scores", async () => {
    await client.query(`INSERT INTO "User" ("id") VALUES ('u1')`);
    await client.query(
      `INSERT INTO "GameScore" ("id", "userId", "guestId") VALUES ('owned', 'u1', NULL), ('guest', NULL, 'g1')`,
    );
    await client.query(`DELETE FROM "User" WHERE "id" = 'u1'`);

    const { rows } = await client.query(`SELECT "id" FROM "GameScore" ORDER BY "id"`);
    expect(rows).toEqual([{ id: "guest" }]);
  });

  it("can run again on an already aligned database without losing values", async () => {
    await client.query(`INSERT INTO "User" ("id", "verificationTokenExpiry") VALUES ('u2', '2030-01-02 03:04:05')`);

    await runMigration();

    const { rows } = await client.query(
      `SELECT "verificationTokenExpiry"::text AS expiry FROM "User" WHERE "id" = 'u2'`,
    );
    expect(rows).toEqual([{ expiry: "2030-01-02 03:04:05" }]);
  });
});
