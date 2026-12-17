'use client';

import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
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
    </div>
  );
}
