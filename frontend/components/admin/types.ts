import { AnswerType, KnockoutRound, TeamStatus } from '@/lib/types';

export type AdminTab = 'event' | 'leaderboard' | 'broadcasts' | 'teams' | 'problems' | 'knockout' | 'logs';

export interface TeamMember {
  name: string;
  college: string;
  email: string;
  phone: string;
}

export interface AdminTeam {
  id: string;
  teamName: string;
  username: string;
  password: string | null;
  status: TeamStatus;
  leaderName: string;
  leaderEmail: string;
  leaderPhone: string;
  leaderCollege: string;
  membersJson: TeamMember[];
  credentialsSentAt: string | null;
  lastLoginAt: string | null;
}

export interface AdminProblem {
  id: string;
  phase: 'PHASE1' | 'PHASE2';
  setId: string | null;
  tier: 'A' | 'B' | 'C' | null;
  knockoutRound: KnockoutRound | null;
  category: string | null;
  difficultyLevel: number;
  weight: number;
  title: string;
  statementMd: string;
  answerType: AnswerType;
  decimalPrecision: number | null;
  caseSensitive: boolean;
  acceptedAnswers: string[];
  isVoided: boolean;
}

export interface AdminSet {
  id: string;
  setNumber: number;
  topic: string;
  isVoided: boolean;
  problems: AdminProblem[];
}

export interface AdminSubmission {
  id: string;
  rawInput: string;
  normalizedInput: string;
  status: string;
  submittedAt: string;
  ipAddress: string | null;
  team: { id: string; teamName: string; username: string };
  problem: { id: string; title: string; phase: string; tier: string | null; category: string | null };
}

export interface ImportedCredential {
  teamName: string;
  username: string;
  password: string;
  leaderEmail: string;
}

export type RunAdminAction = (
  fn: () => Promise<void>,
  successMsg: string,
  refreshTab?: AdminTab
) => Promise<void>;
