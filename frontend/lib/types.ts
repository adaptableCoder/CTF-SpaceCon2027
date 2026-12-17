export type Role = 'TEAM' | 'ADMIN';
export type TeamStatus = 'ELIGIBLE' | 'DISQUALIFIED' | 'WITHDRAWN';
export type EventPhase = 'LOBBY' | 'PHASE1' | 'BREAK' | 'PHASE2' | 'FINISHED';
export type AnswerType = 'INTEGER' | 'DECIMAL' | 'STRING';
export type KnockoutRound = 'QF' | 'SF' | 'FINAL';

export interface TeamInfo {
  role: 'TEAM';
  id: string;
  teamName: string;
  username: string;
  status: TeamStatus;
  leaderName?: string;
}

export interface AdminUser {
  role: 'ADMIN';
  username: string;
}

export type AuthUser = TeamInfo | AdminUser;

export interface EventState {
  id: string;
  currentPhase: EventPhase;
  phase1StartsAt: string | null;
  phase1EndsAt: string | null;
  phase1PausedAt: string | null;
  phase1TotalPausedMs: number;
  aiAllowedInFinal: boolean;
  leaderboardPublished: boolean;
}

export interface Phase1ProblemOption {
  id: string;
  tier: 'A' | 'B' | 'C';
  weight: number;
  isVoided: boolean;
  title?: string;
  statementMd?: string;
  answerType?: AnswerType;
  decimalPrecision?: number | null;
  caseSensitive?: boolean;
}

export interface TeamSetLock {
  problemId: string;
  lockedAt: string;
  solvedAt: string | null;
  wrongCount: number;
  finalFlags: number;
}

export interface ProblemSetItem {
  id: string;
  setNumber: number;
  topic: string;
  opensAt?: string | null;
  closesAt?: string | null;
  isVoided: boolean;
  lockedProblemId: string | null;
  lock: TeamSetLock | null;
  options: Phase1ProblemOption[];
}

export interface LeaderboardEntry {
  rank: number;
  teamId: string;
  teamName: string;
  totalFlags: number;
  lastCorrectAt: string | null;
  totalWrongAnswers: number;
  cProblemsSolved: number;
}

export interface KnockoutGame {
  id: string;
  matchId: string;
  gameNumber: number;
  isTiebreak: boolean;
  offeredCategories: string[];
  teamARanking: string[] | null;
  teamBRanking: string[] | null;
  voteEndsAt: string | null;
  chosenCategory: string | null;
  problemId: string | null;
  problemStartsAt: string | null;
  problemEndsAt: string | null;
  pausedAt: string | null;
  winnerTeamId: string | null;
  status: 'VOTING' | 'PLAYING' | 'SOLVED' | 'UNSOLVED' | 'REPLAYED';
  problem?: {
    id: string;
    title: string;
    statementMd: string;
    answerType: AnswerType;
    decimalPrecision: number | null;
    caseSensitive: boolean;
  } | null;
}

export interface KnockoutMatch {
  id: string;
  round: KnockoutRound;
  bracketSlot: number;
  teamAId: string;
  teamBId: string;
  teamASeed: number;
  teamBSeed: number;
  teamAScore: number;
  teamBScore: number;
  bestOf: number;
  status: 'PENDING' | 'VOTING' | 'IN_PROGRESS' | 'PAUSED' | 'COMPLETED';
  winnerId: string | null;
  teamA: { id: string; teamName: string };
  teamB: { id: string; teamName: string };
  winner?: { id: string; teamName: string } | null;
  games: KnockoutGame[];
}

export interface Announcement {
  id: string;
  title: string;
  bodyMd: string;
  targetPhase: string;
  createdAt: string;
}
