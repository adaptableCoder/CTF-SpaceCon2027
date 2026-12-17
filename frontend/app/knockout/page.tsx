'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, CheckCircle2, Send, Swords, Trophy } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { ParticipantShell } from '@/components/ParticipantShell';
import { Countdown } from '@/components/Countdown';
import { MarkdownRenderer } from '@/components/MarkdownRenderer';
import { apiFetch, ApiError } from '@/lib/api';
import { KnockoutMatch } from '@/lib/types';

export default function KnockoutPage() {
  const { token, team, loading, socket, syncServerTime } = useAuth();
  const router = useRouter();

  const [matches, setMatches] = useState<KnockoutMatch[]>([]);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [activeMatch, setActiveMatch] = useState<KnockoutMatch | null>(null);
  const [ranking, setRanking] = useState<string[]>([]);
  const [votedGameId, setVotedGameId] = useState<string | null>(null);
  const [answer, setAnswer] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'warn'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadBracket = useCallback(async () => {
    if (!token) return;
    try {
      setLoadError(null);
      const res = await apiFetch<{ matches: KnockoutMatch[]; serverTime: string }>(
        '/api/phase2/bracket',
        { token }
      );
      setMatches(res.matches);
      syncServerTime(res.serverTime);

      setSelectedMatchId((prev) => {
        if (prev && res.matches.some((m) => m.id === prev)) return prev;
        const myMatch = res.matches.find(
          (m) => (m.teamAId === team?.id || m.teamBId === team?.id) && m.status !== 'COMPLETED'
        );
        return myMatch?.id ?? res.matches[0]?.id ?? null;
      });
    } catch (err) {
      console.error(err);
      setLoadError(err instanceof Error ? err.message : 'Failed to load knockout bracket. Please retry.');
    }
  }, [token, team?.id, syncServerTime]);

  const loadMatchDetail = useCallback(
    async (matchId: string) => {
      if (!token) return;
      try {
        setLoadError(null);
        const res = await apiFetch<{ match: KnockoutMatch; serverTime: string }>(
          `/api/phase2/matches/${matchId}`,
          { token }
        );
        setActiveMatch(res.match);
        syncServerTime(res.serverTime);

        const currentGame = res.match.games[res.match.games.length - 1];
        if (currentGame?.status === 'VOTING') {
          setRanking((prev) =>
            prev.length === 3 && currentGame.offeredCategories.every((c) => prev.includes(c))
              ? prev
              : currentGame.offeredCategories
          );
        }
      } catch (err) {
        console.error(err);
        setLoadError(err instanceof Error ? err.message : 'Failed to load match details. Please retry.');
      }
    },
    [token, syncServerTime]
  );

  useEffect(() => {
    if (!loading && !token) {
      router.replace('/login');
      return;
    }
    if (token) void loadBracket();
  }, [loading, token, router, loadBracket]);

  useEffect(() => {
    if (selectedMatchId) {
      void loadMatchDetail(selectedMatchId);
    }
  }, [selectedMatchId, loadMatchDetail]);

  useEffect(() => {
    if (!socket || !selectedMatchId) return;
    socket.emit('match:join', selectedMatchId);

    const refresh = () => {
      void loadBracket();
      void loadMatchDetail(selectedMatchId);
    };

    const onConnect = () => {
      socket.emit('match:join', selectedMatchId);
      refresh();
    };

    socket.on('connect', onConnect);
    socket.on('bracket:updated', refresh);
    socket.on('match:vote_started', refresh);
    socket.on('match:vote_submitted', refresh);
    socket.on('match:problem_started', () => {
      setFeedback(null);
      setAnswer('');
      refresh();
    });
    socket.on('match:game_ended', refresh);
    socket.on('match:paused', refresh);
    socket.on('match:resumed', refresh);
    socket.on('match:extended', refresh);
    socket.on('match:replayed', refresh);

    return () => {
      socket.emit('match:leave', selectedMatchId);
      socket.off('connect', onConnect);
      socket.off('bracket:updated', refresh);
      socket.off('match:vote_started', refresh);
      socket.off('match:vote_submitted', refresh);
      socket.off('match:problem_started', refresh);
      socket.off('match:game_ended', refresh);
      socket.off('match:paused', refresh);
      socket.off('match:resumed', refresh);
      socket.off('match:extended', refresh);
      socket.off('match:replayed', refresh);
    };
  }, [socket, selectedMatchId, loadBracket, loadMatchDetail]);

  function moveCategory(index: number, delta: -1 | 1) {
    const next = [...ranking];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setRanking(next);
  }

  async function handleSubmitVote() {
    if (!token || !activeMatch) return;
    const currentGame = activeMatch.games[activeMatch.games.length - 1];
    if (!currentGame) return;

    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/phase2/matches/${activeMatch.id}/vote`, {
        method: 'POST',
        token,
        body: JSON.stringify({ ranking }),
      });
      setVotedGameId(currentGame.id);
      await loadMatchDetail(activeMatch.id);
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Vote failed' });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitAnswer(e: React.FormEvent) {
    e.preventDefault();
    if (!token || !activeMatch) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ outcome: 'CORRECT' | 'WRONG'; wonGame?: boolean }>(
        `/api/phase2/matches/${activeMatch.id}/submit`,
        {
          method: 'POST',
          token,
          body: JSON.stringify({ answer }),
        }
      );
      if (res.outcome === 'CORRECT') {
        setFeedback({ type: 'success', text: 'First correct answer! You won this point!' });
        setAnswer('');
      } else {
        setFeedback({ type: 'error', text: 'Wrong answer. Keep trying!' });
      }
      await loadMatchDetail(activeMatch.id);
      await loadBracket();
    } catch (err) {
      if (err instanceof ApiError && (err.data as { outcome?: string })?.outcome === 'INVALID_FORMAT') {
        setFeedback({
          type: 'warn',
          text: `Invalid format: ${(err.data as { reason?: string })?.reason || err.message}`,
        });
      } else {
        setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Submission failed' });
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (loading || !team) return null;

  const currentGame = activeMatch?.games[activeMatch.games.length - 1] ?? null;
  const isParticipantInMatch =
    activeMatch && (activeMatch.teamAId === team.id || activeMatch.teamBId === team.id);
  const myTeamVoted =
    currentGame &&
    ((activeMatch?.teamAId === team.id && currentGame.teamARanking !== null) ||
      (activeMatch?.teamBId === team.id && currentGame.teamBRanking !== null) ||
      votedGameId === currentGame.id);

  const rounds: Array<{ key: 'QF' | 'SF' | 'FINAL'; title: string }> = [
    { key: 'QF', title: 'Quarter-Finals (Bo3)' },
    { key: 'SF', title: 'Semi-Finals (Bo3)' },
    { key: 'FINAL', title: 'The Grand Final (Bo5)' },
  ];

  return (
    <ParticipantShell>
      <main className="mx-auto max-w-6xl px-4 sm:px-6 py-6 space-y-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E8DFCF] bg-[#F0E8D4]">
            <Swords className="h-5 w-5 text-[#953F4A]" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-[#1f1a17]">Phase 2: Knockout</h1>
            <p className="text-xs text-[#6b5e54]">1v1 head-to-head • 60s category vote • 10m live race</p>
          </div>
        </div>

        {loadError && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C83D3C]/30 bg-[#C83D3C]/10 px-4 py-3 text-sm text-[#953F4A]">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => {
                void loadBracket();
                if (selectedMatchId) void loadMatchDetail(selectedMatchId);
              }}
              className="rounded-lg bg-[#1f1a17] px-3 py-1.5 text-xs font-medium text-[#F7EBE3] hover:bg-[#382f2a]"
            >
              Retry
            </button>
          </div>
        )}

        {matches.length === 0 ? (
          <div className="rounded-xl border border-[#EADED5] bg-white p-12 text-center text-[#786a5e]">
            The knockout bracket has not been seeded yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Bracket Column */}
            <div className="space-y-5 lg:col-span-4">
              {rounds.map((r) => {
                const roundMatches = matches.filter((m) => m.round === r.key);
                if (roundMatches.length === 0) return null;
                return (
                  <div key={r.key} className="space-y-2">
                    <h2 className="text-xs font-mono uppercase tracking-wider text-[#786a5e]">{r.title}</h2>
                    {roundMatches.map((m) => {
                      const selected = m.id === selectedMatchId;
                      return (
                        <button
                          key={m.id}
                          onClick={() => setSelectedMatchId(m.id)}
                          className={`w-full rounded-xl border p-3.5 text-left transition ${
                            selected
                              ? 'border-[#1f1a17] bg-[#EEE4CE] shadow-sm'
                              : 'border-[#EADED5] bg-white hover:bg-[#F7EBE1]'
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs text-[#786a5e] mb-2">
                            <span>Match {m.bracketSlot}</span>
                            <span className="font-mono uppercase text-[#953F4A]">{m.status}</span>
                          </div>
                          <div className="flex items-center justify-between text-sm">
                            <span className={m.winnerId === m.teamAId ? 'font-bold text-[#007969]' : 'text-[#1f1a17]'}>
                              #{m.teamASeed} {m.teamA.teamName}
                            </span>
                            <span className="font-mono font-bold text-[#1f1a17]">{m.teamAScore}</span>
                          </div>
                          <div className="mt-1 flex items-center justify-between text-sm">
                            <span className={m.winnerId === m.teamBId ? 'font-bold text-[#007969]' : 'text-[#1f1a17]'}>
                              #{m.teamBSeed} {m.teamB.teamName}
                            </span>
                            <span className="font-mono font-bold text-[#1f1a17]">{m.teamBScore}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            {/* Active Match Arena */}
            <div className="lg:col-span-8">
              {activeMatch && (
                <div className="rounded-xl border border-[#EADED5] bg-white p-6 space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#EADED5] pb-4">
                    <div>
                      <div className="text-xs font-mono uppercase tracking-wider text-[#953F4A]">
                        {activeMatch.round} • Best of {activeMatch.bestOf}
                      </div>
                      <h2 className="mt-1 text-xl font-semibold text-[#1f1a17]">
                        #{activeMatch.teamASeed} {activeMatch.teamA.teamName} ({activeMatch.teamAScore}) vs ({activeMatch.teamBScore}) #{activeMatch.teamBSeed} {activeMatch.teamB.teamName}
                      </h2>
                    </div>

                    {currentGame?.status === 'VOTING' && (
                      <Countdown
                        label="Vote Ends"
                        endsAt={currentGame.voteEndsAt}
                        pausedAt={currentGame.pausedAt}
                        onExpire={() => void loadMatchDetail(activeMatch.id)}
                      />
                    )}
                    {currentGame?.status === 'PLAYING' && (
                      <Countdown
                        label="Time Left"
                        endsAt={currentGame.problemEndsAt}
                        pausedAt={currentGame.pausedAt}
                        onExpire={() => void loadMatchDetail(activeMatch.id)}
                      />
                    )}
                  </div>

                  {activeMatch.status === 'COMPLETED' ? (
                    <div className="rounded-xl border border-[#00946B]/30 bg-[#00946B]/10 p-6 text-center space-y-2">
                      <Trophy className="mx-auto h-8 w-8 text-[#007969]" />
                      <div className="text-lg font-semibold text-[#007969]">
                        Winner:{' '}
                        {activeMatch.winnerId === activeMatch.teamAId
                          ? activeMatch.teamA.teamName
                          : activeMatch.teamB.teamName}
                      </div>
                    </div>
                  ) : !currentGame ? (
                    <div className="py-10 text-center text-[#786a5e]">
                      Waiting for organisers to start the next game.
                    </div>
                  ) : currentGame.status === 'VOTING' ? (
                    <div className="space-y-4">
                      <h3 className="text-lg font-semibold text-[#1f1a17]">
                        Game {currentGame.gameNumber} {currentGame.isTiebreak ? '(Tie-Break)' : ''} - Rank Categories
                      </h3>
                      <p className="text-sm text-[#6b5e54]">
                        1st choice = 2 pts, 2nd = 1 pt, 3rd = 0 pts. Highest combined score is played.
                      </p>

                      <div className="space-y-2">
                        {ranking.map((cat, idx) => (
                          <div
                            key={cat}
                            className="flex items-center justify-between rounded-xl border border-[#E8DFCF] bg-[#F7EBE1]/50 px-4 py-3"
                          >
                            <div className="flex items-center gap-3">
                              <span className="font-mono text-sm font-bold text-[#953F4A]">
                                #{idx + 1} ({2 - idx} pts)
                              </span>
                              <span className="font-medium text-[#1f1a17]">{cat}</span>
                            </div>

                            {isParticipantInMatch && !myTeamVoted && (
                              <div className="flex gap-1">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => moveCategory(idx, -1)}
                                  className="rounded border border-[#E8DFCF] bg-white p-1.5 text-[#5c5047] hover:bg-[#EEE4CE] disabled:opacity-30"
                                >
                                  <ArrowUp className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === ranking.length - 1}
                                  onClick={() => moveCategory(idx, 1)}
                                  className="rounded border border-[#E8DFCF] bg-white p-1.5 text-[#5c5047] hover:bg-[#EEE4CE] disabled:opacity-30"
                                >
                                  <ArrowDown className="h-4 w-4" />
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>

                      {isParticipantInMatch ? (
                        myTeamVoted ? (
                          <div className="rounded-xl border border-[#E8DFCF] bg-[#F0E8D4] p-3 text-sm text-[#5c5047]">
                            Vote submitted! Waiting for opponent or timer...
                          </div>
                        ) : (
                          <button
                            onClick={handleSubmitVote}
                            disabled={submitting}
                            className="rounded-lg bg-[#1f1a17] px-5 py-2.5 text-sm font-medium text-[#F7EBE3] hover:bg-[#382f2a] disabled:opacity-40"
                          >
                            {submitting ? 'Submitting...' : 'Submit Category Ranking'}
                          </button>
                        )
                      ) : (
                        <div className="text-xs text-[#786a5e]">Spectating match vote...</div>
                      )}
                    </div>
                  ) : currentGame.status === 'PLAYING' && currentGame.problem ? (
                    <div className="space-y-6">
                      <div>
                        <div className="text-xs font-mono uppercase tracking-wider text-[#953F4A]">
                          Category: {currentGame.chosenCategory}
                        </div>
                        <h3 className="mt-1 text-2xl font-semibold text-[#1f1a17]">
                          {currentGame.problem.title}
                        </h3>
                      </div>

                      <MarkdownRenderer content={currentGame.problem.statementMd} />

                      {isParticipantInMatch && (
                        <form onSubmit={handleSubmitAnswer} className="space-y-3 border-t border-[#EADED5] pt-4">
                          <div className="text-xs text-[#6b5e54]">
                            Format: <strong className="text-[#1f1a17]">{currentGame.problem.answerType}</strong> • First correct answer wins!
                          </div>
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              required
                              value={answer}
                              onChange={(e) => setAnswer(e.target.value)}
                              placeholder="Enter your answer..."
                              className="flex-1 rounded-lg border border-[#E8DFCF] bg-[#F7EBE1]/50 px-4 py-2.5 font-mono text-sm text-[#1f1a17] focus:border-[#1f1a17] focus:bg-white focus:outline-none"
                            />
                            <button
                              type="submit"
                              disabled={submitting || Boolean(currentGame.pausedAt)}
                              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1f1a17] px-5 py-2.5 text-sm font-medium text-[#F7EBE3] hover:bg-[#382f2a] disabled:opacity-40"
                            >
                              <Send className="h-4 w-4" />
                              {submitting ? 'Submitting...' : 'Submit'}
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-[#EADED5] bg-[#F7EBE1]/50 p-6 text-center space-y-2">
                      <CheckCircle2 className="mx-auto h-6 w-6 text-[#786a5e]" />
                      <div className="font-semibold text-[#1f1a17]">
                        Game {currentGame.gameNumber} ended ({currentGame.status})
                      </div>
                      <div className="text-xs text-[#6b5e54]">
                        Waiting for organisers to start the next game...
                      </div>
                    </div>
                  )}

                  {feedback && (
                    <div
                      className={`rounded-xl border p-3 text-sm ${
                        feedback.type === 'success'
                          ? 'border-[#00946B]/30 bg-[#00946B]/10 text-[#007969]'
                          : feedback.type === 'warn'
                            ? 'border-amber-300 bg-amber-50 text-amber-800'
                            : 'border-[#C83D3C]/30 bg-[#C83D3C]/10 text-[#953F4A]'
                      }`}
                    >
                      {feedback.text}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </ParticipantShell>
  );
}
