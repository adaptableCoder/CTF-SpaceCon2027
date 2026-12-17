/**
 * Phase 1 Scoring & Tie-Breakers (Rulebook Sections 5 & 6)
 * Confirmed rule: Unsolved sets score `-w` (negative flags allowed, matching Section 5.4).
 */
export function calculateSetFlags(weight: number, solved: boolean, wrongCount: number): number {
  if (solved) {
    return weight - wrongCount;
  }
  return -wrongCount;
}

export interface TeamStandingInput {
  teamId: string;
  teamName: string;
  totalFlags: number;
  lastCorrectAt: Date | null;
  totalWrongAnswers: number;
  cProblemsSolved: number;
}

/**
 * Comparator for Phase 1 ranking (Rulebook Section 6.2):
 * 1. Higher total flags
 * 2. Earlier last correct answer timestamp (if any)
 * 3. Fewer total wrong answers across all sets
 * 4. More C problems solved
 */
export function compareStandings(a: TeamStandingInput, b: TeamStandingInput): number {
  if (b.totalFlags !== a.totalFlags) {
    return b.totalFlags - a.totalFlags;
  }

  if (a.lastCorrectAt && b.lastCorrectAt) {
    const diff = a.lastCorrectAt.getTime() - b.lastCorrectAt.getTime();
    if (diff !== 0) return diff;
  } else if (a.lastCorrectAt && !b.lastCorrectAt) {
    return -1;
  } else if (!a.lastCorrectAt && b.lastCorrectAt) {
    return 1;
  }

  if (a.totalWrongAnswers !== b.totalWrongAnswers) {
    return a.totalWrongAnswers - b.totalWrongAnswers;
  }

  if (b.cProblemsSolved !== a.cProblemsSolved) {
    return b.cProblemsSolved - a.cProblemsSolved;
  }

  return a.teamName.localeCompare(b.teamName);
}

/**
 * Phase 2 Category Vote Resolver (Rulebook Section 7.3.1 - 7.3.3):
 * - 1st choice = 2 pts, 2nd = 1 pt, 3rd = 0 pts.
 * - If a team doesn't vote in time (null), it defaults to `offeredCategories` order.
 * - Ties broken by the category ranked highest by the higher seed (smaller seed number).
 */
export function resolveCategoryVote(params: {
  offeredCategories: string[];
  teamARanking: string[] | null;
  teamBRanking: string[] | null;
  teamASeed: number;
  teamBSeed: number;
}): { chosenCategory: string; scores: Record<string, number> } {
  const { offeredCategories, teamARanking, teamBRanking, teamASeed, teamBSeed } = params;
  const rankA = teamARanking && teamARanking.length === 3 ? teamARanking : offeredCategories;
  const rankB = teamBRanking && teamBRanking.length === 3 ? teamBRanking : offeredCategories;

  const pointsForIndex = [2, 1, 0];
  const scores: Record<string, number> = {};
  for (const cat of offeredCategories) {
    scores[cat] = 0;
  }

  rankA.forEach((cat, idx) => {
    if (cat in scores) scores[cat] += pointsForIndex[idx] ?? 0;
  });
  rankB.forEach((cat, idx) => {
    if (cat in scores) scores[cat] += pointsForIndex[idx] ?? 0;
  });

  const higherSeedRanking = teamASeed <= teamBSeed ? rankA : rankB;

  const sorted = [...offeredCategories].sort((c1, c2) => {
    if (scores[c2] !== scores[c1]) {
      return scores[c2] - scores[c1];
    }
    return higherSeedRanking.indexOf(c1) - higherSeedRanking.indexOf(c2);
  });

  return {
    chosenCategory: sorted[0],
    scores,
  };
}
