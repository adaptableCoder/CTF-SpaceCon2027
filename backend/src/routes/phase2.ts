import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/prisma';
import { requireAuth, requireTeam } from '../middleware/auth';
import { submissionRateLimiter } from '../middleware/rateLimit';
import { evaluateAnswer } from '../engine/validation';
import {
  clearGameTimers,
  evaluateMatchCompletion,
  finalizeGameTimeout,
  finalizeVoteIfReady,
} from '../services/knockout';
import { getIO } from '../sockets';

const router = Router();

router.use(requireAuth);

router.get('/bracket', async (_req, res) => {
  const matches = await prisma.knockoutMatch.findMany({
    orderBy: [{ round: 'asc' }, { bracketSlot: 'asc' }],
    include: {
      teamA: { select: { id: true, teamName: true } },
      teamB: { select: { id: true, teamName: true } },
      winner: { select: { id: true, teamName: true } },
      games: {
        orderBy: { gameNumber: 'asc' },
        select: {
          id: true,
          gameNumber: true,
          isTiebreak: true,
          chosenCategory: true,
          status: true,
          winnerTeamId: true,
          voteEndsAt: true,
          problemEndsAt: true,
        },
      },
    },
  });

  res.json({ matches, serverTime: new Date().toISOString() });
});

router.get('/matches/:matchId', async (req, res) => {
  const matchId = String(req.params.matchId);

  let match = await prisma.knockoutMatch.findUnique({
    where: { id: matchId },
    include: {
      teamA: { select: { id: true, teamName: true } },
      teamB: { select: { id: true, teamName: true } },
      games: {
        orderBy: { gameNumber: 'asc' },
        include: {
          problem: {
            select: {
              id: true,
              title: true,
              statementMd: true,
              answerType: true,
              decimalPrecision: true,
              caseSensitive: true,
            },
          },
        },
      },
    },
  });

  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }

  // Lazy resolution check in case server restarted right as a timer expired
  const activeGame = match.games[match.games.length - 1];
  if (activeGame) {
    if (activeGame.status === 'VOTING' && activeGame.voteEndsAt && new Date() >= activeGame.voteEndsAt) {
      await finalizeVoteIfReady(activeGame.id, true);
    } else if (
      activeGame.status === 'PLAYING' &&
      !activeGame.pausedAt &&
      activeGame.problemEndsAt &&
      new Date() >= activeGame.problemEndsAt
    ) {
      await finalizeGameTimeout(activeGame.id);
    }
  }

  match = await prisma.knockoutMatch.findUniqueOrThrow({
    where: { id: matchId },
    include: {
      teamA: { select: { id: true, teamName: true } },
      teamB: { select: { id: true, teamName: true } },
      games: {
        orderBy: { gameNumber: 'asc' },
        include: {
          problem: {
            select: {
              id: true,
              title: true,
              statementMd: true,
              answerType: true,
              decimalPrecision: true,
              caseSensitive: true,
            },
          },
        },
      },
    },
  });

  res.json({ match, serverTime: new Date().toISOString() });
});

const voteSchema = z.object({
  ranking: z.array(z.string()).length(3),
});

router.post('/matches/:matchId/vote', requireTeam, async (req, res) => {
  if (req.user!.role !== 'TEAM') return;
  const parsed = voteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'ranking must be an array of 3 categories' });
    return;
  }

  const teamId = req.user!.teamId;
  const matchId = String(req.params.matchId);
  const { ranking } = parsed.data;

  const match = await prisma.knockoutMatch.findUnique({
    where: { id: matchId },
    include: { games: { orderBy: { gameNumber: 'asc' } } },
  });

  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  if (teamId !== match.teamAId && teamId !== match.teamBId) {
    res.status(403).json({ error: 'Your team is not part of this match' });
    return;
  }
  if (match.status !== 'IN_PROGRESS') {
    res.status(403).json({ error: `Match is not in progress (${match.status})` });
    return;
  }

  const activeGame = match.games.find((g) => g.status === 'VOTING');
  if (!activeGame) {
    res.status(400).json({ error: 'No active category vote in this match' });
    return;
  }
  if (activeGame.pausedAt) {
    res.status(403).json({ error: 'Category vote is currently paused by organisers' });
    return;
  }
  if (activeGame.voteEndsAt && new Date() > activeGame.voteEndsAt) {
    res.status(403).json({ error: 'Category vote window has ended' });
    return;
  }

  const offered = activeGame.offeredCategories as string[];
  const isPermutation =
    offered.length === 3 &&
    offered.every((cat) => ranking.includes(cat)) &&
    new Set(ranking).size === 3;

  if (!isPermutation) {
    res.status(400).json({ error: 'Ranking must contain the exact 3 offered categories' });
    return;
  }

  const isTeamA = teamId === match.teamAId;
  const updated = await prisma.knockoutGame.updateMany({
    where: { id: activeGame.id, status: 'VOTING' },
    data: isTeamA ? { teamARanking: ranking } : { teamBRanking: ranking },
  });

  if (updated.count === 0) {
    res.status(409).json({ error: 'Category vote has already closed' });
    return;
  }

  getIO()?.to(`match:${matchId}`).emit('match:vote_submitted', {
    matchId,
    gameId: activeGame.id,
    teamId,
  });

  await finalizeVoteIfReady(activeGame.id, false);

  res.json({ ok: true, serverTime: new Date().toISOString() });
});

const submitSchema = z.object({
  answer: z.string(),
});

/**
 * POST /api/phase2/matches/:matchId/submit
 * Atomic first-correct-answer-wins submission (Rule 7.3.6).
 */
router.post('/matches/:matchId/submit', requireTeam, submissionRateLimiter, async (req, res) => {
  if (req.user!.role !== 'TEAM') return;
  const parsed = submitSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'answer is required' });
    return;
  }

  const teamId = req.user!.teamId;
  const matchId = String(req.params.matchId);
  const rawInput = parsed.data.answer;
  const now = new Date();

  const match = await prisma.knockoutMatch.findUnique({
    where: { id: matchId },
    include: {
      games: {
        orderBy: { gameNumber: 'asc' },
        include: { problem: true },
      },
    },
  });

  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  if (teamId !== match.teamAId && teamId !== match.teamBId) {
    res.status(403).json({ error: 'Your team is not part of this match' });
    return;
  }
  if (match.status !== 'IN_PROGRESS') {
    res.status(403).json({ error: `Match is not in progress (${match.status})` });
    return;
  }

  const activeGame = match.games.find((g) => g.status === 'PLAYING');
  if (!activeGame || !activeGame.problem) {
    res.status(400).json({ error: 'No active problem in this match' });
    return;
  }
  if (activeGame.pausedAt) {
    res.status(403).json({ error: 'Match is currently paused by organisers' });
    return;
  }
  if (activeGame.problemEndsAt && now > activeGame.problemEndsAt) {
    await finalizeGameTimeout(activeGame.id);
    res.status(403).json({ error: 'Time for this problem has expired' });
    return;
  }

  const evaluation = evaluateAnswer(rawInput, {
    answerType: activeGame.problem.answerType,
    decimalPrecision: activeGame.problem.decimalPrecision,
    caseSensitive: activeGame.problem.caseSensitive,
    acceptedAnswers: activeGame.problem.acceptedAnswers,
  });

  if (evaluation.outcome === 'INVALID_FORMAT') {
    await prisma.submission.create({
      data: {
        teamId,
        problemId: activeGame.problem.id,
        matchId,
        rawInput,
        normalizedInput: evaluation.normalizedInput,
        status: evaluation.outcome,
        submittedAt: now,
        ipAddress: req.ip ?? null,
      },
    });
    res.status(400).json({
      outcome: 'INVALID_FORMAT',
      reason: evaluation.reason,
      serverTime: now.toISOString(),
    });
    return;
  }

  if (evaluation.outcome === 'WRONG') {
    await prisma.submission.create({
      data: {
        teamId,
        problemId: activeGame.problem.id,
        matchId,
        rawInput,
        normalizedInput: evaluation.normalizedInput,
        status: evaluation.outcome,
        submittedAt: now,
        ipAddress: req.ip ?? null,
      },
    });
    res.json({
      outcome: 'WRONG',
      serverTime: now.toISOString(),
    });
    return;
  }

  const activeProblemId = activeGame.problem.id;
  // CORRECT: Atomically claim the win and log submission in one transaction
  const claimed = await prisma.$transaction(
    async (tx) => {
      const updatedGame = await tx.knockoutGame.updateMany({
        where: { id: activeGame.id, status: 'PLAYING' },
        data: {
          status: 'SOLVED',
          winnerTeamId: teamId,
        },
      });

      if (updatedGame.count === 0) {
        return false;
      }

      const isTeamA = teamId === match.teamAId;
      await Promise.all([
        tx.knockoutMatch.update({
          where: { id: matchId },
          data: isTeamA ? { teamAScore: { increment: 1 } } : { teamBScore: { increment: 1 } },
        }),
        tx.submission.create({
          data: {
            teamId,
            problemId: activeProblemId,
            matchId,
            rawInput,
            normalizedInput: evaluation.normalizedInput,
            status: evaluation.outcome,
            submittedAt: now,
            ipAddress: req.ip ?? null,
          },
        }),
      ]);

      return true;
    },
    { maxWait: 10000, timeout: 15000 }
  );

  if (!claimed) {
    res.status(409).json({ error: 'Opponent already solved this problem' });
    return;
  }

  clearGameTimers(activeGame.id);
  const updatedMatch = await evaluateMatchCompletion(matchId);

  getIO()?.to(`match:${matchId}`).to('global').emit('match:game_ended', {
    matchId,
    gameId: activeGame.id,
    outcome: 'SOLVED',
    winnerTeamId: teamId,
    match: updatedMatch,
    serverTime: now.toISOString(),
  });

  res.json({
    outcome: 'CORRECT',
    wonGame: true,
    match: updatedMatch,
    serverTime: now.toISOString(),
  });
});

export default router;
