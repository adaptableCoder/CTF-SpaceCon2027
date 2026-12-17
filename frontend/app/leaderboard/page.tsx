'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Trophy } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { ParticipantShell } from '@/components/ParticipantShell';
import { apiFetch } from '@/lib/api';
import { LeaderboardEntry } from '@/lib/types';

export default function LeaderboardPage() {
  const { token, team, loading, socket, syncServerTime } = useAuth();
  const router = useRouter();
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);

  const loadLeaderboard = useCallback(async () => {
    if (!token) return;
    const res = await apiFetch<{ leaderboard: LeaderboardEntry[]; serverTime: string }>(
      '/api/phase1/leaderboard',
      { token }
    );
    setEntries(res.leaderboard);
    syncServerTime(res.serverTime);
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
    const onUpdate = (payload: { leaderboard: LeaderboardEntry[]; serverTime: string }) => {
      setEntries(payload.leaderboard);
      syncServerTime(payload.serverTime);
    };
    socket.on('leaderboard:update', onUpdate);
    return () => {
      socket.off('leaderboard:update', onUpdate);
    };
  }, [socket, syncServerTime]);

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
      </main>
    </ParticipantShell>
  );
}
