'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, CheckCircle2, Lock, Send, XCircle } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { ParticipantShell } from '@/components/ParticipantShell';
import { Countdown } from '@/components/Countdown';
import { MarkdownRenderer } from '@/components/MarkdownRenderer';
import { apiFetch, ApiError } from '@/lib/api';
import { EventState, ProblemSetItem } from '@/lib/types';

export default function DashboardPage() {
  const { token, team, loading, socket, syncServerTime } = useAuth();
  const router = useRouter();

  const [eventState, setEventState] = useState<EventState | null>(null);
  const [sets, setSets] = useState<ProblemSetItem[]>([]);
  const [selectedSetId, setSelectedSetId] = useState<string | null>(null);
  const [confirmProblem, setConfirmProblem] = useState<{
    setId: string;
    problemId: string;
    tier: string;
    weight: number;
  } | null>(null);
  const [answerInput, setAnswerInput] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'warn'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadSets = useCallback(async () => {
    if (!token) return;
    try {
      setLoadError(null);
      const res = await apiFetch<{
        eventState: EventState | null;
        sets: ProblemSetItem[];
        serverTime: string;
      }>('/api/phase1/sets', { token });
      setEventState(res.eventState);
      setSets(res.sets);
      syncServerTime(res.serverTime);
      setSelectedSetId((prev) => prev ?? res.sets[0]?.id ?? null);
    } catch (err) {
      console.error(err);
      setLoadError(err instanceof Error ? err.message : 'Failed to load sets. Please retry.');
    }
  }, [token, syncServerTime]);

  useEffect(() => {
    if (!loading && !token) {
      router.replace('/login');
      return;
    }
    if (token) {
      void loadSets();
    }
  }, [loading, token, router, loadSets]);

  useEffect(() => {
    if (!team?.id || !selectedSetId) return;
    const saved = localStorage.getItem(`spacecon_ctf_draft_${team.id}_${selectedSetId}`);
    if (saved !== null) {
      setAnswerInput(saved);
    }
  }, [team?.id, selectedSetId]);

  useEffect(() => {
    if (!socket) return;

    const onEventUpdated = (payload: { eventState: EventState; serverTime: string }) => {
      setEventState(payload.eventState);
      syncServerTime(payload.serverTime);
      void loadSets();
    };
    const onTeamSync = () => {
      void loadSets();
    };

    socket.on('connect', onTeamSync);
    socket.on('event:updated', onEventUpdated);
    socket.on('team:set_locked', onTeamSync);
    socket.on('team:submission_result', onTeamSync);

    return () => {
      socket.off('connect', onTeamSync);
      socket.off('event:updated', onEventUpdated);
      socket.off('team:set_locked', onTeamSync);
      socket.off('team:submission_result', onTeamSync);
    };
  }, [socket, loadSets, syncServerTime]);

  async function handleConfirmOpen() {
    if (!token || !confirmProblem) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/phase1/sets/${confirmProblem.setId}/open`, {
        method: 'POST',
        token,
        body: JSON.stringify({ problemId: confirmProblem.problemId }),
      });
      setConfirmProblem(null);
      await loadSets();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to open problem' });
      setConfirmProblem(null);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitAnswer(e: React.FormEvent) {
    e.preventDefault();
    if (!token || !selectedSet) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        outcome: 'CORRECT' | 'WRONG';
        wrongCount: number;
        finalFlags: number;
      }>(`/api/phase1/sets/${selectedSet.id}/submit`, {
        method: 'POST',
        token,
        body: JSON.stringify({ answer: answerInput }),
      });
      if (res.outcome === 'CORRECT') {
        setFeedback({ type: 'success', text: `Correct! Earned ${res.finalFlags} flags for this set.` });
        setAnswerInput('');
        if (team?.id) {
          localStorage.removeItem(`spacecon_ctf_draft_${team.id}_${selectedSet.id}`);
        }
      } else {
        setFeedback({
          type: 'error',
          text: `Wrong answer (-1 flag). Wrong attempts in this set: ${res.wrongCount}`,
        });
      }
      await loadSets();
    } catch (err) {
      if (err instanceof ApiError && (err.data as { outcome?: string })?.outcome === 'INVALID_FORMAT') {
        setFeedback({
          type: 'warn',
          text: `Invalid format (no penalty): ${(err.data as { reason?: string })?.reason || err.message}`,
        });
      } else {
        setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Submission failed' });
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (loading || !team) {
    return <div className="min-h-screen beige-workspace p-8 text-[#786a5e]">Loading...</div>;
  }

  const selectedSet = sets.find((s) => s.id === selectedSetId) ?? null;
  const lockedProblem = selectedSet?.options.find((o) => o.id === selectedSet.lockedProblemId) ?? null;
  const totalFlags = sets.reduce((sum, s) => sum + (s.lock?.finalFlags ?? 0), 0);

  return (
    <ParticipantShell>
      <main className="mx-auto max-w-6xl px-4 sm:px-6 py-6 space-y-6">
        {/* Top Status Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#EADED5] bg-white p-5">
          <div>
            <h1 className="text-xl font-semibold text-[#1f1a17]">
              Phase 1: Elimination Round
            </h1>
            <div className="mt-0.5 text-xs text-[#6b5e54]">
              Status: <span className="font-mono font-semibold text-[#953F4A]">{eventState?.currentPhase ?? 'LOBBY'}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-lg border border-[#E8DFCF] bg-[#F6ECDF] px-4 py-1.5 text-center">
              <div className="text-[10px] uppercase tracking-wider text-[#786a5e]">Total Flags</div>
              <div className="font-mono text-lg font-bold text-[#1f1a17]">{totalFlags}</div>
            </div>

            {eventState?.currentPhase === 'PHASE1' && (
              <Countdown
                label="Round Ends"
                endsAt={eventState.phase1EndsAt}
                pausedAt={eventState.phase1PausedAt}
              />
            )}
          </div>
        </div>

        {loadError && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C83D3C]/30 bg-[#C83D3C]/10 px-4 py-3 text-sm text-[#953F4A]">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => void loadSets()}
              className="rounded-lg bg-[#1f1a17] px-3 py-1.5 text-xs font-medium text-[#F7EBE3] hover:bg-[#382f2a]"
            >
              Retry
            </button>
          </div>
        )}

        {eventState?.currentPhase === 'LOBBY' ? (
          <div className="rounded-xl border border-[#EADED5] bg-white p-14 text-center">
            <h2 className="text-xl font-semibold text-[#1f1a17]">
              Waiting for Phase 1 to Start
            </h2>
            <p className="mt-2 text-sm text-[#6b5e54]">
              All 10 problem sets will appear automatically as soon as the organisers begin the round.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left Sidebar: 10 Sets */}
            <div className="space-y-2 lg:col-span-4">
              {sets.map((set) => {
                const isSelected = set.id === selectedSetId;
                const solved = Boolean(set.lock?.solvedAt);
                const locked = Boolean(set.lockedProblemId);

                return (
                  <button
                    key={set.id}
                    onClick={() => {
                      setSelectedSetId(set.id);
                      setFeedback(null);
                      const saved = team?.id
                        ? localStorage.getItem(`spacecon_ctf_draft_${team.id}_${set.id}`)
                        : null;
                      setAnswerInput(saved ?? '');
                    }}
                    className={`w-full rounded-xl border p-3.5 text-left transition ${
                      isSelected
                        ? 'border-[#1f1a17] bg-[#EEE4CE] shadow-sm'
                        : 'border-[#EADED5] bg-white hover:bg-[#F7EBE1]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono uppercase tracking-wider text-[#786a5e]">
                        Set {set.setNumber}
                      </span>
                      {set.isVoided ? (
                        <span className="rounded bg-[#E8DFCF] px-2 py-0.5 text-xs text-[#6b5e54]">Voided</span>
                      ) : solved ? (
                        <span className="inline-flex items-center gap-1 rounded bg-[#00946B]/15 px-2 py-0.5 text-xs font-semibold text-[#007969]">
                          <CheckCircle2 className="h-3.5 w-3.5" /> +{set.lock?.finalFlags}
                        </span>
                      ) : locked ? (
                        <span className="inline-flex items-center gap-1 rounded bg-[#953F4A]/15 px-2 py-0.5 text-xs font-semibold text-[#953F4A]">
                          <Lock className="h-3 w-3" /> {set.lock?.finalFlags ?? 0} flags
                        </span>
                      ) : (
                        <span className="rounded bg-[#F0E8D4] px-2 py-0.5 text-xs text-[#5c5047]">Open</span>
                      )}
                    </div>
                    <div className="mt-1 font-semibold text-[#1f1a17]">{set.topic}</div>
                  </button>
                );
              })}
            </div>

            {/* Right Workspace */}
            <div className="lg:col-span-8">
              {selectedSet && !selectedSet.lockedProblemId && (
                <div className="rounded-xl border border-[#EADED5] bg-white p-6">
                  <h2 className="text-xl font-semibold text-[#1f1a17]">
                    Set {selectedSet.setNumber}: {selectedSet.topic}
                  </h2>
                  <p className="mt-1 text-sm text-[#6b5e54]">
                    Choose <strong>1 of 3</strong> problems. Once opened, your choice is final and the other two cannot be viewed.
                  </p>

                  <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
                    {selectedSet.options.map((opt) => (
                      <div
                        key={opt.id}
                        className="flex flex-col justify-between rounded-xl border border-[#E8DFCF] bg-[#F7EBE1]/60 p-5"
                      >
                        <div>
                          <div className="text-xs font-mono uppercase tracking-wider text-[#786a5e]">
                            Tier {opt.tier}
                          </div>
                          <div className="mt-1 text-lg font-semibold text-[#1f1a17]">
                            {opt.tier === 'A' ? 'Easy' : opt.tier === 'B' ? 'Medium' : 'Hard'}
                          </div>
                          <div className="mt-2 text-2xl font-bold text-[#953F4A]">
                            {opt.weight} <span className="text-sm font-normal text-[#786a5e]">flags</span>
                          </div>
                        </div>

                        <button
                          disabled={eventState?.currentPhase !== 'PHASE1' || opt.isVoided || selectedSet.isVoided}
                          onClick={() =>
                            setConfirmProblem({
                              setId: selectedSet.id,
                              problemId: opt.id,
                              tier: opt.tier,
                              weight: opt.weight,
                            })
                          }
                          className="mt-6 w-full rounded-lg bg-[#1f1a17] px-3 py-2 text-sm font-medium text-[#F7EBE3] transition hover:bg-[#382f2a] disabled:opacity-40"
                        >
                          Open Problem {opt.tier}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedSet && lockedProblem && (
                <div className="rounded-xl border border-[#EADED5] bg-white p-6 space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EADED5] pb-4">
                    <div>
                      <div className="text-xs font-mono uppercase tracking-wider text-[#953F4A]">
                        Set {selectedSet.setNumber} • Problem {lockedProblem.tier} ({lockedProblem.weight} flags)
                      </div>
                      <h2 className="mt-1 text-2xl font-semibold text-[#1f1a17]">
                        {lockedProblem.title}
                      </h2>
                    </div>
                    <div className="text-right text-xs text-[#6b5e54]">
                      <div>
                        Wrong attempts:{' '}
                        <span className="font-mono font-semibold text-[#C83D3C]">
                          {selectedSet.lock?.wrongCount ?? 0}
                        </span>
                      </div>
                      <div>
                        Set flags:{' '}
                        <span className="font-mono font-semibold text-[#007969]">
                          {selectedSet.lock?.finalFlags ?? 0}
                        </span>
                      </div>
                    </div>
                  </div>

                  <MarkdownRenderer content={lockedProblem.statementMd || ''} />

                  {selectedSet.lock?.solvedAt ? (
                    <div className="flex items-center gap-2 rounded-xl border border-[#00946B]/30 bg-[#00946B]/10 p-4 text-[#007969]">
                      <CheckCircle2 className="h-5 w-5" />
                      <span>
                        Solved! You earned <strong>{selectedSet.lock.finalFlags} flags</strong> for this set.
                      </span>
                    </div>
                  ) : (
                    <form onSubmit={handleSubmitAnswer} className="space-y-3 border-t border-[#EADED5] pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6b5e54]">
                        <span>
                          Expected format: <strong className="text-[#1f1a17]">{lockedProblem.answerType}</strong>
                          {lockedProblem.answerType === 'DECIMAL' && lockedProblem.decimalPrecision !== null
                            ? ` (${lockedProblem.decimalPrecision} decimal places)`
                            : ''}
                        </span>
                        <span>Each wrong submission costs 1 flag</span>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          required
                          value={answerInput}
                          onChange={(e) => {
                            const val = e.target.value;
                            setAnswerInput(val);
                            if (team?.id && selectedSet) {
                              if (val) {
                                localStorage.setItem(`spacecon_ctf_draft_${team.id}_${selectedSet.id}`, val);
                              } else {
                                localStorage.removeItem(`spacecon_ctf_draft_${team.id}_${selectedSet.id}`);
                              }
                            }
                          }}
                          placeholder="Enter your answer..."
                          className="flex-1 rounded-lg border border-[#E8DFCF] bg-[#F7EBE1]/50 px-4 py-2.5 font-mono text-sm text-[#1f1a17] placeholder-[#9c8c7e] focus:border-[#1f1a17] focus:bg-white focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={submitting || eventState?.currentPhase !== 'PHASE1'}
                          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1f1a17] px-5 py-2.5 text-sm font-medium text-[#F7EBE3] hover:bg-[#382f2a] disabled:opacity-40"
                        >
                          <Send className="h-4 w-4" />
                          {submitting ? 'Submitting...' : 'Submit'}
                        </button>
                      </div>
                    </form>
                  )}

                  {feedback && (
                    <div
                      className={`flex items-center gap-2 rounded-xl border p-3.5 text-sm ${
                        feedback.type === 'success'
                          ? 'border-[#00946B]/30 bg-[#00946B]/10 text-[#007969]'
                          : feedback.type === 'warn'
                            ? 'border-amber-300 bg-amber-50 text-amber-800'
                            : 'border-[#C83D3C]/30 bg-[#C83D3C]/10 text-[#953F4A]'
                      }`}
                    >
                      {feedback.type === 'success' ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                      ) : feedback.type === 'warn' ? (
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                      ) : (
                        <XCircle className="h-4 w-4 shrink-0" />
                      )}
                      <span>{feedback.text}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Lock Confirmation Modal */}
      {confirmProblem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
          <div className="w-full max-w-md rounded-2xl border border-[#EADED5] bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-[#1f1a17]">
              Lock Problem {confirmProblem.tier} ({confirmProblem.weight} flags)?
            </h3>
            <p className="mt-2 text-sm text-[#5c5047]">
              Per Section 4.6 of the rulebook, your choice is <strong>final</strong>. Once opened, you cannot view or switch to the other two problems in this set.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => setConfirmProblem(null)}
                className="rounded-lg border border-[#E8DFCF] bg-white px-4 py-2 text-sm text-[#5c5047] hover:bg-[#F7EBE1]"
              >
                Cancel
              </button>
              <button
                disabled={submitting}
                onClick={handleConfirmOpen}
                className="rounded-lg bg-[#1f1a17] px-4 py-2 text-sm font-medium text-[#F7EBE3] hover:bg-[#382f2a] disabled:opacity-50"
              >
                {submitting ? 'Opening...' : 'Confirm & Open'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ParticipantShell>
  );
}
