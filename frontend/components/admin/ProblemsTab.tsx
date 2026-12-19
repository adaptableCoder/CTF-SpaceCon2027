'use client';

import { useState } from 'react';
import { Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { AnswerType, EventPhase, KnockoutRound } from '@/lib/types';
import { AdminProblem, AdminSet, RunAdminAction } from './types';

interface ProblemsTabProps {
  token: string;
  sets: AdminSet[];
  phase2Problems: AdminProblem[];
  currentPhase: EventPhase;
  runAction: RunAdminAction;
}

const inputClass =
  'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder-neutral-400 focus:border-neutral-950 focus:outline-none';

const DEFAULT_WEIGHTS: Record<'A' | 'B' | 'C', number[]> = {
  A: [10, 10, 10, 15, 15, 15, 15, 20, 20, 20],
  B: [15, 15, 15, 22, 22, 22, 22, 30, 30, 30],
  C: [25, 25, 25, 38, 38, 38, 38, 50, 50, 50],
};

function defaultWeightFor(setNumber: number, tier: 'A' | 'B' | 'C'): number {
  const idx = Math.min(Math.max(setNumber - 1, 0), 9);
  return DEFAULT_WEIGHTS[tier][idx] ?? 10;
}

export function ProblemsTab({ token, sets, phase2Problems, currentPhase, runAction }: ProblemsTabProps) {
  const [subTab, setSubTab] = useState<'PHASE1' | 'PHASE2'>('PHASE1');
  const canDelete = currentPhase === 'LOBBY';

  // Set Modal (Create or Edit)
  const [setModal, setSetModal] = useState<{
    mode: 'create' | 'edit';
    setId?: string;
    setNumber: number;
    topic: string;
  } | null>(null);

  // Problem Modal (Create or Edit)
  const [problemModal, setProblemModal] = useState<{
    mode: 'create' | 'edit';
    problemId?: string;
    phase: 'PHASE1' | 'PHASE2';
    setId: string;
    tier: 'A' | 'B' | 'C';
    weight: number;
    knockoutRound: KnockoutRound;
    category: string;
    difficultyLevel: number;
    title: string;
    statementMd: string;
    answerType: AnswerType;
    decimalPrecision: string;
    caseSensitive: boolean;
    acceptedAnswers: string;
  } | null>(null);

  // Delete Confirmation Modal
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'set'; id: string; label: string }
    | { kind: 'problem'; id: string; label: string }
    | null
  >(null);

  function openCreateSet() {
    const usedNumbers = new Set(sets.map((s) => s.setNumber));
    const nextNum = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].find((n) => !usedNumbers.has(n)) ?? 1;
    setSetModal({ mode: 'create', setNumber: nextNum, topic: '' });
  }

  function openEditSet(s: AdminSet) {
    setSetModal({ mode: 'edit', setId: s.id, setNumber: s.setNumber, topic: s.topic });
  }

  function openCreateProblemForSet(s: AdminSet, tier: 'A' | 'B' | 'C') {
    setProblemModal({
      mode: 'create',
      phase: 'PHASE1',
      setId: s.id,
      tier,
      weight: defaultWeightFor(s.setNumber, tier),
      knockoutRound: 'QF',
      category: 'Algorithms',
      difficultyLevel: 1,
      title: '',
      statementMd: '',
      answerType: 'INTEGER',
      decimalPrecision: '',
      caseSensitive: false,
      acceptedAnswers: '',
    });
  }

  function openCreatePhase2Problem(round: KnockoutRound = 'QF') {
    setProblemModal({
      mode: 'create',
      phase: 'PHASE2',
      setId: '',
      tier: 'A',
      weight: 0,
      knockoutRound: round,
      category: 'Algorithms',
      difficultyLevel: round === 'FINAL' ? 3 : round === 'SF' ? 2 : 1,
      title: '',
      statementMd: '',
      answerType: 'INTEGER',
      decimalPrecision: '',
      caseSensitive: false,
      acceptedAnswers: '',
    });
  }

  function openEditProblem(p: AdminProblem) {
    setProblemModal({
      mode: 'edit',
      problemId: p.id,
      phase: p.phase,
      setId: p.setId ?? '',
      tier: p.tier ?? 'A',
      weight: p.weight,
      knockoutRound: p.knockoutRound ?? 'QF',
      category: p.category ?? 'Algorithms',
      difficultyLevel: p.difficultyLevel,
      title: p.title,
      statementMd: p.statementMd,
      answerType: p.answerType,
      decimalPrecision: p.decimalPrecision !== null ? String(p.decimalPrecision) : '',
      caseSensitive: p.caseSensitive,
      acceptedAnswers: p.acceptedAnswers.join(', '),
    });
  }

  async function handleSaveSet(e: React.FormEvent) {
    e.preventDefault();
    if (!setModal) return;
    const target = setModal;
    setSetModal(null);

    if (target.mode === 'create') {
      await runAction(
        () =>
          apiFetch('/api/admin/sets', {
            method: 'POST',
            token,
            body: JSON.stringify({ setNumber: target.setNumber, topic: target.topic }),
          }),
        `Created Set ${target.setNumber}`
      );
    } else if (target.setId) {
      await runAction(
        () =>
          apiFetch(`/api/admin/sets/${target.setId}`, {
            method: 'PATCH',
            token,
            body: JSON.stringify({ setNumber: target.setNumber, topic: target.topic }),
          }),
        `Updated Set ${target.setNumber}`
      );
    }
  }

  async function handleSaveProblem(e: React.FormEvent) {
    e.preventDefault();
    if (!problemModal) return;
    const p = problemModal;
    setProblemModal(null);

    const payload = {
      phase: p.phase,
      setId: p.phase === 'PHASE1' ? p.setId : null,
      tier: p.phase === 'PHASE1' ? p.tier : null,
      weight: p.phase === 'PHASE1' ? p.weight : 0,
      knockoutRound: p.phase === 'PHASE2' ? p.knockoutRound : null,
      category: p.phase === 'PHASE2' ? p.category : null,
      difficultyLevel: p.phase === 'PHASE2' ? p.difficultyLevel : 1,
      title: p.title,
      statementMd: p.statementMd,
      answerType: p.answerType,
      decimalPrecision:
        p.answerType === 'DECIMAL' && p.decimalPrecision !== '' ? Number(p.decimalPrecision) : null,
      caseSensitive: p.caseSensitive,
      acceptedAnswers: p.acceptedAnswers
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    };

    if (p.mode === 'create') {
      await runAction(
        () =>
          apiFetch('/api/admin/problems', {
            method: 'POST',
            token,
            body: JSON.stringify(payload),
          }),
        `Created problem "${p.title}"`
      );
    } else if (p.problemId) {
      await runAction(
        () =>
          apiFetch(`/api/admin/problems/${p.problemId}`, {
            method: 'PATCH',
            token,
            body: JSON.stringify(payload),
          }),
        `Updated problem "${p.title}"`
      );
    }
  }

  const roundsList: Array<{ key: KnockoutRound | 'GENERAL'; label: string }> = [
    { key: 'QF', label: 'Quarter-Finals (QF)' },
    { key: 'SF', label: 'Semi-Finals (SF)' },
    { key: 'FINAL', label: 'Final (Higher Difficulty)' },
    { key: 'GENERAL', label: 'General Phase 2 Pool (Untagged)' },
  ];

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setSubTab('PHASE1')}
            className={`rounded-lg px-4 py-2 text-sm font-medium ${
              subTab === 'PHASE1'
                ? 'bg-neutral-950 text-white'
                : 'border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100'
            }`}
          >
            Phase 1 (Sets 1-10)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('PHASE2')}
            className={`rounded-lg px-4 py-2 text-sm font-medium ${
              subTab === 'PHASE2'
                ? 'bg-neutral-950 text-white'
                : 'border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100'
            }`}
          >
            Phase 2 (Knockout)
          </button>
        </div>

        {subTab === 'PHASE1' ? (
          <button
            type="button"
            onClick={openCreateSet}
            className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-950 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800"
          >
            <Plus className="h-3.5 w-3.5" />
            New Problem Set
          </button>
        ) : (
          <button
            type="button"
            onClick={() => openCreatePhase2Problem('QF')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-950 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Knockout Problem
          </button>
        )}
      </div>

      {/* PHASE 1 SETS LIST */}
      {subTab === 'PHASE1' ? (
        sets.length === 0 ? (
          <div className="rounded-xl border border-dashed border-neutral-300 bg-white p-12 text-center space-y-3">
            <div className="text-sm font-medium text-neutral-900">No Phase 1 problem sets yet</div>
            <p className="text-xs text-neutral-500 max-w-md mx-auto">
              Create Set 1 through Set 10, then add Tier A (Easy), Tier B (Medium), and Tier C (Hard) problems directly inside each set.
            </p>
            <button
              type="button"
              onClick={openCreateSet}
              className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-950 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Create Set 1
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {sets.map((s) => {
              const problemByTier = new Map(s.problems.map((p) => [p.tier, p]));
              return (
                <div key={s.id} className="rounded-xl border border-neutral-200 bg-white p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-3">
                    <div className="flex items-center gap-2.5">
                      <span className="rounded-md bg-neutral-950 px-2 py-0.5 font-mono text-xs font-semibold text-white">
                        Set {s.setNumber}
                      </span>
                      <span className="font-semibold text-neutral-950">{s.topic}</span>
                      {s.isVoided && (
                        <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700">
                          Voided
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditSet(s)}
                        className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                      >
                        <Pencil className="h-3 w-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void runAction(
                            () =>
                              apiFetch(`/api/admin/sets/${s.id}`, {
                                method: 'PATCH',
                                token,
                                body: JSON.stringify({ isVoided: !s.isVoided }),
                              }),
                            `Set ${s.setNumber} ${s.isVoided ? 'unvoided' : 'voided'}`
                          )
                        }
                        className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                      >
                        {s.isVoided ? 'Unvoid' : 'Void'}
                      </button>
                      <button
                        type="button"
                        disabled={!canDelete}
                        title={canDelete ? 'Delete set' : 'Locked after event starts; use Void instead'}
                        onClick={() =>
                          setDeleteTarget({
                            kind: 'set',
                            id: s.id,
                            label: `Set ${s.setNumber}: ${s.topic}`,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Trash2 className="h-3 w-3" /> Delete
                      </button>
                    </div>
                  </div>

                  {/* 3 Tier Slots (A, B, C) */}
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    {(['A', 'B', 'C'] as const).map((tier) => {
                      const p = problemByTier.get(tier);
                      const tierLabel = tier === 'A' ? 'Easy' : tier === 'B' ? 'Medium' : 'Hard';

                      if (!p) {
                        return (
                          <button
                            key={tier}
                            type="button"
                            onClick={() => openCreateProblemForSet(s, tier)}
                            className="flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-neutral-300 bg-neutral-50/70 p-6 text-center transition hover:border-neutral-950 hover:bg-neutral-100/70"
                          >
                            <Plus className="h-4 w-4 text-neutral-500" />
                            <span className="text-xs font-semibold text-neutral-800">
                              Add Tier {tier} ({tierLabel})
                            </span>
                            <span className="text-[11px] text-neutral-500">
                              Default {defaultWeightFor(s.setNumber, tier)} flags
                            </span>
                          </button>
                        );
                      }

                      return (
                        <div
                          key={p.id}
                          className="flex flex-col justify-between rounded-lg border border-neutral-200 bg-neutral-50 p-4 space-y-3"
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-mono font-semibold text-neutral-800">
                                Tier {p.tier} ({tierLabel}) • {p.weight} flags
                              </span>
                              {p.isVoided && (
                                <span className="text-[11px] font-semibold text-red-600">VOIDED</span>
                              )}
                            </div>
                            <div className="font-semibold text-sm text-neutral-950">{p.title}</div>
                            <div className="text-xs font-mono text-neutral-500 truncate">
                              {p.answerType}: {p.acceptedAnswers.join(' | ')}
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-1.5 pt-1 border-t border-neutral-200/70">
                            <button
                              type="button"
                              onClick={() => openEditProblem(p)}
                              className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2 py-1 text-[11px] font-medium text-neutral-800 hover:bg-neutral-100"
                            >
                              <Pencil className="h-3 w-3" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void runAction(
                                  () =>
                                    apiFetch(`/api/admin/problems/${p.id}/rescore`, {
                                      method: 'POST',
                                      token,
                                    }),
                                  `Re-scored ${p.title}`
                                )
                              }
                              className="inline-flex items-center gap-1 rounded bg-neutral-950 px-2 py-1 text-[11px] font-medium text-white hover:bg-neutral-800"
                            >
                              <RefreshCw className="h-3 w-3" /> Re-score
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void runAction(
                                  () =>
                                    apiFetch(`/api/admin/problems/${p.id}`, {
                                      method: 'PATCH',
                                      token,
                                      body: JSON.stringify({ isVoided: !p.isVoided }),
                                    }),
                                  `Updated ${p.title}`
                                )
                              }
                              className="rounded border border-neutral-300 bg-white px-2 py-1 text-[11px] text-neutral-700 hover:bg-neutral-100"
                            >
                              {p.isVoided ? 'Unvoid' : 'Void'}
                            </button>
                            <button
                              type="button"
                              disabled={!canDelete}
                              title={canDelete ? 'Delete problem' : 'Locked after event starts; use Void instead'}
                              onClick={() =>
                                setDeleteTarget({
                                  kind: 'problem',
                                  id: p.id,
                                  label: `Tier ${p.tier}: ${p.title}`,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-2 py-1 text-[11px] text-red-700 hover:bg-red-50 ml-auto disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* PHASE 2 KNOCKOUT PROBLEMS */
        <div className="space-y-5">
          {roundsList.map((r) => {
            const list = phase2Problems.filter((p) =>
              r.key === 'GENERAL' ? p.knockoutRound === null : p.knockoutRound === r.key
            );
            return (
              <div key={r.key} className="rounded-xl border border-neutral-200 bg-white p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-neutral-950">
                    {r.label} ({list.length})
                  </h3>
                  {r.key !== 'GENERAL' && (
                    <button
                      type="button"
                      onClick={() => openCreatePhase2Problem(r.key as KnockoutRound)}
                      className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                    >
                      <Plus className="h-3 w-3" /> Add to {r.key}
                    </button>
                  )}
                </div>

                {list.length === 0 ? (
                  <div className="text-xs text-neutral-400">No problems in this round yet.</div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    {list.map((p) => (
                      <div
                        key={p.id}
                        className="flex flex-col justify-between rounded-lg border border-neutral-200 bg-neutral-50 p-3.5 space-y-2.5"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-xs text-neutral-500">
                            <span className="font-mono font-medium text-neutral-800">{p.category}</span>
                            <span>Lvl {p.difficultyLevel}</span>
                          </div>
                          <div className="font-semibold text-sm text-neutral-950">{p.title}</div>
                          <div className="text-xs font-mono text-neutral-500 truncate">
                            {p.answerType}: {p.acceptedAnswers.join(' | ')}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 pt-2 border-t border-neutral-200/70">
                          <button
                            type="button"
                            onClick={() => openEditProblem(p)}
                            className="inline-flex items-center gap-1 rounded border border-neutral-300 bg-white px-2 py-1 text-[11px] font-medium text-neutral-800 hover:bg-neutral-100"
                          >
                            <Pencil className="h-3 w-3" /> Edit
                          </button>
                          <button
                            type="button"
                            disabled={!canDelete}
                            title={canDelete ? 'Delete problem' : 'Locked after event starts; use Void instead'}
                            onClick={() =>
                              setDeleteTarget({
                                kind: 'problem',
                                id: p.id,
                                label: p.title,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-2 py-1 text-[11px] text-red-700 hover:bg-red-50 ml-auto disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Trash2 className="h-3 w-3" /> Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* CREATE / EDIT SET MODAL */}
      {setModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
          <form
            onSubmit={handleSaveSet}
            className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-neutral-950">
                {setModal.mode === 'create' ? 'New Phase 1 Set' : `Edit Set ${setModal.setNumber}`}
              </h3>
              <button
                type="button"
                onClick={() => setSetModal(null)}
                className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-neutral-700">Set # (1-10)</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  required
                  value={setModal.setNumber}
                  onChange={(e) =>
                    setSetModal({ ...setModal, setNumber: Number(e.target.value) })
                  }
                  className={inputClass}
                />
              </div>
              <div className="col-span-2">
                <label className="mb-1 block text-xs font-medium text-neutral-700">Topic</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Arrays & Strings"
                  value={setModal.topic}
                  onChange={(e) => setSetModal({ ...setModal, topic: e.target.value })}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSetModal(null)}
                className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-neutral-950 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800"
              >
                {setModal.mode === 'create' ? 'Create Set' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CREATE / EDIT PROBLEM MODAL */}
      {problemModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSaveProblem}
            className="w-full max-w-2xl rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-neutral-950">
                {problemModal.mode === 'create' ? 'Add Problem' : `Edit: ${problemModal.title}`}
              </h3>
              <button
                type="button"
                onClick={() => setProblemModal(null)}
                className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {problemModal.phase === 'PHASE1' ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-neutral-700">Set</label>
                  <select
                    value={problemModal.setId}
                    onChange={(e) => setProblemModal({ ...problemModal, setId: e.target.value })}
                    className={inputClass}
                  >
                    {sets.map((s) => (
                      <option key={s.id} value={s.id}>
                        Set {s.setNumber}: {s.topic}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-neutral-700">Tier</label>
                  <select
                    value={problemModal.tier}
                    onChange={(e) =>
                      setProblemModal({
                        ...problemModal,
                        tier: e.target.value as 'A' | 'B' | 'C',
                      })
                    }
                    className={inputClass}
                  >
                    <option value="A">Tier A (Easy)</option>
                    <option value="B">Tier B (Medium)</option>
                    <option value="C">Tier C (Hard)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-neutral-700">Flags (Weight)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={problemModal.weight}
                    onChange={(e) =>
                      setProblemModal({ ...problemModal, weight: Number(e.target.value) })
                    }
                    className={inputClass}
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-neutral-700">Round</label>
                  <select
                    value={problemModal.knockoutRound}
                    onChange={(e) =>
                      setProblemModal({
                        ...problemModal,
                        knockoutRound: e.target.value as KnockoutRound,
                      })
                    }
                    className={inputClass}
                  >
                    <option value="QF">QF</option>
                    <option value="SF">SF</option>
                    <option value="FINAL">FINAL</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-neutral-700">Category</label>
                  <input
                    type="text"
                    required
                    value={problemModal.category}
                    onChange={(e) => setProblemModal({ ...problemModal, category: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-neutral-700">Difficulty</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={problemModal.difficultyLevel}
                    onChange={(e) =>
                      setProblemModal({
                        ...problemModal,
                        difficultyLevel: Number(e.target.value),
                      })
                    }
                    className={inputClass}
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-neutral-700">Title</label>
                <input
                  type="text"
                  required
                  value={problemModal.title}
                  onChange={(e) => setProblemModal({ ...problemModal, title: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-neutral-700">Answer Type</label>
                <select
                  value={problemModal.answerType}
                  onChange={(e) =>
                    setProblemModal({
                      ...problemModal,
                      answerType: e.target.value as AnswerType,
                    })
                  }
                  className={inputClass}
                >
                  <option value="INTEGER">INTEGER</option>
                  <option value="DECIMAL">DECIMAL</option>
                  <option value="STRING">STRING</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-neutral-700">
                Statement (Markdown + LaTeX)
              </label>
              <textarea
                rows={5}
                required
                value={problemModal.statementMd}
                onChange={(e) =>
                  setProblemModal({ ...problemModal, statementMd: e.target.value })
                }
                className={inputClass}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-neutral-700">
                  Accepted Answers (comma-separated)
                </label>
                <input
                  type="text"
                  required
                  value={problemModal.acceptedAnswers}
                  onChange={(e) =>
                    setProblemModal({ ...problemModal, acceptedAnswers: e.target.value })
                  }
                  className={inputClass}
                />
              </div>
              {problemModal.answerType === 'DECIMAL' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-neutral-700">
                    Decimal Places
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={problemModal.decimalPrecision}
                    onChange={(e) =>
                      setProblemModal({ ...problemModal, decimalPrecision: e.target.value })
                    }
                    className={inputClass}
                  />
                </div>
              )}
              {problemModal.answerType === 'STRING' && (
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-neutral-700">
                    <input
                      type="checkbox"
                      checked={problemModal.caseSensitive}
                      onChange={(e) =>
                        setProblemModal({ ...problemModal, caseSensitive: e.target.checked })
                      }
                    />
                    Case sensitive
                  </label>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setProblemModal(null)}
                className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-neutral-950 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800"
              >
                {problemModal.mode === 'create' ? 'Create Problem' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
          <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-neutral-950">
              Delete {deleteTarget.kind === 'set' ? 'Problem Set' : 'Problem'}?
            </h3>
            <p className="mt-2 text-sm text-neutral-600">
              Are you sure you want to delete <strong>{deleteTarget.label}</strong>?
              {deleteTarget.kind === 'set' &&
                ' All problems and locks inside this set will also be deleted.'}
            </p>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = deleteTarget;
                  setDeleteTarget(null);
                  const url =
                    target.kind === 'set'
                      ? `/api/admin/sets/${target.id}`
                      : `/api/admin/problems/${target.id}`;
                  void runAction(
                    () => apiFetch(url, { method: 'DELETE', token }),
                    `Deleted ${target.label}`
                  );
                }}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
