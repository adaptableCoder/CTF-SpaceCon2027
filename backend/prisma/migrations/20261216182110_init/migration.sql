-- CreateEnum
CREATE TYPE "Role" AS ENUM ('TEAM', 'ADMIN');

-- CreateEnum
CREATE TYPE "TeamStatus" AS ENUM ('ACTIVE', 'DISQUALIFIED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "EventPhase" AS ENUM ('LOBBY', 'PHASE1', 'BREAK', 'PHASE2', 'FINISHED');

-- CreateEnum
CREATE TYPE "ProblemPhase" AS ENUM ('PHASE1', 'PHASE2');

-- CreateEnum
CREATE TYPE "ProblemTier" AS ENUM ('A', 'B', 'C');

-- CreateEnum
CREATE TYPE "AnswerType" AS ENUM ('INTEGER', 'DECIMAL', 'STRING');

-- CreateEnum
CREATE TYPE "SubmissionStatus" AS ENUM ('CORRECT', 'WRONG', 'INVALID_FORMAT', 'VOIDED');

-- CreateEnum
CREATE TYPE "KnockoutRound" AS ENUM ('QF', 'SF', 'FINAL');

-- CreateEnum
CREATE TYPE "MatchStatus" AS ENUM ('PENDING', 'VOTING', 'IN_PROGRESS', 'PAUSED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "GameStatus" AS ENUM ('VOTING', 'PLAYING', 'SOLVED', 'UNSOLVED', 'REPLAYED');

-- CreateTable
CREATE TABLE "Team" (
    "id" TEXT NOT NULL,
    "teamName" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'TEAM',
    "status" "TeamStatus" NOT NULL DEFAULT 'ACTIVE',
    "leaderName" TEXT NOT NULL,
    "leaderEmail" TEXT NOT NULL,
    "leaderPhone" TEXT NOT NULL,
    "membersJson" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Team_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventState" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "currentPhase" "EventPhase" NOT NULL DEFAULT 'LOBBY',
    "phase1StartsAt" TIMESTAMP(3),
    "phase1EndsAt" TIMESTAMP(3),
    "phase1PausedAt" TIMESTAMP(3),
    "phase1TotalPausedMs" INTEGER NOT NULL DEFAULT 0,
    "aiAllowedInFinal" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProblemSet" (
    "id" TEXT NOT NULL,
    "setNumber" INTEGER NOT NULL,
    "topic" TEXT NOT NULL,
    "opensAt" TIMESTAMP(3),
    "closesAt" TIMESTAMP(3),
    "isVoided" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProblemSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Problem" (
    "id" TEXT NOT NULL,
    "phase" "ProblemPhase" NOT NULL,
    "setId" TEXT,
    "tier" "ProblemTier",
    "knockoutRound" "KnockoutRound",
    "category" TEXT,
    "difficultyLevel" INTEGER NOT NULL DEFAULT 1,
    "weight" INTEGER NOT NULL DEFAULT 0,
    "title" TEXT NOT NULL,
    "statementMd" TEXT NOT NULL,
    "answerType" "AnswerType" NOT NULL,
    "decimalPrecision" INTEGER,
    "caseSensitive" BOOLEAN NOT NULL DEFAULT false,
    "acceptedAnswers" TEXT[],
    "isVoided" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Problem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamSetLock" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "setId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "lockedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "solvedAt" TIMESTAMP(3),
    "wrongCount" INTEGER NOT NULL DEFAULT 0,
    "finalFlags" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "TeamSetLock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Submission" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "matchId" TEXT,
    "rawInput" TEXT NOT NULL,
    "normalizedInput" TEXT NOT NULL,
    "status" "SubmissionStatus" NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ipAddress" TEXT,

    CONSTRAINT "Submission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KnockoutMatch" (
    "id" TEXT NOT NULL,
    "round" "KnockoutRound" NOT NULL,
    "bracketSlot" INTEGER NOT NULL,
    "teamAId" TEXT NOT NULL,
    "teamBId" TEXT NOT NULL,
    "teamASeed" INTEGER NOT NULL,
    "teamBSeed" INTEGER NOT NULL,
    "teamAScore" INTEGER NOT NULL DEFAULT 0,
    "teamBScore" INTEGER NOT NULL DEFAULT 0,
    "bestOf" INTEGER NOT NULL,
    "status" "MatchStatus" NOT NULL DEFAULT 'PENDING',
    "winnerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KnockoutMatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KnockoutGame" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "gameNumber" INTEGER NOT NULL,
    "isTiebreak" BOOLEAN NOT NULL DEFAULT false,
    "offeredCategories" JSONB NOT NULL,
    "teamARanking" JSONB,
    "teamBRanking" JSONB,
    "voteEndsAt" TIMESTAMP(3),
    "chosenCategory" TEXT,
    "problemId" TEXT,
    "problemStartsAt" TIMESTAMP(3),
    "problemEndsAt" TIMESTAMP(3),
    "pausedAt" TIMESTAMP(3),
    "winnerTeamId" TEXT,
    "status" "GameStatus" NOT NULL DEFAULT 'VOTING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KnockoutGame_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Announcement" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "bodyMd" TEXT NOT NULL,
    "targetPhase" TEXT NOT NULL DEFAULT 'ALL',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Announcement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Team_teamName_key" ON "Team"("teamName");

-- CreateIndex
CREATE UNIQUE INDEX "Team_username_key" ON "Team"("username");

-- CreateIndex
CREATE UNIQUE INDEX "ProblemSet_setNumber_key" ON "ProblemSet"("setNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Problem_setId_tier_key" ON "Problem"("setId", "tier");

-- CreateIndex
CREATE UNIQUE INDEX "TeamSetLock_teamId_setId_key" ON "TeamSetLock"("teamId", "setId");

-- CreateIndex
CREATE INDEX "Submission_teamId_submittedAt_idx" ON "Submission"("teamId", "submittedAt");

-- CreateIndex
CREATE INDEX "Submission_problemId_status_idx" ON "Submission"("problemId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "KnockoutMatch_round_bracketSlot_key" ON "KnockoutMatch"("round", "bracketSlot");

-- CreateIndex
CREATE UNIQUE INDEX "KnockoutGame_matchId_gameNumber_key" ON "KnockoutGame"("matchId", "gameNumber");

-- AddForeignKey
ALTER TABLE "Problem" ADD CONSTRAINT "Problem_setId_fkey" FOREIGN KEY ("setId") REFERENCES "ProblemSet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamSetLock" ADD CONSTRAINT "TeamSetLock_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamSetLock" ADD CONSTRAINT "TeamSetLock_setId_fkey" FOREIGN KEY ("setId") REFERENCES "ProblemSet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamSetLock" ADD CONSTRAINT "TeamSetLock_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "Problem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "Problem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "KnockoutMatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnockoutMatch" ADD CONSTRAINT "KnockoutMatch_teamAId_fkey" FOREIGN KEY ("teamAId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnockoutMatch" ADD CONSTRAINT "KnockoutMatch_teamBId_fkey" FOREIGN KEY ("teamBId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnockoutMatch" ADD CONSTRAINT "KnockoutMatch_winnerId_fkey" FOREIGN KEY ("winnerId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnockoutGame" ADD CONSTRAINT "KnockoutGame_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "KnockoutMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnockoutGame" ADD CONSTRAINT "KnockoutGame_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "Problem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnockoutGame" ADD CONSTRAINT "KnockoutGame_winnerTeamId_fkey" FOREIGN KEY ("winnerTeamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;
