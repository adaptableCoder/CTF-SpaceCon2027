'use client';

import { AdminSubmission } from './types';

interface LogsTabProps {
  submissions: AdminSubmission[];
  statusFilter: string;
  onStatusFilterChange: (status: string) => void;
}

export function LogsTab({ submissions, statusFilter, onStatusFilterChange }: LogsTabProps) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <select
          value={statusFilter}
          onChange={(e) => onStatusFilterChange(e.target.value)}
          className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All Statuses</option>
          <option value="CORRECT">CORRECT</option>
          <option value="WRONG">WRONG</option>
          <option value="INVALID_FORMAT">INVALID_FORMAT</option>
          <option value="VOIDED">VOIDED</option>
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
        <table className="w-full min-w-[600px] text-left text-xs">
          <thead className="border-b border-neutral-200 bg-neutral-50 uppercase text-neutral-500">
            <tr>
              <th className="px-4 py-3">Time</th>
              <th className="px-4 py-3">Team</th>
              <th className="px-4 py-3">Problem</th>
              <th className="px-4 py-3">Input</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {submissions.map((s) => (
              <tr key={s.id} className="hover:bg-neutral-50/70">
                <td className="px-4 py-2.5 font-mono text-neutral-500 whitespace-nowrap">
                  {new Date(s.submittedAt).toLocaleTimeString()}
                </td>
                <td className="px-4 py-2.5 font-medium text-neutral-950">{s.team.teamName}</td>
                <td className="px-4 py-2.5 text-neutral-700">{s.problem.title}</td>
                <td className="px-4 py-2.5 font-mono text-neutral-900">{s.rawInput}</td>
                <td className="px-4 py-2.5 font-mono">{s.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
