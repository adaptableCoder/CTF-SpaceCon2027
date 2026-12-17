import { describe, expect, it } from 'vitest';
import { calculateSetFlags, compareStandings, resolveCategoryVote } from './scoring';

describe('calculateSetFlags (Rulebook Section 5.4 worked example)', () => {
  it('computes Team X full round total = 167 including negative unsolved sets', () => {
    const sets = [
      calculateSetFlags(10, true, 0),  // 10
      calculateSetFlags(25, true, 2),  // 23
      calculateSetFlags(15, true, 0),  // 15
      calculateSetFlags(38, false, 3), // -3
      calculateSetFlags(22, true, 1),  // 21
      calculateSetFlags(15, true, 0),  // 15
      calculateSetFlags(22, true, 0),  // 22
      calculateSetFlags(50, true, 4),  // 46
      calculateSetFlags(30, false, 2), // -2
      calculateSetFlags(20, true, 0),  // 20
    ];

    const total = sets.reduce((acc, v) => acc + v, 0);
    expect(sets[3]).toBe(-3);
    expect(sets[8]).toBe(-2);
    expect(total).toBe(167);
  });
});

describe('compareStandings (Rulebook Section 6.2)', () => {
  it('breaks ties by earlier lastCorrectAt, then fewer wrong answers, then more C solved', () => {
    const teams = [
      {
        teamId: 'y',
        teamName: 'Team Y',
        totalFlags: 180,
        lastCorrectAt: new Date('2027-01-30T14:25:03Z'),
        totalWrongAnswers: 1,
        cProblemsSolved: 4,
      },
      {
        teamId: 'x',
        teamName: 'Team X',
        totalFlags: 180,
        lastCorrectAt: new Date('2027-01-30T14:12:10Z'),
        totalWrongAnswers: 3,
        cProblemsSolved: 2,
      },
    ];

    const sorted = [...teams].sort(compareStandings);
    expect(sorted[0].teamId).toBe('x');
  });

  it('breaks exact timestamp ties by fewer wrong answers then more C solved', () => {
    const t = new Date('2027-01-30T14:00:00Z');
    const sorted = [
      { teamId: 'a', teamName: 'A', totalFlags: 100, lastCorrectAt: t, totalWrongAnswers: 3, cProblemsSolved: 3 },
      { teamId: 'b', teamName: 'B', totalFlags: 100, lastCorrectAt: t, totalWrongAnswers: 1, cProblemsSolved: 1 },
    ].sort(compareStandings);
    expect(sorted[0].teamId).toBe('b');

    const sortedByC = [
      { teamId: 'a', teamName: 'A', totalFlags: 100, lastCorrectAt: t, totalWrongAnswers: 1, cProblemsSolved: 1 },
      { teamId: 'b', teamName: 'B', totalFlags: 100, lastCorrectAt: t, totalWrongAnswers: 1, cProblemsSolved: 3 },
    ].sort(compareStandings);
    expect(sortedByC[0].teamId).toBe('b');
  });
});

describe('resolveCategoryVote (Rulebook Section 7.3)', () => {
  it('follows Section 7.3.2 worked example', () => {
    const result = resolveCategoryVote({
      offeredCategories: ['Cat1', 'Cat2', 'Cat3'],
      teamARanking: ['Cat2', 'Cat1', 'Cat3'],
      teamBRanking: ['Cat1', 'Cat3', 'Cat2'],
      teamASeed: 1,
      teamBSeed: 8,
    });
    expect(result.chosenCategory).toBe('Cat1');
    expect(result.scores).toEqual({ Cat1: 3, Cat2: 2, Cat3: 1 });
  });

  it('breaks vote ties using the higher seed (smaller seed number)', () => {
    const result = resolveCategoryVote({
      offeredCategories: ['Cat1', 'Cat2', 'Cat3'],
      teamARanking: ['Cat1', 'Cat2', 'Cat3'], // Cat1=2, Cat2=1
      teamBRanking: ['Cat2', 'Cat1', 'Cat3'], // Cat2=2, Cat1=1 => tie 3-3
      teamASeed: 5,
      teamBSeed: 2, // Team B is higher seed
    });
    expect(result.chosenCategory).toBe('Cat2');
  });

  it('defaults to shown order when a team times out', () => {
    const result = resolveCategoryVote({
      offeredCategories: ['Cat1', 'Cat2', 'Cat3'],
      teamARanking: null,
      teamBRanking: null,
      teamASeed: 3,
      teamBSeed: 6,
    });
    expect(result.chosenCategory).toBe('Cat1');
  });
});
