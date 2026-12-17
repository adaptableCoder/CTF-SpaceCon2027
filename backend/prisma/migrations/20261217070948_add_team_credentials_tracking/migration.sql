-- AlterTable
ALTER TABLE "Team" ADD COLUMN     "credentialsSentAt" TIMESTAMP(3),
ADD COLUMN     "encryptedPassword" TEXT,
ADD COLUMN     "lastLoginAt" TIMESTAMP(3);
