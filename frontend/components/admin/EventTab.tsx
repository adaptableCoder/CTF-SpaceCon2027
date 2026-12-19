'use client';

import { useState } from 'react';
import { Lock, Pause, Play } from 'lucide-react';
import { Countdown } from '@/components/Countdown';
import { apiFetch } from '@/lib/api';
import { EventPhase, EventState } from '@/lib/types';
import { RunAdminAction } from './types';

interface EventTabProps {
  token: string;
  eventState: EventState | null;
  runAction: RunAdminAction;
}

export function EventTab({ token, eventState, runAction }: EventTabProps) {
  const [extendMinutes, setExtendMinutes] = useState(10);
  const [pendingPhase, setPendingPhase] = useState<EventPhase | null>(null);
  const currentPhase = eventState?.currentPhase ?? 'LOBBY';
  const isPhase1Active = currentPhase === 'PHASE1';

  function getPhaseConfirmDescription(target: EventPhase): string {
    if (isPhase1Active && target !== 'PHASE1') {
      return `Switching from PHASE1 to ${target} will immediately end Phase 1 submissions, clear the Phase 1 timer, and unlock the Phase 1 Standings in the Admin Panel.`;
    }
    if (target === 'PHASE1') {
      return 'Switching to PHASE1 will reveal all Phase 1 problem sets to participants and start a fresh 2-hour countdown timer.';
    }
    return `This will immediately switch all connected participants from ${currentPhase} to ${target}.`;
  }

  return (
    <div className="max-w-2xl space-y-6">
      {/* Section 1: Event Phase */}
      <div className="rounded-xl border border-neutral-200 bg-white p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-neutral-950">Event Phase</h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Switch the active competition stage across all connected participants.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(['LOBBY', 'PHASE1', 'BREAK', 'PHASE2', 'FINISHED'] as EventPhase[]).map((ph) => {
            const isCurrent = currentPhase === ph;
            return (
              <button
                key={ph}
                type="button"
                disabled={isCurrent}
                onClick={() => setPendingPhase(ph)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  isCurrent
                    ? 'bg-neutral-950 text-white cursor-default'
                    : 'border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100'
                }`}
              >
                {ph}
              </button>
            );
          })}
        </div>
      </div>

      {/* Section 2: Phase 1 Timer & Extend (greyed out when not in PHASE1) */}
      <div
        className={`rounded-xl border p-5 sm:p-6 space-y-5 transition ${
          isPhase1Active
            ? 'border-neutral-200 bg-white'
            : 'border-neutral-200 bg-neutral-100/80 opacity-50 pointer-events-none select-none'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-neutral-950">Phase 1 Timer Controls</h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              {isPhase1Active
                ? 'Pause, resume, or extend the 2-hour elimination round.'
                : 'Locked: switch event phase to PHASE1 to enable timer controls.'}
            </p>
          </div>

          {isPhase1Active && eventState?.phase1EndsAt ? (
            <Countdown
              variant="admin"
              label="Phase 1"
              endsAt={eventState.phase1EndsAt}
              pausedAt={eventState.phase1PausedAt}
            />
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-neutral-200/70 px-3 py-1.5 text-xs font-medium text-neutral-600">
              <Lock className="h-3.5 w-3.5" />
              Inactive
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-neutral-100 pt-4">
          <button
            disabled={!isPhase1Active}
            onClick={() =>
              void runAction(
                () => apiFetch('/api/admin/phase1/pause', { method: 'POST', token }),
                'Phase 1 paused'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs font-medium text-neutral-800 hover:bg-neutral-100 disabled:cursor-not-allowed"
          >
            <Pause className="h-3.5" /> Pause
          </button>
          <button
            disabled={!isPhase1Active}
            onClick={() =>
              void runAction(
                () => apiFetch('/api/admin/phase1/resume', { method: 'POST', token }),
                'Phase 1 resumed'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs font-medium text-neutral-800 hover:bg-neutral-100 disabled:cursor-not-allowed"
          >
            <Play className="h-3.5" /> Resume
          </button>
          <div className="flex items-center gap-1.5 sm:ml-auto">
            <input
              type="number"
              min={1}
              max={180}
              disabled={!isPhase1Active}
              value={extendMinutes}
              onChange={(e) => setExtendMinutes(Number(e.target.value))}
              className="w-16 rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs disabled:cursor-not-allowed"
            />
            <button
              disabled={!isPhase1Active}
              onClick={() =>
                void runAction(
                  () =>
                    apiFetch('/api/admin/phase1/extend', {
                      method: 'POST',
                      token,
                      body: JSON.stringify({ minutes: extendMinutes }),
                    }),
                  `Extended Phase 1 by ${extendMinutes} minutes`
                )
              }
              className="rounded-lg bg-neutral-950 px-3 py-2 text-xs font-medium text-white hover:bg-neutral-800 disabled:cursor-not-allowed"
            >
              + Extend Min
            </button>
          </div>
        </div>
      </div>

      {pendingPhase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
          <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-neutral-950">
              Switch Phase to <span className="font-mono">{pendingPhase}</span>?
            </h3>
            <p className="mt-2 text-sm text-neutral-600 leading-relaxed">
              {getPhaseConfirmDescription(pendingPhase)}
            </p>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingPhase(null)}
                className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = pendingPhase;
                  setPendingPhase(null);
                  void runAction(
                    () =>
                      apiFetch('/api/admin/event', {
                        method: 'PATCH',
                        token,
                        body: JSON.stringify({ currentPhase: target }),
                      }),
                    `Phase switched to ${target}`
                  );
                }}
                className={`rounded-lg px-4 py-2 text-xs font-medium text-white ${
                  isPhase1Active && pendingPhase !== 'PHASE1'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-neutral-950 hover:bg-neutral-800'
                }`}
              >
                Confirm Switch
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
