import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/prisma';
import { requireAuth, requireTeam } from '../middleware/auth';
import { submissionRateLimiter } from '../middleware/rateLimit';
import { evaluateAnswer } from '../engine/validation';
import { calculateSetFlags } from '../engine/scoring';
import { broadcastLeaderboard, computePhase1Leaderboard } from '../services/leaderboard';
import { getCachedEventState } from '../services/eventStateCache';
import { getIO } from '../sockets';

const router = Router();
const SUBMISSION_GRACE_MS = 60 * 1000;

router.use(requireAuth);

/**
 * GET /api/phase1/sets
 * Returns all 10 problem sets. Problem statements remain hidden until the team locks a problem (Rule 4.5-4.6).
 */
router.get('/sets', async (req, res) => {
  if (req.user!.role !== 'TEAM') {
    res.status(403).json({ error: 'Participant team account required' });
    return;
  }
  const teamId = req.user!.teamId;

  const [eventState, sets, locks] = await Promise.all([
    prisma.eventState.findUnique({ where: { id: 'singleton' } }),
    prisma.problemSet.findMany({
      orderBy: { setNumber: 'asc' },
      include: {
        problems: {
          orderBy: { tier: 'asc' },
          select: {
            id: true,
            tier: true,
            weight: true,
            title: true,
            statementMd: true,
            answerType: true,
            decimalPrecision: true,
            caseSensitive: true,
            isVoided: true,
          },
        },
      },
    }),
    prisma.teamSetLock.findMany({
      where: { teamId },
    }),
  ]);

  const lockBySetId = new Map(locks.map((l) => [l.setId, l]));
  const canViewSets = eventState && eventState.currentPhase !== 'LOBBY';

  const payload = sets.map((set) => {
    const lock = lockBySetId.get(set.id) ?? null;

    if (!canViewSets) {
      return {
        id: set.id,
        setNumber: set.setNumber,
        topic: set.topic,
        isVoided: set.isVoided,
        lockedProblemId: null,
        lock: null,
        options: [],
      };
    }

    const options = set.problems.map((p) => {
      const isLockedToThis = lock?.problemId === p.id;
      return {
        id: p.id,
        tier: p.tier,
        weight: p.weight,
        isVoided: p.isVoided,
        // Only reveal full problem details for the problem the team locked
        ...(isLockedToThis
          ? {
              title: p.title,
              statementMd: p.statementMd,
              answerType: p.answerType,
              decimalPrecision: p.decimalPrecision,
              caseSensitive: p.caseSensitive,
            }
          : {}),
      };
    });

    return {
      id: set.id,
      setNumber: set.setNumber,
      topic: set.topic,
      opensAt: set.opensAt,
      closesAt: set.closesAt,
      isVoided: set.isVoided,
      lockedProblemId: lock?.problemId ?? null,
      lock: lock
        ? {
            problemId: lock.problemId,
            lockedAt: lock.lockedAt,
            solvedAt: lock.solvedAt,
            wrongCount: lock.wrongCount,
            finalFlags: lock.finalFlags,
          }
        : null,
      options,
    };
  });

  res.json({
    eventState,
    sets: payload,
    serverTime: new Date().toISOString(),
  });
});

const openSchema = z.object({
  problemId: z.string().min(1),
});

/**
 * POST /api/phase1/sets/:setId/open
 * Atomically locks a team to 1 of 3 problems in a set (Rule 4.6).
 */
router.post('/sets/:setId/open', requireTeam, async (req, res) => {
  if (req.user!.role !== 'TEAM') return;
  const parsed = openSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'problemId is required' });
    return;
  }

  const teamId = req.user!.teamId;
  const setId = String(req.params.setId);
  const { problemId } = parsed.data;

  const eventState = await getCachedEventState();
  if (!eventState || eventState.currentPhase !== 'PHASE1') {
    res.status(403).json({ error: 'Phase 1 is not currently active' });
    return;
  }
  if (eventState.phase1PausedAt) {
    res.status(403).json({ error: 'Phase 1 is currently paused by organisers' });
    return;
  }
  const now = new Date();
  if (
    eventState.phase1EndsAt &&
    now.getTime() > eventState.phase1EndsAt.getTime() + SUBMISSION_GRACE_MS
  ) {
    res.status(403).json({ error: 'Phase 1 has ended' });
    return;
  }

  const problem = await prisma.problem.findFirst({
    where: { id: problemId, setId, phase: 'PHASE1' },
    include: { set: true },
  });

  if (!problem || !problem.set) {
    res.status(404).json({ error: 'Problem not found in this set' });
    return;
  }
  if (problem.set.isVoided || problem.isVoided) {
    res.status(400).json({ error: 'This problem or set has been voided' });
    return;
  }
  if (problem.set.opensAt && now < problem.set.opensAt) {
    res.status(403).json({ error: 'This set has not opened yet' });
    return;
  }
  if (
    problem.set.closesAt &&
    now.getTime() > problem.set.closesAt.getTime() + SUBMISSION_GRACE_MS
  ) {
    res.status(403).json({ error: 'This set has closed' });
    return;
  }

  try {
    const lock = await prisma.teamSetLock.create({
      data: {
        teamId,
        setId,
        problemId,
      },
    });

    getIO()?.to(`team:${teamId}`).emit('team:set_locked', {
      setId,
      problemId,
      lockedAt: lock.lockedAt,
    });

    res.status(201).json({
      lock,
      problem: {
        id: problem.id,
        tier: problem.tier,
        weight: problem.weight,
        title: problem.title,
        statementMd: problem.statementMd,
        answerType: problem.answerType,
        decimalPrecision: problem.decimalPrecision,
        caseSensitive: problem.caseSensitive,
      },
      serverTime: new Date().toISOString(),
    });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'P2002') {
      res.status(409).json({ error: 'Team has already locked a problem in this set' });
      return;
    }
    throw err;
  }
});

const submitSchema = z.object({
  answer: z.string(),
});

/**
 * POST /api/phase1/sets/:setId/submit
 * Rate-limited answer submission for a locked problem (Rules 4.7-4.8, 9.1-9.5, 10.2.9).
 */
router.post('/sets/:setId/submit', requireTeam, submissionRateLimiter, async (req, res) => {
  if (req.user!.role !== 'TEAM') return;
  const parsed = submitSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'answer is required' });
    return;
  }

  const teamId = req.user!.teamId;
  const setId = String(req.params.setId);
  const rawInput = parsed.data.answer;
  const now = new Date();

  const eventState = await getCachedEventState();
  if (!eventState || eventState.currentPhase !== 'PHASE1') {
    res.status(403).json({ error: 'Phase 1 is not currently active' });
    return;
  }
  if (eventState.phase1PausedAt) {
    res.status(403).json({ error: 'Phase 1 is currently paused by organisers' });
    return;
  }
  if (
    eventState.phase1EndsAt &&
    now.getTime() > eventState.phase1EndsAt.getTime() + SUBMISSION_GRACE_MS
  ) {
    res.status(403).json({ error: 'Phase 1 has ended' });
    return;
  }

  const result = await prisma.$transaction(
    async (tx) => {
      const lock = await tx.teamSetLock.findUnique({
        where: { teamId_setId: { teamId, setId } },
        include: { problem: true, set: true },
      });

      if (!lock) {
        return { status: 400 as const, body: { error: 'You must open a problem in this set first' } };
      }
      if (lock.set.isVoided || lock.problem.isVoided) {
        return { status: 400 as const, body: { error: 'This problem or set has been voided' } };
      }
      if (lock.set.opensAt && now < lock.set.opensAt) {
        return { status: 403 as const, body: { error: 'This set has not opened yet' } };
      }
      if (
        lock.set.closesAt &&
        now.getTime() > lock.set.closesAt.getTime() + SUBMISSION_GRACE_MS
      ) {
        return { status: 403 as const, body: { error: 'This set has closed' } };
      }
      if (lock.solvedAt) {
        return { status: 409 as const, body: { error: 'Already solved; no further submissions accepted' } };
      }

      const evaluation = evaluateAnswer(rawInput, {
        answerType: lock.problem.answerType,
        decimalPrecision: lock.problem.decimalPrecision,
        caseSensitive: lock.problem.caseSensitive,
        acceptedAnswers: lock.problem.acceptedAnswers,
      });

      if (evaluation.outcome === 'INVALID_FORMAT') {
        await tx.submission.create({
          data: {
            teamId,
            problemId: lock.problemId,
            rawInput,
            normalizedInput: evaluation.normalizedInput,
            status: evaluation.outcome,
            submittedAt: now,
            ipAddress: req.ip ?? null,
          },
        });
        return {
          status: 400 as const,
          body: {
            outcome: 'INVALID_FORMAT',
            reason: evaluation.reason,
            wrongCount: lock.wrongCount,
            finalFlags: lock.finalFlags,
            serverTime: now.toISOString(),
          },
        };
      }

      if (evaluation.outcome === 'WRONG') {
        const updatedWrong = lock.wrongCount + 1;
        const updatedFlags = calculateSetFlags(lock.problem.weight, false, updatedWrong);
        const claimed = await tx.teamSetLock.updateMany({
          where: { id: lock.id, solvedAt: null },
          data: {
            wrongCount: updatedWrong,
            finalFlags: updatedFlags,
          },
        });
        if (claimed.count === 0) {
          return { status: 409 as const, body: { error: 'Already solved; no further submissions accepted' } };
        }

        await tx.submission.create({
          data: {
            teamId,
            problemId: lock.problemId,
            rawInput,
            normalizedInput: evaluation.normalizedInput,
            status: evaluation.outcome,
            submittedAt: now,
            ipAddress: req.ip ?? null,
          },
        });

        return {
          status: 200 as const,
          body: {
            outcome: 'WRONG' as const,
            wrongCount: updatedWrong,
            finalFlags: updatedFlags,
            serverTime: now.toISOString(),
          },
        };
      }

      // CORRECT: recompute finalFlags from current lock.wrongCount inside transaction
      const finalFlags = calculateSetFlags(lock.problem.weight, true, lock.wrongCount);
      const claimed = await tx.teamSetLock.updateMany({
        where: { id: lock.id, solvedAt: null },
        data: {
          solvedAt: now,
          finalFlags,
        },
      });
      if (claimed.count === 0) {
        return { status: 409 as const, body: { error: 'Already solved; no further submissions accepted' } };
      }

      await tx.submission.create({
        data: {
          teamId,
          problemId: lock.problemId,
          rawInput,
          normalizedInput: evaluation.normalizedInput,
          status: evaluation.outcome,
          submittedAt: now,
          ipAddress: req.ip ?? null,
        },
      });

      return {
        status: 200 as const,
        body: {
          outcome: 'CORRECT' as const,
          solvedAt: now.toISOString(),
          wrongCount: lock.wrongCount,
          finalFlags,
          serverTime: now.toISOString(),
        },
      };
    },
    { maxWait: 10000, timeout: 15000 }
  );

  if (result.status === 200) {
    getIO()?.to(`team:${teamId}`).emit('team:submission_result', {
      setId,
      ...result.body,
    });
    void broadcastLeaderboard();
  }

  res.status(result.status).json(result.body);
});

router.get('/leaderboard', async (_req, res) => {
  const eventState = await getCachedEventState();
  const published = Boolean(eventState?.leaderboardPublished);
  const leaderboard = published ? await computePhase1Leaderboard() : [];

  res.json({
    published,
    currentPhase: eventState?.currentPhase ?? 'LOBBY',
    leaderboard,
    serverTime: new Date().toISOString(),
  });
});

export default router;
