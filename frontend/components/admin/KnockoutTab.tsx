'use client';

import { useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { KnockoutMatch } from '@/lib/types';
import { RunAdminAction } from './types';

interface KnockoutTabProps {
  token: string;
  matches: KnockoutMatch[];
  runAction: RunAdminAction;
}

export function KnockoutTab({ token, matches, runAction }: KnockoutTabProps) {
  const [categoriesInput, setCategoriesInput] = useState<Record<string, string>>({});
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-3 rounded-xl border border-neutral-200 bg-white p-5">
        <button
          onClick={() =>
            void runAction(
              () => apiFetch('/api/admin/phase2/seed', { method: 'POST', token, body: JSON.stringify({}) }),
              'Seeded Top 8 into Quarter-Finals'
            )
          }
          className="rounded-lg bg-neutral-950 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
        >
          Auto-Seed Top 8 (QF)
        </button>
        <button
          onClick={() =>
            void runAction(
              () =>
                apiFetch('/api/admin/phase2/advance', {
                  method: 'POST',
                  token,
                  body: JSON.stringify({ fromRound: 'QF' }),
                }),
              'Advanced QF winners to Semi-Finals'
            )
          }
          className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-800 hover:bg-neutral-50"
        >
          Advance QF → SF
        </button>
        <button
          onClick={() =>
            void runAction(
              () =>
                apiFetch('/api/admin/phase2/advance', {
                  method: 'POST',
                  token,
                  body: JSON.stringify({ fromRound: 'SF' }),
                }),
              'Advanced SF winners to Final'
            )
          }
          className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-800 hover:bg-neutral-50"
        >
          Advance SF → Final
        </button>
        <button
          type="button"
          disabled={matches.length === 0}
          onClick={() => setConfirmReset(true)}
          className="sm:ml-auto inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Trash2 className="h-4 w-4" />
          Reset Bracket
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {matches.map((m) => (
          <div key={m.id} className="rounded-xl border border-neutral-200 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-xs font-mono uppercase text-neutral-500">
                {m.round} Match {m.bracketSlot} • {m.status}
              </div>
              <div className="font-mono text-sm font-bold text-neutral-950">
                {m.teamAScore} - {m.teamBScore}
              </div>
            </div>
            <div className="text-sm font-semibold text-neutral-950">
              #{m.teamASeed} {m.teamA.teamName} vs #{m.teamBSeed} {m.teamB.teamName}
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                placeholder="3 categories (e.g. DSA, Crypto, Math)"
                value={categoriesInput[m.id] ?? ''}
                onChange={(e) =>
                  setCategoriesInput((prev) => ({ ...prev, [m.id]: e.target.value }))
                }
                className="min-w-[180px] flex-1 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs"
              />
              <button
                onClick={() => {
                  const cats = (categoriesInput[m.id] ?? '')
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean);
                  void runAction(
                    () =>
                      apiFetch(`/api/admin/phase2/matches/${m.id}/start-game`, {
                        method: 'POST',
                        token,
                        body: JSON.stringify({ offeredCategories: cats, isTiebreak: false }),
                      }),
                    'Started category vote'
                  );
                }}
                className="rounded-lg bg-neutral-950 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800"
              >
                Start Game
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                onClick={() =>
                  void runAction(
                    () => apiFetch(`/api/admin/phase2/matches/${m.id}/pause`, { method: 'POST', token }),
                    'Match paused'
                  )
                }
                className="rounded-lg border border-neutral-300 px-2.5 py-1 text-xs text-neutral-700 hover:bg-neutral-100"
              >
                Pause
              </button>
              <button
                onClick={() =>
                  void runAction(
                    () => apiFetch(`/api/admin/phase2/matches/${m.id}/resume`, { method: 'POST', token }),
                    'Match resumed'
                  )
                }
                className="rounded-lg border border-neutral-300 px-2.5 py-1 text-xs text-neutral-700 hover:bg-neutral-100"
              >
                Resume
              </button>
              <button
                onClick={() =>
                  void runAction(
                    () => apiFetch(`/api/admin/phase2/matches/${m.id}/replay`, { method: 'POST', token }),
                    'Last game marked REPLAYED'
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-xs text-red-700 hover:bg-red-50"
              >
                <RotateCcw className="h-3 w-3" /> Replay Last
              </button>
            </div>
          </div>
        ))}
      </div>

      {confirmReset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
          <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-neutral-950">Reset Knockout Bracket?</h3>
            <p className="mt-2 text-sm text-neutral-600">
              This will delete all <strong>{matches.length}</strong> seeded match(es) and any games/votes inside them, returning the Phase 2 bracket to an unseeded state.
            </p>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmReset(false);
                  void runAction(
                    () => apiFetch('/api/admin/phase2/seed', { method: 'DELETE', token }),
                    'Knockout bracket reset'
                  );
                }}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700"
              >
                Confirm Reset
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
