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

export async function broadcastLeaderboard(): Promise<void> {
  const io = getIO();
  if (!io) return;
  const leaderboard = await computePhase1Leaderboard();
  io.to('global').emit('leaderboard:update', {
    leaderboard,
    serverTime: new Date().toISOString(),
  });
}
