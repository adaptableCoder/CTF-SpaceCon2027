'use client';

import { Eye, EyeOff, Lock, Trophy } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { EventPhase, EventState, LeaderboardEntry } from '@/lib/types';

interface StandingsTabProps {
  token: string;
  eventState: EventState | null;
  leaderboard: LeaderboardEntry[];
  runAction: (fn: () => Promise<void>, successMsg: string) => Promise<void>;
}

const PHASE1_FINISHED_PHASES: EventPhase[] = ['BREAK', 'PHASE2', 'FINISHED'];

export function StandingsTab({
  token,
  eventState,
  leaderboard,
  runAction,
}: StandingsTabProps) {
  const currentPhase = eventState?.currentPhase ?? 'LOBBY';
  const isPhase1Finished = PHASE1_FINISHED_PHASES.includes(currentPhase);
  const isPublished = Boolean(eventState?.leaderboardPublished);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-neutral-200 bg-white p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50">
            <Trophy className="h-5 w-5 text-neutral-700" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-neutral-950">
                Full Phase 1 Leaderboard
              </h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  isPublished
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-neutral-100 text-neutral-600 border border-neutral-200'
                }`}
              >
                {isPublished ? 'Visible to Participants' : 'Hidden from Participants'}
              </span>
            </div>
            <p className="mt-1 text-xs text-neutral-500">
              {isPhase1Finished
                ? 'Phase 1 has finished. Review the full standings below and publish them to participants when ready.'
                : `Initially locked while the event is in ${currentPhase}. Full standings unlock once Phase 1 finishes (BREAK, PHASE2, or FINISHED).`}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={!isPhase1Finished}
          onClick={() =>
            void runAction(
              () =>
                apiFetch('/api/admin/event', {
                  method: 'PATCH',
                  token,
                  body: JSON.stringify({ leaderboardPublished: !isPublished }),
                }),
              isPublished
                ? 'Leaderboard hidden from participants'
                : 'Leaderboard published to participants'
            )
          }
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
            isPublished
              ? 'border border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-100'
              : 'bg-neutral-950 text-white hover:bg-neutral-800'
          }`}
        >
          {isPublished ? (
            <>
              <EyeOff className="h-4 w-4" />
              Hide from Participants
            </>
          ) : (
            <>
              <Eye className="h-4 w-4" />
              Publish to Participants
            </>
          )}
        </button>
      </div>

      {!isPhase1Finished && (
        <div className="flex items-center gap-2.5 rounded-xl border border-neutral-200 bg-neutral-100 px-4 py-3 text-xs text-neutral-600">
          <Lock className="h-4 w-4 shrink-0 text-neutral-500" />
          <span>
            Standings preview is greyed out until Phase 1 finishes. Switch the event phase to{' '}
            <strong className="font-mono text-neutral-800">BREAK</strong> or{' '}
            <strong className="font-mono text-neutral-800">PHASE2</strong> after Phase 1 ends.
          </span>
        </div>
      )}

      <div
        className={`overflow-x-auto rounded-xl border border-neutral-200 bg-white transition-opacity ${
          isPhase1Finished ? '' : 'opacity-45 grayscale pointer-events-none select-none'
        }`}
      >
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase tracking-wider text-neutral-500">
            <tr>
              <th className="px-4 py-3">Rank</th>
              <th className="px-4 py-3">Team</th>
              <th className="px-4 py-3 text-right">Total Flags</th>
              <th className="px-4 py-3 text-right">Wrong</th>
              <th className="px-4 py-3 text-right">C Solved</th>
              <th className="px-4 py-3 text-right">Last Correct</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {leaderboard.map((entry) => {
              const isTop8 = entry.rank <= 8;
              return (
                <tr
                  key={entry.teamId}
                  className={isTop8 ? 'bg-emerald-50/40' : 'hover:bg-neutral-50'}
                >
                  <td className="px-4 py-3 font-mono font-semibold text-neutral-900">
                    #{entry.rank}
                    {isTop8 && (
                      <span className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                        TOP 8
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-medium text-neutral-900">{entry.teamName}</td>
                  <td className="px-4 py-3 text-right font-mono font-bold text-neutral-950">
                    {entry.totalFlags}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-red-600">
                    {entry.totalWrongAnswers}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-neutral-700">
                    {entry.cProblemsSolved}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-neutral-500">
                    {entry.lastCorrectAt
                      ? new Date(entry.lastCorrectAt).toLocaleTimeString()
                      : '-'}
                  </td>
                </tr>
              );
            })}
            {leaderboard.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-neutral-500">
                  No eligible teams yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
