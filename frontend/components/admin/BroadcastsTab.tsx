'use client';

import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { Announcement } from '@/lib/types';
import { RunAdminAction } from './types';

interface BroadcastsTabProps {
  token: string;
  announcements: Announcement[];
  runAction: RunAdminAction;
}

const inputClass =
  'w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder-neutral-400 focus:border-neutral-950 focus:outline-none';

export function BroadcastsTab({ token, announcements, runAction }: BroadcastsTabProps) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [targetPhase, setTargetPhase] = useState<'ALL' | 'PHASE1' | 'PHASE2'>('ALL');
  const [confirmDelete, setConfirmDelete] = useState<Announcement | null>(null);

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-neutral-200 bg-white p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-semibold text-neutral-950">Send Broadcast Message</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <input
            type="text"
            placeholder="Title (e.g. Set 4 Clarification)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={`${inputClass} sm:col-span-3`}
          />
          <select
            value={targetPhase}
            onChange={(e) => setTargetPhase(e.target.value as 'ALL' | 'PHASE1' | 'PHASE2')}
            className={inputClass}
          >
            <option value="ALL">All Phases</option>
            <option value="PHASE1">Phase 1 Only</option>
            <option value="PHASE2">Phase 2 Only</option>
          </select>
        </div>
        <textarea
          rows={3}
          placeholder="Message to all connected teams..."
          value={body}
          onChange={(e) => setBody(e.target.value)}
          className={inputClass}
        />
        <button
          onClick={() =>
            void runAction(async () => {
              await apiFetch('/api/admin/announcements', {
                method: 'POST',
                token,
                body: JSON.stringify({ title, bodyMd: body, targetPhase }),
              });
              setTitle('');
              setBody('');
            }, 'Broadcast sent to teams')
          }
          className="rounded-lg bg-neutral-950 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
        >
          Send Broadcast
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase text-neutral-500">
            <tr>
              <th className="px-4 py-3">Timestamp</th>
              <th className="px-4 py-3">Target</th>
              <th className="px-4 py-3">Title</th>
              <th className="px-4 py-3">Message</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {announcements.map((a) => (
              <tr key={a.id} className="hover:bg-neutral-50/70">
                <td className="px-4 py-3 font-mono text-xs text-neutral-500 whitespace-nowrap">
                  {new Date(a.createdAt).toLocaleString()}
                </td>
                <td className="px-4 py-3">
                  <span className="rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-0.5 text-xs font-medium text-neutral-700">
                    {a.targetPhase}
                  </span>
                </td>
                <td className="px-4 py-3 font-medium text-neutral-950">{a.title}</td>
                <td className="px-4 py-3 text-xs text-neutral-600 max-w-md">{a.bodyMd}</td>
                <td className="px-4 py-3 text-right">
                  <button
                    onClick={() => setConfirmDelete(a)}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </td>
              </tr>
            ))}
            {announcements.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-xs text-neutral-400">
                  No broadcasts sent yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
          <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-neutral-950">Delete Broadcast?</h3>
            <p className="mt-2 text-sm text-neutral-600">
              Are you sure you want to delete <strong>{confirmDelete.title}</strong>? This action cannot be undone.
            </p>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                onClick={() => setConfirmDelete(null)}
                className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  const target = confirmDelete;
                  setConfirmDelete(null);
                  void runAction(
                    () =>
                      apiFetch(`/api/admin/announcements/${target.id}`, {
                        method: 'DELETE',
                        token,
                      }),
                    'Broadcast deleted'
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
