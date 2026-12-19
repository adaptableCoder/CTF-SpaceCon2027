import { KnockoutRound } from '@prisma/client';
import { prisma } from '../db/prisma';
import { resolveCategoryVote } from '../engine/scoring';
import { getIO } from '../sockets';

const VOTE_DURATION_MS = 60 * 1000;
const GAME_DURATION_MS = 10 * 60 * 1000;

const voteTimers = new Map<string, NodeJS.Timeout>();
const gameTimers = new Map<string, NodeJS.Timeout>();

export function clearGameTimers(gameId: string): void {
  const vt = voteTimers.get(gameId);
  if (vt) {
    clearTimeout(vt);
    voteTimers.delete(gameId);
  }
  const gt = gameTimers.get(gameId);
  if (gt) {
    clearTimeout(gt);
    gameTimers.delete(gameId);
  }
}

export function scheduleVoteTimeout(gameId: string, delayMs: number): void {
  clearGameTimers(gameId);
  const timer = setTimeout(() => {
    voteTimers.delete(gameId);
    void finalizeVoteIfReady(gameId, true);
  }, Math.max(0, delayMs));
  voteTimers.set(gameId, timer);
}

export function scheduleGameTimeout(gameId: string, delayMs: number): void {
  const existing = gameTimers.get(gameId);
  if (existing) clearTimeout(existing);

  const timer = setTimeout(() => {
    gameTimers.delete(gameId);
    void finalizeGameTimeout(gameId);
  }, Math.max(0, delayMs));
  gameTimers.set(gameId, timer);
}

export async function pickPhase2Problem(
  category: string,
  round: KnockoutRound,
  usedProblemIds: string[]
) {
  // Prefer problems explicitly tagged for this knockout round (e.g., FINAL higher difficulty per Rule 8.2.2)
  const roundSpecific = await prisma.problem.findFirst({
    where: {
      phase: 'PHASE2',
      category,
      knockoutRound: round,
      isVoided: false,
      id: { notIn: usedProblemIds },
    },
    orderBy: { difficultyLevel: 'asc' },
  });

  if (roundSpecific) return roundSpecific;

  // Fallback to untagged Phase 2 problems
  return prisma.problem.findFirst({
    where: {
      phase: 'PHASE2',
      category,
      knockoutRound: null,
      isVoided: false,
      id: { notIn: usedProblemIds },
    },
    orderBy: { difficultyLevel: 'asc' },
  });
}

/**
 * Resolves a VOTING game once both teams have voted OR voteEndsAt has passed.
 * Uses an atomic updateMany guard so concurrent requests/timers never double-start a game.
 */
export async function finalizeVoteIfReady(gameId: string, forceTimeout = false): Promise<void> {
  const game = await prisma.knockoutGame.findUnique({
    where: { id: gameId },
    include: {
      match: {
        include: {
          games: { select: { chosenCategory: true, problemId: true } },
        },
      },
    },
  });

  if (!game || game.status !== 'VOTING' || game.pausedAt) return;

  const now = new Date();
  const bothVoted = game.teamARanking !== null && game.teamBRanking !== null;
  const expired = game.voteEndsAt ? now >= game.voteEndsAt : forceTimeout;

  if (!bothVoted && !expired) return;

  const offered = game.offeredCategories as string[];
  const { chosenCategory, scores } = resolveCategoryVote({
    offeredCategories: offered,
    teamARanking: (game.teamARanking as string[] | null) ?? null,
    teamBRanking: (game.teamBRanking as string[] | null) ?? null,
    teamASeed: game.match.teamASeed,
    teamBSeed: game.match.teamBSeed,
  });

  const usedProblemIds = game.match.games
    .map((g) => g.problemId)
    .filter((id): id is string => Boolean(id));

  const problem = await pickPhase2Problem(chosenCategory, game.match.round, usedProblemIds);

  if (!problem) {
    console.error(`No available Phase 2 problem found for category: ${chosenCategory}`);
    clearGameTimers(gameId);
    await prisma.knockoutGame.updateMany({
      where: { id: gameId, status: 'VOTING' },
      data: { pausedAt: now, chosenCategory },
    });
    await prisma.knockoutMatch.update({
      where: { id: game.matchId },
      data: { status: 'PAUSED' },
    });
    getIO()?.to(`match:${game.matchId}`).to('global').emit('match:paused', {
      matchId: game.matchId,
      gameId,
      pausedAt: now.toISOString(),
      reason: `No available Phase 2 problem found for category: ${chosenCategory}`,
      serverTime: now.toISOString(),
    });
    return;
  }

  const problemEndsAt = new Date(now.getTime() + GAME_DURATION_MS);

  const updated = await prisma.knockoutGame.updateMany({
    where: { id: gameId, status: 'VOTING' },
    data: {
      chosenCategory,
      problemId: problem.id,
      problemStartsAt: now,
      problemEndsAt,
      status: 'PLAYING',
    },
  });

  if (updated.count === 0) return;

  clearGameTimers(gameId);
  scheduleGameTimeout(gameId, GAME_DURATION_MS);

  await prisma.knockoutMatch.update({
    where: { id: game.matchId },
    data: { status: 'IN_PROGRESS' },
  });

  getIO()?.to(`match:${game.matchId}`).to('global').emit('match:problem_started', {
    matchId: game.matchId,
    gameId,
    chosenCategory,
    voteScores: scores,
    problem: {
      id: problem.id,
      title: problem.title,
      statementMd: problem.statementMd,
      answerType: problem.answerType,
      decimalPrecision: problem.decimalPrecision,
      caseSensitive: problem.caseSensitive,
    },
    problemStartsAt: now.toISOString(),
    problemEndsAt: problemEndsAt.toISOString(),
    serverTime: now.toISOString(),
  });
}

/**
 * Handles 10-minute timeout when neither team solves the problem (Rule 7.3.7 & 8.1.3).
 */
export async function finalizeGameTimeout(gameId: string): Promise<void> {
  const game = await prisma.knockoutGame.findUnique({
    where: { id: gameId },
    include: { match: true },
  });

  if (!game || game.status !== 'PLAYING' || game.pausedAt) return;
  if (game.problemEndsAt && new Date() < game.problemEndsAt) return;

  const updated = await prisma.knockoutGame.updateMany({
    where: { id: gameId, status: 'PLAYING' },
    data: { status: 'UNSOLVED' },
  });

  if (updated.count === 0) return;

  const matchResult = await evaluateMatchCompletion(game.matchId);

  getIO()?.to(`match:${game.matchId}`).to('global').emit('match:game_ended', {
    matchId: game.matchId,
    gameId,
    outcome: 'UNSOLVED',
    winnerTeamId: null,
    match: matchResult,
    serverTime: new Date().toISOString(),
  });
}

/**
 * Evaluates Best-of-3 / Best-of-5 / Tie-break completion rules (Sections 7.4 & 8).
 */
export async function evaluateMatchCompletion(matchId: string) {
  const match = await prisma.knockoutMatch.findUnique({
    where: { id: matchId },
    include: { games: { orderBy: { gameNumber: 'asc' } } },
  });

  if (!match) return null;

  const targetWins = Math.ceil(match.bestOf / 2); // 2 for Bo3, 3 for Bo5
  const regularGamesPlayed = match.games.filter(
    (g) => !g.isTiebreak && (g.status === 'SOLVED' || g.status === 'UNSOLVED')
  ).length;
  const tiebreakGame = match.games.find((g) => g.isTiebreak);

  let winnerId: string | null = null;

  if (match.teamAScore >= targetWins) {
    winnerId = match.teamAId;
  } else if (match.teamBScore >= targetWins) {
    winnerId = match.teamBId;
  } else if (tiebreakGame && (tiebreakGame.status === 'SOLVED' || tiebreakGame.status === 'UNSOLVED')) {
    if (tiebreakGame.winnerTeamId) {
      winnerId = tiebreakGame.winnerTeamId;
    } else {
      // Rule 8.1(3): If tie-break is unsolved, higher seed (smaller seed number) wins
      winnerId = match.teamASeed <= match.teamBSeed ? match.teamAId : match.teamBId;
    }
  } else if (regularGamesPlayed >= match.bestOf) {
    if (match.teamAScore > match.teamBScore) {
      winnerId = match.teamAId;
    } else if (match.teamBScore > match.teamAScore) {
      winnerId = match.teamBId;
    }
    // If equal after regular games, match stays open for a tie-break game
  }

  if (winnerId) {
    return prisma.knockoutMatch.update({
      where: { id: matchId },
      data: {
        status: 'COMPLETED',
        winnerId,
      },
    });
  }

  return match;
}

/**
 * Re-arms active VOTING and PLAYING timers on server startup so Render restarts
 * do not leave matches hanging.
 */
export async function recoverActiveKnockoutTimers(): Promise<void> {
  const activeGames = await prisma.knockoutGame.findMany({
    where: {
      status: { in: ['VOTING', 'PLAYING'] },
      pausedAt: null,
    },
  });

  const now = Date.now();
  for (const game of activeGames) {
    if (game.status === 'VOTING' && game.voteEndsAt) {
      const remaining = game.voteEndsAt.getTime() - now;
      if (remaining <= 0) {
        await finalizeVoteIfReady(game.id, true);
      } else {
        scheduleVoteTimeout(game.id, remaining);
      }
    } else if (game.status === 'PLAYING' && game.problemEndsAt) {
      const remaining = game.problemEndsAt.getTime() - now;
      if (remaining <= 0) {
        await finalizeGameTimeout(game.id);
      } else {
        scheduleGameTimeout(game.id, remaining);
      }
    }
  }
}

export { VOTE_DURATION_MS, GAME_DURATION_MS };
