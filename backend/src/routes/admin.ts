import { Router } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../db/prisma';
import { requireAuth, requireAdmin, invalidateTeamStatusCache } from '../middleware/auth';
import { evaluateAnswer } from '../engine/validation';
import { calculateSetFlags } from '../engine/scoring';
import { broadcastLeaderboard, computePhase1Leaderboard } from '../services/leaderboard';
import {
  clearGameTimers,
  GAME_DURATION_MS,
  pickPhase2Problem,
  scheduleGameTimeout,
  scheduleVoteTimeout,
  VOTE_DURATION_MS,
} from '../services/knockout';
import { getIO } from '../sockets';
import { buildCredentialsEmail, isMailerConfigured, sendCredentialsEmail } from '../services/mailer';
import { decryptSecret, encryptSecret } from '../utils/crypto';
import { invalidateEventStateCache, getCachedEventState } from '../services/eventStateCache';

const router = Router();

router.use(requireAuth, requireAdmin);

const QF_PAIRINGS: Array<{ slot: number; aIdx: number; bIdx: number }> = [
  { slot: 1, aIdx: 0, bIdx: 7 },
  { slot: 2, aIdx: 3, bIdx: 4 },
  { slot: 3, aIdx: 1, bIdx: 6 },
  { slot: 4, aIdx: 2, bIdx: 5 },
];

async function seedQuarterFinalsBracket(seededIds: string[]) {
  const created = await prisma.$transaction(async (tx) => {
    await tx.knockoutMatch.deleteMany({});
    const matches = [];
    for (const p of QF_PAIRINGS) {
      const m = await tx.knockoutMatch.create({
        data: {
          round: 'QF',
          bracketSlot: p.slot,
          teamAId: seededIds[p.aIdx],
          teamBId: seededIds[p.bIdx],
          teamASeed: p.aIdx + 1,
          teamBSeed: p.bIdx + 1,
          bestOf: 3,
          status: 'PENDING',
        },
      });
      matches.push(m);
    }
    return matches;
  });

  getIO()?.to('global').emit('bracket:updated', { matches: created });
  return created;
}

function slugifyUsername(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20);
  const suffix = crypto.randomBytes(2).toString('hex');
  return `${base || 'team'}-${suffix}`;
}

function generatePassword(): string {
  // Readable 10-char password avoiding ambiguous chars
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(10);
  let out = '';
  for (let i = 0; i < 10; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

// ==========================================
// 1. TEAMS & UNSTOP IMPORT
// ==========================================

const importTeamRowSchema = z.object({
  teamName: z.string().min(1, 'Missing team name'),
  leaderName: z.string().min(1, 'Missing leader name'),
  leaderEmail: z.string().email('Invalid leader email'),
  leaderPhone: z.string().min(1, 'Missing leader phone'),
  leaderCollege: z.string().default(''),
  members: z
    .array(
      z.object({
        name: z.string().min(1),
        college: z.string().default(''),
        email: z.string().default(''),
        phone: z.string().default(''),
      })
    )
    .default([]),
});

const importTeamsSchema = z.object({
  teams: z.array(z.unknown()).min(1),
});

router.post('/teams/import', async (req, res) => {
  const parsed = importTeamsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid teams payload', details: parsed.error.flatten() });
    return;
  }

  const existingTeams = await prisma.team.findMany({
    select: { teamName: true },
  });
  const seenNames = new Set(existingTeams.map((e) => e.teamName));

  const credentials: Array<{
    teamName: string;
    username: string;
    password: string;
    leaderEmail: string;
  }> = [];
  const skipped: Array<{ teamName: string; reason: string }> = [];
  const pending: Array<{
    teamName: string;
    username: string;
    password: string;
    encryptedPassword: string;
    leaderName: string;
    leaderEmail: string;
    leaderPhone: string;
    leaderCollege: string;
    membersJson: z.infer<typeof importTeamRowSchema>['members'];
  }> = [];

  for (let i = 0; i < parsed.data.teams.length; i += 1) {
    const rawRow = parsed.data.teams[i];
    const rowParsed = importTeamRowSchema.safeParse(rawRow);
    if (!rowParsed.success) {
      const rawName =
        typeof rawRow === 'object' && rawRow !== null && 'teamName' in rawRow
          ? String((rawRow as { teamName?: unknown }).teamName || `Row ${i + 1}`)
          : `Row ${i + 1}`;
      const firstIssue = rowParsed.error.issues[0]?.message || 'Invalid row data';
      skipped.push({ teamName: rawName, reason: firstIssue });
      continue;
    }

    const t = rowParsed.data;
    const cleanName = t.teamName.trim();
    if (seenNames.has(cleanName)) {
      skipped.push({ teamName: t.teamName, reason: 'Team name already exists' });
      continue;
    }
    seenNames.add(cleanName);

    const username = slugifyUsername(cleanName);
    const password = generatePassword();
    const encryptedPassword = encryptSecret(password);
    const cleanEmail = t.leaderEmail.trim();

    pending.push({
      teamName: cleanName,
      username,
      password,
      encryptedPassword,
      leaderName: t.leaderName.trim(),
      leaderEmail: cleanEmail,
      leaderPhone: t.leaderPhone.trim(),
      leaderCollege: t.leaderCollege.trim(),
      membersJson: t.members,
    });

    credentials.push({
      teamName: cleanName,
      username,
      password,
      leaderEmail: cleanEmail,
    });
  }

  if (pending.length > 0) {
    const hashes = await Promise.all(pending.map((p) => bcrypt.hash(p.password, 6)));
    await prisma.team.createMany({
      data: pending.map((p, idx) => ({
        teamName: p.teamName,
        username: p.username,
        passwordHash: hashes[idx],
        encryptedPassword: p.encryptedPassword,
        role: 'TEAM',
        status: 'ELIGIBLE',
        leaderName: p.leaderName,
        leaderEmail: p.leaderEmail,
        leaderPhone: p.leaderPhone,
        leaderCollege: p.leaderCollege,
        membersJson: p.membersJson,
      })),
      skipDuplicates: true,
    });
  }

  res.status(201).json({
    importedCount: credentials.length,
    skippedCount: skipped.length,
    credentials,
    skipped,
  });
});

router.get('/teams', async (_req, res) => {
  const rows = await prisma.team.findMany({
    where: { role: 'TEAM' },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      teamName: true,
      username: true,
      encryptedPassword: true,
      status: true,
      leaderName: true,
      leaderEmail: true,
      leaderPhone: true,
      leaderCollege: true,
      membersJson: true,
      credentialsSentAt: true,
      lastLoginAt: true,
      createdAt: true,
    },
  });

  const teams = rows.map(({ encryptedPassword, ...rest }) => ({
    ...rest,
    password: decryptSecret(encryptedPassword),
  }));

  res.json({ teams });
});

const updateTeamSchema = z.object({
  teamName: z.string().min(1).optional(),
  status: z.enum(['ELIGIBLE', 'DISQUALIFIED', 'WITHDRAWN']).optional(),
});

router.patch('/teams/:teamId', async (req, res) => {
  const parsed = updateTeamSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid team update payload' });
    return;
  }

  const teamId = String(req.params.teamId);
  const updated = await prisma.team.update({
    where: { id: teamId },
    data: {
      ...(parsed.data.teamName ? { teamName: parsed.data.teamName.trim() } : {}),
      ...(parsed.data.status ? { status: parsed.data.status } : {}),
    },
    select: {
      id: true,
      teamName: true,
      username: true,
      status: true,
    },
  });

  if (parsed.data.status) {
    invalidateTeamStatusCache(teamId);
    getIO()?.to(`team:${teamId}`).emit('team:status_changed', { status: parsed.data.status });
    void broadcastLeaderboard();

    // Rule 6.5 (before Phase 2) vs Rule 10.4 (during Phase 2)
    if (parsed.data.status === 'DISQUALIFIED' || parsed.data.status === 'WITHDRAWN') {
      const [eventState, allMatches, totalGames] = await Promise.all([
        getCachedEventState(),
        prisma.knockoutMatch.findMany({
          select: { id: true, round: true, status: true },
        }),
        prisma.knockoutGame.count(),
      ]);

      const isPrePhase2PendingBracket =
        eventState?.currentPhase !== 'PHASE2' &&
        allMatches.length > 0 &&
        totalGames === 0 &&
        allMatches.every((m) => m.round === 'QF' && m.status === 'PENDING');

      if (isPrePhase2PendingBracket) {
        const standings = await computePhase1Leaderboard();
        if (standings.length >= 8) {
          await seedQuarterFinalsBracket(standings.slice(0, 8).map((s) => s.teamId));
        } else {
          await prisma.knockoutMatch.deleteMany({});
          getIO()?.to('global').emit('bracket:updated', { matches: [] });
        }
      } else {
        const activeMatches = await prisma.knockoutMatch.findMany({
          where: {
            status: { not: 'COMPLETED' },
            OR: [{ teamAId: teamId }, { teamBId: teamId }],
          },
          include: {
            games: { where: { status: { in: ['VOTING', 'PLAYING'] } } },
          },
        });

        for (const m of activeMatches) {
          for (const g of m.games) {
            clearGameTimers(g.id);
          }
          await prisma.knockoutGame.updateMany({
            where: { matchId: m.id, status: { in: ['VOTING', 'PLAYING'] } },
            data: { status: 'UNSOLVED' },
          });
          const opponentId = m.teamAId === teamId ? m.teamBId : m.teamAId;
          const completed = await prisma.knockoutMatch.update({
            where: { id: m.id },
            data: { status: 'COMPLETED', winnerId: opponentId },
          });
          getIO()?.to(`match:${m.id}`).to('global').emit('match:game_ended', {
            matchId: m.id,
            outcome: 'DISQUALIFIED_ADVANCE',
            winnerTeamId: opponentId,
            match: completed,
            serverTime: new Date().toISOString(),
          });
        }
      }
    }
  }

  res.json({ team: updated });
});

router.delete('/teams', async (_req, res) => {
  const state = await prisma.eventState.findUnique({ where: { id: 'singleton' } });
  const phase = state?.currentPhase ?? 'LOBBY';
  if (phase !== 'LOBBY') {
    res.status(403).json({
      error: `Cannot delete all teams while event is in ${phase} phase. Switch back to LOBBY first.`,
    });
    return;
  }

  const deleted = await prisma.team.deleteMany({
    where: { role: 'TEAM' },
  });

  void broadcastLeaderboard();
  res.json({ deletedCount: deleted.count });
});

router.get('/teams/email-preview', (req, res) => {
  const teamName = String(req.query.teamName || 'Sample Team');
  const username = String(req.query.username || 'sample-team-1a2b');
  const password = String(req.query.password || 'AbCd2345Xy');

  const preview = buildCredentialsEmail({ teamName, username, password });
  res.json({
    configured: isMailerConfigured(),
    ...preview,
  });
});

router.post('/teams/send-credentials', async (req, res) => {
  if (!isMailerConfigured()) {
    res.status(400).json({
      error: 'SMTP is not configured. Add SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS to backend/.env',
    });
    return;
  }

  const schema = z.object({
    teamIds: z.array(z.string()).optional(),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid send-credentials payload' });
    return;
  }

  const targets = await prisma.team.findMany({
    where: {
      role: 'TEAM',
      status: 'ELIGIBLE',
      ...(parsed.data.teamIds && parsed.data.teamIds.length > 0
        ? { id: { in: parsed.data.teamIds } }
        : { credentialsSentAt: null }),
    },
  });

  if (targets.length === 0) {
    res.json({ sentCount: 0, failedCount: 0, failed: [], message: 'No pending teams to email.' });
    return;
  }

  let sentCount = 0;
  const failed: Array<{ teamName: string; email: string; error: string }> = [];

  for (const team of targets) {
    const password = decryptSecret(team.encryptedPassword);
    if (!password) {
      failed.push({
        teamName: team.teamName,
        email: team.leaderEmail,
        error: 'Stored password unavailable',
      });
      continue;
    }

    try {
      await sendCredentialsEmail({
        to: team.leaderEmail,
        teamName: team.teamName,
        username: team.username,
        password,
      });
      await prisma.team.update({
        where: { id: team.id },
        data: { credentialsSentAt: new Date() },
      });
      sentCount += 1;
    } catch (err) {
      failed.push({
        teamName: team.teamName,
        email: team.leaderEmail,
        error: err instanceof Error ? err.message : 'Failed to send',
      });
    }
  }

  res.json({ sentCount, failedCount: failed.length, failed });
});

// ==========================================
// 2. EVENT STATE & PHASE 1 TIMER CONTROLS
// ==========================================

router.get('/event', async (_req, res) => {
  const [eventState, announcements] = await Promise.all([
    prisma.eventState.upsert({
      where: { id: 'singleton' },
      update: {},
      create: { id: 'singleton' },
    }),
    prisma.announcement.findMany({ orderBy: { createdAt: 'desc' }, take: 50 }),
  ]);
  res.json({ eventState, announcements, serverTime: new Date().toISOString() });
});

const updateEventSchema = z.object({
  currentPhase: z.enum(['LOBBY', 'PHASE1', 'BREAK', 'PHASE2', 'FINISHED']).optional(),
  phase1DurationMinutes: z.number().int().positive().optional(),
  aiAllowedInFinal: z.boolean().optional(),
  leaderboardPublished: z.boolean().optional(),
});

router.patch('/event', async (req, res) => {
  const parsed = updateEventSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid event update payload' });
    return;
  }

  const now = new Date();
  const data: Record<string, unknown> = {};

  if (parsed.data.currentPhase !== undefined) {
    data.currentPhase = parsed.data.currentPhase;
    if (parsed.data.currentPhase === 'PHASE1') {
      const durationMs = (parsed.data.phase1DurationMinutes ?? 120) * 60 * 1000;
      data.phase1StartsAt = now;
      data.phase1EndsAt = new Date(now.getTime() + durationMs);
      data.phase1PausedAt = null;
      data.phase1TotalPausedMs = 0;
    } else {
      data.phase1StartsAt = null;
      data.phase1EndsAt = null;
      data.phase1PausedAt = null;
      data.phase1TotalPausedMs = 0;
    }
  }
  if (parsed.data.aiAllowedInFinal !== undefined) {
    data.aiAllowedInFinal = parsed.data.aiAllowedInFinal;
  }
  if (parsed.data.leaderboardPublished !== undefined) {
    data.leaderboardPublished = parsed.data.leaderboardPublished;
  }

  const eventState = await prisma.eventState.upsert({
    where: { id: 'singleton' },
    update: data,
    create: { id: 'singleton', ...data },
  });
  invalidateEventStateCache();

  getIO()?.to('global').emit('event:updated', {
    eventState,
    serverTime: now.toISOString(),
  });

  if (parsed.data.leaderboardPublished !== undefined) {
    void broadcastLeaderboard();
  }

  res.json({ eventState, serverTime: now.toISOString() });
});

router.get('/leaderboard', async (_req, res) => {
  const [eventState, leaderboard] = await Promise.all([
    prisma.eventState.upsert({
      where: { id: 'singleton' },
      update: {},
      create: { id: 'singleton' },
    }),
    computePhase1Leaderboard(),
  ]);
  res.json({
    eventState,
    leaderboard,
    serverTime: new Date().toISOString(),
  });
});

router.post('/phase1/pause', async (_req, res) => {
  const state = await prisma.eventState.findUnique({ where: { id: 'singleton' } });
  if (!state || state.currentPhase !== 'PHASE1') {
    res.status(400).json({ error: 'Phase 1 is not active' });
    return;
  }
  if (state.phase1PausedAt) {
    res.status(400).json({ error: 'Phase 1 is already paused' });
    return;
  }

  const now = new Date();
  const eventState = await prisma.eventState.update({
    where: { id: 'singleton' },
    data: { phase1PausedAt: now },
  });
  invalidateEventStateCache();

  getIO()?.to('global').emit('event:updated', {
    eventState,
    serverTime: now.toISOString(),
  });

  res.json({ eventState, serverTime: now.toISOString() });
});

router.post('/phase1/resume', async (_req, res) => {
  const state = await prisma.eventState.findUnique({ where: { id: 'singleton' } });
  if (!state || !state.phase1PausedAt) {
    res.status(400).json({ error: 'Phase 1 is not paused' });
    return;
  }

  const now = new Date();
  const pausedMs = now.getTime() - state.phase1PausedAt.getTime();
  const newEndsAt = state.phase1EndsAt ? new Date(state.phase1EndsAt.getTime() + pausedMs) : null;

  const eventState = await prisma.eventState.update({
    where: { id: 'singleton' },
    data: {
      phase1PausedAt: null,
      phase1EndsAt: newEndsAt,
      phase1TotalPausedMs: state.phase1TotalPausedMs + pausedMs,
    },
  });
  invalidateEventStateCache();

  getIO()?.to('global').emit('event:updated', {
    eventState,
    serverTime: now.toISOString(),
  });

  res.json({ eventState, serverTime: now.toISOString() });
});

router.post('/phase1/extend', async (req, res) => {
  const parsed = z.object({ minutes: z.number().int().min(1).max(180) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'minutes must be an integer between 1 and 180' });
    return;
  }

  const state = await prisma.eventState.findUnique({ where: { id: 'singleton' } });
  if (!state || !state.phase1EndsAt) {
    res.status(400).json({ error: 'Phase 1 timer is not initialized' });
    return;
  }

  const now = new Date();
  const newEndsAt = new Date(state.phase1EndsAt.getTime() + parsed.data.minutes * 60 * 1000);
  const eventState = await prisma.eventState.update({
    where: { id: 'singleton' },
    data: { phase1EndsAt: newEndsAt },
  });
  invalidateEventStateCache();

  getIO()?.to('global').emit('event:updated', {
    eventState,
    serverTime: now.toISOString(),
  });

  res.json({ eventState, serverTime: now.toISOString() });
});

// ==========================================
// 3. PROBLEM SETS, PROBLEMS & RE-SCORING
// ==========================================

router.get('/sets', async (_req, res) => {
  const sets = await prisma.problemSet.findMany({
    orderBy: { setNumber: 'asc' },
    include: {
      problems: { orderBy: { tier: 'asc' } },
    },
  });
  const phase2Problems = await prisma.problem.findMany({
    where: { phase: 'PHASE2' },
    orderBy: [{ knockoutRound: 'asc' }, { category: 'asc' }, { difficultyLevel: 'asc' }],
  });
  res.json({ sets, phase2Problems });
});

router.post('/sets', async (req, res) => {
  const schema = z.object({
    setNumber: z.number().int().min(1).max(10),
    topic: z.string().min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid set payload' });
    return;
  }

  const set = await prisma.problemSet.upsert({
    where: { setNumber: parsed.data.setNumber },
    update: { topic: parsed.data.topic.trim() },
    create: { setNumber: parsed.data.setNumber, topic: parsed.data.topic.trim() },
  });

  res.status(201).json({ set });
});

router.patch('/sets/:setId', async (req, res) => {
  const schema = z.object({
    setNumber: z.number().int().min(1).max(10).optional(),
    topic: z.string().min(1).optional(),
    isVoided: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid set update payload' });
    return;
  }

  const set = await prisma.problemSet.update({
    where: { id: String(req.params.setId) },
    data: {
      ...(parsed.data.setNumber !== undefined ? { setNumber: parsed.data.setNumber } : {}),
      ...(parsed.data.topic !== undefined ? { topic: parsed.data.topic.trim() } : {}),
      ...(parsed.data.isVoided !== undefined ? { isVoided: parsed.data.isVoided } : {}),
    },
  });

  if (parsed.data.isVoided !== undefined) {
    void broadcastLeaderboard();
  }

  res.json({ set });
});

router.delete('/sets/:setId', async (req, res) => {
  const state = await prisma.eventState.findUnique({ where: { id: 'singleton' } });
  const phase = state?.currentPhase ?? 'LOBBY';
  if (phase !== 'LOBBY') {
    res.status(403).json({
      error: `Cannot delete sets while event is in ${phase}. Use Void instead.`,
    });
    return;
  }

  const setId = String(req.params.setId);
  await prisma.problemSet.delete({
    where: { id: setId },
  });

  void broadcastLeaderboard();
  res.json({ ok: true });
});

const problemSchema = z.object({
  phase: z.enum(['PHASE1', 'PHASE2']),
  setId: z.string().nullable().optional(),
  tier: z.enum(['A', 'B', 'C']).nullable().optional(),
  knockoutRound: z.enum(['QF', 'SF', 'FINAL']).nullable().optional(),
  category: z.string().nullable().optional(),
  difficultyLevel: z.number().int().min(1).default(1),
  weight: z.number().int().min(0).default(0),
  title: z.string().min(1),
  statementMd: z.string().min(1),
  answerType: z.enum(['INTEGER', 'DECIMAL', 'STRING']),
  decimalPrecision: z.number().int().min(0).nullable().optional(),
  caseSensitive: z.boolean().default(false),
  acceptedAnswers: z.array(z.string().min(1)).min(1),
});

router.post('/problems', async (req, res) => {
  const parsed = problemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid problem payload', details: parsed.error.flatten() });
    return;
  }

  const problem = await prisma.problem.create({
    data: {
      ...parsed.data,
      setId: parsed.data.setId ?? null,
      tier: parsed.data.tier ?? null,
      knockoutRound: parsed.data.knockoutRound ?? null,
      category: parsed.data.category ?? null,
      decimalPrecision: parsed.data.decimalPrecision ?? null,
    },
  });

  res.status(201).json({ problem });
});

router.patch('/problems/:problemId', async (req, res) => {
  const parsed = problemSchema.partial().extend({ isVoided: z.boolean().optional() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid problem update payload' });
    return;
  }

  const problem = await prisma.problem.update({
    where: { id: String(req.params.problemId) },
    data: parsed.data,
  });

  if (parsed.data.isVoided !== undefined) {
    void broadcastLeaderboard();
  }

  res.json({ problem });
});

router.delete('/problems/:problemId', async (req, res) => {
  const state = await prisma.eventState.findUnique({ where: { id: 'singleton' } });
  const phase = state?.currentPhase ?? 'LOBBY';
  if (phase !== 'LOBBY') {
    res.status(403).json({
      error: `Cannot delete problems while event is in ${phase}. Use Void instead.`,
    });
    return;
  }

  const problemId = String(req.params.problemId);
  const existing = await prisma.problem.findUnique({
    where: { id: problemId },
    select: { phase: true },
  });

  if (!existing) {
    res.status(404).json({ error: 'Problem not found' });
    return;
  }

  await prisma.problem.delete({
    where: { id: problemId },
  });

  if (existing.phase === 'PHASE1') {
    void broadcastLeaderboard();
  }

  res.json({ ok: true });
});

/**
 * POST /api/admin/problems/:problemId/rescore
 * Re-evaluates all submissions for a problem (Rule 11.3: accepting multiple valid answers / fixing wrong answer)
 * and recomputes TeamSetLock scores for Phase 1.
 */
router.post('/problems/:problemId/rescore', async (req, res) => {
  const problemId = String(req.params.problemId);
  const problem = await prisma.problem.findUnique({ where: { id: problemId } });

  if (!problem) {
    res.status(404).json({ error: 'Problem not found' });
    return;
  }

  const submissions = await prisma.submission.findMany({
    where: { problemId, status: { not: 'VOIDED' } },
    orderBy: { submittedAt: 'asc' },
  });

  const statsByTeam = new Map<string, { wrongCount: number; solvedAt: Date | null }>();

  await prisma.$transaction(async (tx) => {
    for (const sub of submissions) {
      const teamStat = statsByTeam.get(sub.teamId) ?? { wrongCount: 0, solvedAt: null };

      // Ignore submissions after the team's earliest correct answer
      if (teamStat.solvedAt) {
        continue;
      }

      const evaluation = evaluateAnswer(sub.rawInput, {
        answerType: problem.answerType,
        decimalPrecision: problem.decimalPrecision,
        caseSensitive: problem.caseSensitive,
        acceptedAnswers: problem.acceptedAnswers,
      });

      if (evaluation.outcome !== sub.status || evaluation.normalizedInput !== sub.normalizedInput) {
        await tx.submission.update({
          where: { id: sub.id },
          data: {
            status: evaluation.outcome,
            normalizedInput: evaluation.normalizedInput,
          },
        });
      }

      if (evaluation.outcome === 'WRONG') {
        teamStat.wrongCount += 1;
      } else if (evaluation.outcome === 'CORRECT') {
        teamStat.solvedAt = sub.submittedAt;
      }

      statsByTeam.set(sub.teamId, teamStat);
    }

    if (problem.phase === 'PHASE1') {
      const locks = await tx.teamSetLock.findMany({ where: { problemId } });
      for (const lock of locks) {
        const stat = statsByTeam.get(lock.teamId) ?? { wrongCount: 0, solvedAt: null };
        const finalFlags = calculateSetFlags(problem.weight, stat.solvedAt !== null, stat.wrongCount);
        await tx.teamSetLock.update({
          where: { id: lock.id },
          data: {
            wrongCount: stat.wrongCount,
            solvedAt: stat.solvedAt,
            finalFlags,
          },
        });
      }
    }
  });

  if (problem.phase === 'PHASE1') {
    await broadcastLeaderboard();
  }

  res.json({ ok: true, rescoredSubmissions: submissions.length });
});

// ==========================================
// 4. PHASE 2 KNOCKOUT BRACKET & MATCH CONTROLS
// ==========================================

router.post('/phase2/seed', async (req, res) => {
  const schema = z.object({
    teamIds: z.array(z.string()).length(8).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid seed payload' });
    return;
  }

  let seededIds = parsed.data.teamIds;
  if (seededIds) {
    if (new Set(seededIds).size !== 8) {
      res.status(400).json({ error: 'teamIds must contain 8 unique team IDs' });
      return;
    }
    const validCount = await prisma.team.count({
      where: {
        id: { in: seededIds },
        role: 'TEAM',
        status: 'ELIGIBLE',
      },
    });
    if (validCount !== 8) {
      res.status(400).json({ error: 'All 8 seeded teams must be eligible TEAM accounts' });
      return;
    }
  } else {
    const standings = await computePhase1Leaderboard();
    if (standings.length < 8) {
      res.status(400).json({ error: `Need at least 8 active teams, found ${standings.length}` });
      return;
    }
    seededIds = standings.slice(0, 8).map((s) => s.teamId);
  }

  const created = await seedQuarterFinalsBracket(seededIds);
  res.status(201).json({ matches: created });
});

router.delete('/phase2/seed', async (_req, res) => {
  const activeGames = await prisma.knockoutGame.findMany({
    select: { id: true },
  });
  for (const g of activeGames) {
    clearGameTimers(g.id);
  }

  const deleted = await prisma.knockoutMatch.deleteMany({});
  getIO()?.to('global').emit('bracket:updated', { matches: [] });
  res.json({ deletedCount: deleted.count });
});

router.post('/phase2/advance', async (req, res) => {
  const schema = z.object({
    fromRound: z.enum(['QF', 'SF']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'fromRound must be QF or SF' });
    return;
  }

  const { fromRound } = parsed.data;
  const sourceMatches = await prisma.knockoutMatch.findMany({
    where: { round: fromRound },
    orderBy: { bracketSlot: 'asc' },
  });

  if (sourceMatches.length === 0) {
    res.status(400).json({ error: `No ${fromRound} matches found. Seed the bracket first.` });
    return;
  }

  if (sourceMatches.some((m) => m.status !== 'COMPLETED' || !m.winnerId)) {
    res.status(400).json({ error: `All ${fromRound} matches must be completed before advancing` });
    return;
  }

  const nextRound = fromRound === 'QF' ? 'SF' : 'FINAL';
  const bestOf = nextRound === 'FINAL' ? 5 : 3;

  const existingNext = await prisma.knockoutMatch.findMany({
    where: { round: nextRound },
    select: { status: true },
  });
  if (existingNext.some((m) => m.status !== 'PENDING')) {
    res.status(409).json({
      error: `Cannot overwrite ${nextRound}: matches have already started or completed`,
    });
    return;
  }

  const created = await prisma.$transaction(async (tx) => {
    await tx.knockoutMatch.deleteMany({ where: { round: nextRound } });
    const matches = [];
    for (let i = 0; i < sourceMatches.length; i += 2) {
      const m1 = sourceMatches[i];
      const m2 = sourceMatches[i + 1];
      const seedA = m1.winnerId === m1.teamAId ? m1.teamASeed : m1.teamBSeed;
      const seedB = m2.winnerId === m2.teamAId ? m2.teamASeed : m2.teamBSeed;

      const m = await tx.knockoutMatch.create({
        data: {
          round: nextRound,
          bracketSlot: i / 2 + 1,
          teamAId: m1.winnerId!,
          teamBId: m2.winnerId!,
          teamASeed: seedA,
          teamBSeed: seedB,
          bestOf,
          status: 'PENDING',
        },
      });
      matches.push(m);
    }
    return matches;
  });

  getIO()?.to('global').emit('bracket:updated', { matches: created });
  res.status(201).json({ matches: created });
});

router.post('/phase2/matches/:matchId/start-game', async (req, res) => {
  const schema = z.object({
    offeredCategories: z.array(z.string().min(1)).length(3),
    isTiebreak: z.boolean().default(false),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'offeredCategories must contain 3 categories' });
    return;
  }

  const matchId = String(req.params.matchId);
  const match = await prisma.knockoutMatch.findUnique({
    where: { id: matchId },
    include: { games: { orderBy: { gameNumber: 'asc' } } },
  });

  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  if (match.status === 'COMPLETED') {
    res.status(400).json({ error: 'Match is already completed' });
    return;
  }
  if (match.games.some((g) => g.status === 'VOTING' || g.status === 'PLAYING')) {
    res.status(400).json({ error: 'Match already has an active game' });
    return;
  }

  // Enforce Rule 7.3.4: No repeat categories in a match
  const playedCategories = new Set(
    match.games
      .filter((g) => g.status !== 'REPLAYED' && g.chosenCategory)
      .map((g) => g.chosenCategory!)
  );
  const repeated = parsed.data.offeredCategories.filter((c) => playedCategories.has(c));
  if (repeated.length > 0) {
    res.status(400).json({ error: `Categories already played in this match: ${repeated.join(', ')}` });
    return;
  }

  // Ensure every offered category has at least 1 unused problem for this round
  const usedProblemIds = match.games
    .map((g) => g.problemId)
    .filter((id): id is string => Boolean(id));
  for (const cat of parsed.data.offeredCategories) {
    const available = await pickPhase2Problem(cat, match.round, usedProblemIds);
    if (!available) {
      res.status(400).json({
        error: `No unused Phase 2 problem available for category "${cat}" in round ${match.round}`,
      });
      return;
    }
  }

  const now = new Date();
  const voteEndsAt = new Date(now.getTime() + VOTE_DURATION_MS);
  const nextGameNumber = match.games.length + 1;

  const game = await prisma.knockoutGame.create({
    data: {
      matchId,
      gameNumber: nextGameNumber,
      isTiebreak: parsed.data.isTiebreak,
      offeredCategories: parsed.data.offeredCategories,
      voteEndsAt,
      status: 'VOTING',
    },
  });

  await prisma.knockoutMatch.update({
    where: { id: matchId },
    data: { status: 'VOTING' },
  });

  scheduleVoteTimeout(game.id, VOTE_DURATION_MS);

  getIO()?.to(`match:${matchId}`).to('global').emit('match:vote_started', {
    matchId,
    gameId: game.id,
    gameNumber: nextGameNumber,
    isTiebreak: game.isTiebreak,
    offeredCategories: parsed.data.offeredCategories,
    voteEndsAt: voteEndsAt.toISOString(),
    serverTime: now.toISOString(),
  });

  res.status(201).json({ game, serverTime: now.toISOString() });
});

router.post('/phase2/matches/:matchId/pause', async (req, res) => {
  const matchId = String(req.params.matchId);
  const game = await prisma.knockoutGame.findFirst({
    where: { matchId, status: { in: ['VOTING', 'PLAYING'] } },
  });

  if (!game || game.pausedAt) {
    res.status(400).json({ error: 'No running game or vote to pause' });
    return;
  }

  const now = new Date();
  clearGameTimers(game.id);

  await prisma.knockoutGame.update({
    where: { id: game.id },
    data: { pausedAt: now },
  });
  await prisma.knockoutMatch.update({
    where: { id: matchId },
    data: { status: 'PAUSED' },
  });

  getIO()?.to(`match:${matchId}`).to('global').emit('match:paused', {
    matchId,
    gameId: game.id,
    pausedAt: now.toISOString(),
    serverTime: now.toISOString(),
  });

  res.json({ ok: true, pausedAt: now.toISOString() });
});

router.post('/phase2/matches/:matchId/resume', async (req, res) => {
  const matchId = String(req.params.matchId);
  const game = await prisma.knockoutGame.findFirst({
    where: { matchId, status: { in: ['VOTING', 'PLAYING'] } },
  });

  if (!game || !game.pausedAt) {
    res.status(400).json({ error: 'No paused game or vote to resume' });
    return;
  }

  const now = new Date();
  const pausedMs = now.getTime() - game.pausedAt.getTime();

  if (game.status === 'VOTING' && game.voteEndsAt) {
    const newVoteEndsAt = new Date(game.voteEndsAt.getTime() + pausedMs);
    await prisma.knockoutGame.update({
      where: { id: game.id },
      data: { pausedAt: null, voteEndsAt: newVoteEndsAt },
    });
    await prisma.knockoutMatch.update({
      where: { id: matchId },
      data: { status: 'VOTING' },
    });
    scheduleVoteTimeout(game.id, newVoteEndsAt.getTime() - now.getTime());

    getIO()?.to(`match:${matchId}`).to('global').emit('match:resumed', {
      matchId,
      gameId: game.id,
      voteEndsAt: newVoteEndsAt.toISOString(),
      serverTime: now.toISOString(),
    });
    res.json({ ok: true, voteEndsAt: newVoteEndsAt.toISOString() });
    return;
  }

  if (!game.problemEndsAt) {
    res.status(400).json({ error: 'Game timer is not initialized' });
    return;
  }

  const newEndsAt = new Date(game.problemEndsAt.getTime() + pausedMs);

  await prisma.knockoutGame.update({
    where: { id: game.id },
    data: { pausedAt: null, problemEndsAt: newEndsAt },
  });
  await prisma.knockoutMatch.update({
    where: { id: matchId },
    data: { status: 'IN_PROGRESS' },
  });

  scheduleGameTimeout(game.id, newEndsAt.getTime() - now.getTime());

  getIO()?.to(`match:${matchId}`).to('global').emit('match:resumed', {
    matchId,
    gameId: game.id,
    problemEndsAt: newEndsAt.toISOString(),
    serverTime: now.toISOString(),
  });

  res.json({ ok: true, problemEndsAt: newEndsAt.toISOString() });
});

router.post('/phase2/matches/:matchId/extend', async (req, res) => {
  const parsed = z.object({ minutes: z.number().int().min(1).max(30) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'minutes must be between 1 and 30' });
    return;
  }

  const matchId = String(req.params.matchId);
  const game = await prisma.knockoutGame.findFirst({
    where: { matchId, status: 'PLAYING' },
  });

  if (!game || !game.problemEndsAt) {
    res.status(400).json({ error: 'No active game to extend' });
    return;
  }

  const now = new Date();
  const newEndsAt = new Date(game.problemEndsAt.getTime() + parsed.data.minutes * 60 * 1000);

  await prisma.knockoutGame.update({
    where: { id: game.id },
    data: { problemEndsAt: newEndsAt },
  });

  if (!game.pausedAt) {
    scheduleGameTimeout(game.id, newEndsAt.getTime() - now.getTime());
  }

  getIO()?.to(`match:${matchId}`).to('global').emit('match:extended', {
    matchId,
    gameId: game.id,
    problemEndsAt: newEndsAt.toISOString(),
    serverTime: now.toISOString(),
  });

  res.json({ ok: true, problemEndsAt: newEndsAt.toISOString() });
});

router.post('/phase2/matches/:matchId/replay', async (req, res) => {
  const matchId = String(req.params.matchId);
  const match = await prisma.knockoutMatch.findUnique({
    where: { id: matchId },
    include: { games: { orderBy: { gameNumber: 'desc' }, take: 1 } },
  });

  if (!match || match.games.length === 0) {
    res.status(404).json({ error: 'No game found to replay' });
    return;
  }

  const lastGame = match.games[0];
  if (lastGame.status === 'REPLAYED') {
    res.status(409).json({ error: 'Last game has already been marked REPLAYED' });
    return;
  }
  clearGameTimers(lastGame.id);

  await prisma.$transaction(async (tx) => {
    const updatedGame = await tx.knockoutGame.updateMany({
      where: { id: lastGame.id, status: { not: 'REPLAYED' } },
      data: { status: 'REPLAYED', winnerTeamId: null },
    });
    if (updatedGame.count === 0) return;

    if (lastGame.status === 'SOLVED' && lastGame.winnerTeamId) {
      const isTeamA = lastGame.winnerTeamId === match.teamAId;
      await tx.knockoutMatch.update({
        where: { id: matchId },
        data: {
          ...(isTeamA ? { teamAScore: { decrement: 1 } } : { teamBScore: { decrement: 1 } }),
          status: 'PENDING',
          winnerId: null,
        },
      });
    } else {
      await tx.knockoutMatch.update({
        where: { id: matchId },
        data: { status: 'PENDING', winnerId: null },
      });
    }
  });

  getIO()?.to(`match:${matchId}`).to('global').emit('match:replayed', {
    matchId,
    gameId: lastGame.id,
    serverTime: new Date().toISOString(),
  });

  res.json({ ok: true, replayedGameId: lastGame.id });
});

// ==========================================
// 5. ANNOUNCEMENTS & AUDIT LOGS
// ==========================================

router.get('/announcements', async (_req, res) => {
  const announcements = await prisma.announcement.findMany({
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  res.json({ announcements });
});

router.post('/announcements', async (req, res) => {
  const schema = z.object({
    title: z.string().min(1),
    bodyMd: z.string().min(1),
    targetPhase: z.enum(['ALL', 'PHASE1', 'PHASE2']).default('ALL'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid announcement' });
    return;
  }

  const announcement = await prisma.announcement.create({
    data: parsed.data,
  });

  getIO()?.to('global').emit('announcement:new', { announcement });
  res.status(201).json({ announcement });
});

router.delete('/announcements/:announcementId', async (req, res) => {
  const announcementId = String(req.params.announcementId);
  await prisma.announcement.delete({
    where: { id: announcementId },
  });

  getIO()?.to('global').emit('announcement:deleted', { announcementId });
  res.json({ ok: true });
});

router.get('/submissions', async (req, res) => {
  const teamId = req.query.teamId as string | undefined;
  const problemId = req.query.problemId as string | undefined;
  const status = req.query.status as 'CORRECT' | 'WRONG' | 'INVALID_FORMAT' | 'VOIDED' | undefined;
  const limit = Math.min(Number(req.query.limit ?? 100), 500);

  const submissions = await prisma.submission.findMany({
    where: {
      ...(teamId ? { teamId } : {}),
      ...(problemId ? { problemId } : {}),
      ...(status ? { status } : {}),
    },
    orderBy: { submittedAt: 'desc' },
    take: limit,
    include: {
      team: { select: { id: true, teamName: true, username: true } },
      problem: { select: { id: true, title: true, phase: true, tier: true, category: true } },
    },
  });

  res.json({ submissions });
});

export default router;
