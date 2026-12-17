'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Lock, Trophy } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { ParticipantShell } from '@/components/ParticipantShell';
import { apiFetch } from '@/lib/api';
import { EventPhase, EventState, LeaderboardEntry } from '@/lib/types';

export default function LeaderboardPage() {
  const { token, team, loading, socket, syncServerTime } = useAuth();
  const router = useRouter();
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [published, setPublished] = useState<boolean>(false);
  const [currentPhase, setCurrentPhase] = useState<EventPhase>('LOBBY');
  const [fetching, setFetching] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadLeaderboard = useCallback(async () => {
    if (!token) return;
    try {
      setLoadError(null);
      const res = await apiFetch<{
        published: boolean;
        currentPhase: EventPhase;
        leaderboard: LeaderboardEntry[];
        serverTime: string;
      }>('/api/phase1/leaderboard', { token });
      setPublished(res.published);
      setCurrentPhase(res.currentPhase);
      setEntries(res.leaderboard);
      syncServerTime(res.serverTime);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load standings. Please retry.');
    } finally {
      setFetching(false);
    }
  }, [token, syncServerTime]);

  useEffect(() => {
    if (!loading && !token) {
      router.replace('/login');
      return;
    }
    if (token) void loadLeaderboard();
  }, [loading, token, router, loadLeaderboard]);

  useEffect(() => {
    if (!socket) return;
    const onUpdate = (payload: {
      published?: boolean;
      leaderboard: LeaderboardEntry[];
      serverTime: string;
    }) => {
      if (typeof payload.published === 'boolean') {
        setPublished(payload.published);
      }
      setEntries(payload.leaderboard);
      syncServerTime(payload.serverTime);
    };
    const onEventUpdated = (payload: { eventState: EventState; serverTime: string }) => {
      setCurrentPhase(payload.eventState.currentPhase);
      setPublished(Boolean(payload.eventState.leaderboardPublished));
      syncServerTime(payload.serverTime);
      if (payload.eventState.leaderboardPublished) {
        void loadLeaderboard();
      } else {
        setEntries([]);
      }
    };
    const onConnect = () => {
      void loadLeaderboard();
    };

    socket.on('connect', onConnect);
    socket.on('leaderboard:update', onUpdate);
    socket.on('event:updated', onEventUpdated);
    return () => {
      socket.off('connect', onConnect);
      socket.off('leaderboard:update', onUpdate);
      socket.off('event:updated', onEventUpdated);
    };
  }, [socket, syncServerTime, loadLeaderboard]);

  if (loading || !team) return null;

  return (
    <ParticipantShell>
      <main className="mx-auto max-w-5xl px-4 sm:px-6 py-8 space-y-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E8DFCF] bg-[#F0E8D4]">
            <Trophy className="h-5 w-5 text-[#953F4A]" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-[#1f1a17]">Phase 1 Standings</h1>
            <p className="text-xs text-[#6b5e54]">Top 8 teams qualify for the Phase 2 Knockout</p>
          </div>
        </div>

        {loadError && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C83D3C]/30 bg-[#C83D3C]/10 px-4 py-3 text-sm text-[#953F4A]">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => void loadLeaderboard()}
              className="rounded-lg bg-[#1f1a17] px-3 py-1.5 text-xs font-medium text-[#F7EBE3] hover:bg-[#382f2a]"
            >
              Retry
            </button>
          </div>
        )}

        {fetching ? (
          <div className="rounded-xl border border-[#EADED5] bg-white p-10 text-center text-sm text-[#786a5e]">
            Loading standings...
          </div>
        ) : !published ? (
          <div className="rounded-xl border border-[#EADED5] bg-white p-12 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#E8DFCF] bg-[#F7EBE1]">
              <Lock className="h-5 w-5 text-[#953F4A]" />
            </div>
            <h2 className="text-lg font-semibold text-[#1f1a17]">
              Standings Are Currently Hidden
            </h2>
            <p className="mx-auto max-w-md text-sm text-[#6b5e54]">
              {currentPhase === 'PHASE1'
                ? 'Phase 1 is currently underway. Full standings will be revealed by the organisers once the round concludes and results are finalized.'
                : 'The full Phase 1 leaderboard is hidden for now and will be published here by the organisers when ready.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#EADED5] bg-white">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="border-b border-[#EADED5] bg-[#F7EBE1] text-xs uppercase tracking-wider text-[#6b5e54]">
              <tr>
                <th className="px-4 py-3.5">Rank</th>
                <th className="px-4 py-3.5">Team</th>
                <th className="px-4 py-3.5 text-right">Total Flags</th>
                <th className="px-4 py-3.5 text-right">Wrong</th>
                <th className="px-4 py-3.5 text-right">C Solved</th>
                <th className="px-4 py-3.5 text-right">Last Correct</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EADED5]/60">
              {entries.map((entry) => {
                const isTop8 = entry.rank <= 8;
                const isMe = entry.teamId === team.id;
                return (
                  <tr
                    key={entry.teamId}
                    className={`${isMe ? 'bg-[#EEE4CE]/60' : 'hover:bg-[#F7EBE1]/40'} ${
                      isTop8 ? 'border-l-2 border-l-[#00946B]' : ''
                    }`}
                  >
                    <td className="px-4 py-3.5 font-mono font-bold text-[#1f1a17]">
                      #{entry.rank}
                      {isTop8 && (
                        <span className="ml-2 rounded bg-[#00946B]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#007969]">
                          TOP 8
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-[#1f1a17]">{entry.teamName}</td>
                    <td className="px-4 py-3.5 text-right font-mono font-bold text-[#1f1a17]">
                      {entry.totalFlags}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-[#C83D3C]">
                      {entry.totalWrongAnswers}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-[#5c5047]">
                      {entry.cProblemsSolved}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs text-[#786a5e]">
                      {entry.lastCorrectAt
                        ? new Date(entry.lastCorrectAt).toLocaleTimeString()
                        : '-'}
                    </td>
                  </tr>
                );
              })}
              {entries.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[#786a5e]">
                    No active teams yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        )}
      </main>
    </ParticipantShell>
  );
}
