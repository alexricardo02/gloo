-- Brings the migrations in line with schema.prisma: User.verificationTokenExpiry
-- was never migrated, and GameScore_userId_fkey was still ON DELETE SET NULL.
-- Idempotent, because databases synced with `prisma db push` already have both.

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "verificationTokenExpiry" TIMESTAMP(3);

ALTER TABLE "GameScore" DROP CONSTRAINT IF EXISTS "GameScore_userId_fkey";
ALTER TABLE "GameScore" ADD CONSTRAINT "GameScore_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
