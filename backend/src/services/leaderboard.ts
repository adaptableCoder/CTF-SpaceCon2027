import { prisma } from '../db/prisma';
import { calculateSetFlags, compareStandings, TeamStandingInput } from '../engine/scoring';
import { getIO } from '../sockets';

export interface RankedStanding extends TeamStandingInput {
  rank: number;
}

export async function computePhase1Leaderboard(): Promise<RankedStanding[]> {
  const teams = await prisma.team.findMany({
    where: {
      role: 'TEAM',
      status: 'ELIGIBLE',
    },
    select: {
      id: true,
      teamName: true,
      setLocks: {
        include: {
          set: { select: { isVoided: true } },
          problem: { select: { weight: true, tier: true, isVoided: true } },
        },
      },
    },
  });

  const standings: TeamStandingInput[] = teams.map((team) => {
    let totalFlags = 0;
    let lastCorrectAt: Date | null = null;
    let totalWrongAnswers = 0;
    let cProblemsSolved = 0;

    for (const lock of team.setLocks) {
      if (lock.set.isVoided || lock.problem.isVoided) {
        continue;
      }
      const solved = lock.solvedAt !== null;
      const flags = calculateSetFlags(lock.problem.weight, solved, lock.wrongCount);
      totalFlags += flags;
      totalWrongAnswers += lock.wrongCount;

      if (solved && lock.solvedAt) {
        if (!lastCorrectAt || lock.solvedAt > lastCorrectAt) {
          lastCorrectAt = lock.solvedAt;
        }
        if (lock.problem.tier === 'C') {
          cProblemsSolved += 1;
        }
      }
    }

    return {
      teamId: team.id,
      teamName: team.teamName,
      totalFlags,
      lastCorrectAt,
      totalWrongAnswers,
      cProblemsSolved,
    };
  });

  standings.sort(compareStandings);

  return standings.map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));
}

let broadcastTimer: NodeJS.Timeout | null = null;
let broadcastInFlight = false;
let broadcastPending = false;

async function runBroadcast(): Promise<void> {
  const io = getIO();
  if (!io) return;
  if (broadcastInFlight) {
    broadcastPending = true;
    return;
  }

  broadcastInFlight = true;
  try {
    const eventState = await prisma.eventState.findUnique({ where: { id: 'singleton' } });
    if (!eventState?.leaderboardPublished) {
      io.to('global').emit('leaderboard:update', {
        published: false,
        leaderboard: [],
        serverTime: new Date().toISOString(),
      });
      return;
    }

    const leaderboard = await computePhase1Leaderboard();
    io.to('global').emit('leaderboard:update', {
      published: true,
      leaderboard,
      serverTime: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Failed to broadcast leaderboard:', err);
  } finally {
    broadcastInFlight = false;
    if (broadcastPending) {
      broadcastPending = false;
      void runBroadcast();
    }
  }
}

export async function broadcastLeaderboard(): Promise<void> {
  if (broadcastTimer) return;
  broadcastTimer = setTimeout(() => {
    broadcastTimer = null;
    void runBroadcast();
  }, 250);
}
