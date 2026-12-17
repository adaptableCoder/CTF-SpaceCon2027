-- Rename enum value in-place so existing 'ACTIVE' rows become 'ELIGIBLE' cleanly
ALTER TYPE "TeamStatus" RENAME VALUE 'ACTIVE' TO 'ELIGIBLE';
ALTER TABLE "Team" ALTER COLUMN "status" SET DEFAULT 'ELIGIBLE';
