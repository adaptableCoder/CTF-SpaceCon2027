'use client';

import { useState } from 'react';
import Papa from 'papaparse';
import { AlertTriangle, CheckCircle2, Copy, Download, Eye, Lock, Mail, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { EventPhase } from '@/lib/types';
import { AdminTeam, RunAdminAction, TeamMember } from './types';

interface TeamsTabProps {
  token: string;
  teams: AdminTeam[];
  currentPhase: EventPhase;
  runAction: RunAdminAction;
}

const REQUIRED_COLUMNS = [
  'Team Name',
  'Leader Name',
  'Leader Email',
  'Leader Phone',
  'Leader College',
  'Member 2 Name',
  'Member 2 Email',
  'Member 2 Phone',
  'Member 2 College',
] as const;

const OPTIONAL_COLUMNS = [
  'Member 3 Name',
  'Member 3 Email',
  'Member 3 Phone',
  'Member 3 College',
] as const;

function pickField(row: Record<string, string>, keys: string[]): string {
  for (const k of keys) {
    if (row[k] !== undefined && row[k] !== null && String(row[k]).trim() !== '') {
      return String(row[k]).trim();
    }
  }
  return '';
}

/**
 * Cleans phone numbers and recovers digits if Excel saved them in scientific notation (e.g. 9.87654E+09).
 */
function normalizePhone(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  if (/^\d+\.0+$/.test(s)) {
    return s.split('.')[0];
  }
  if (/^\d+(?:\.\d+)?[eE][+-]?\d+$/.test(s)) {
    const num = Number(s);
    if (Number.isFinite(num)) {
      return num.toFixed(0);
    }
  }
  return s;
}

function MemberCell({
  name,
  email,
  phone,
  college,
  emptyLabel = '-',
}: {
  name?: string;
  email?: string;
  phone?: string;
  college?: string;
  emptyLabel?: string;
}) {
  if (!name) {
    return <span className="text-neutral-400">{emptyLabel}</span>;
  }
  return (
    <>
      <div className="font-medium text-neutral-900">{name}</div>
      <div className="text-neutral-500">{email || '-'}</div>
      <div className="text-neutral-500 font-mono">{phone || '-'}</div>
      {college && <div className="text-neutral-500">{college}</div>}
    </>
  );
}

export function TeamsTab({ token, teams, currentPhase, runAction }: TeamsTabProps) {
  const [missingColumns, setMissingColumns] = useState<string[]>([]);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [emailPreview, setEmailPreview] = useState<{
    subject: string;
    html: string;
    configured: boolean;
  } | null>(null);
  const canDeleteAll = currentPhase === 'LOBBY';

  async function openEmailPreview(sampleTeam?: AdminTeam) {
    try {
      const qs = new URLSearchParams({
        teamName: sampleTeam?.teamName || 'Alpha Warriors',
        username: sampleTeam?.username || 'alpha-warriors-1a2b',
        password: sampleTeam?.password || 'Xy7Kp9Mn2Q',
      });
      const res = await apiFetch<{ subject: string; html: string; configured: boolean }>(
        `/api/admin/teams/email-preview?${qs.toString()}`,
        { token }
      );
      setEmailPreview(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load email preview');
    }
  }

  function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        const headers = results.meta.fields ?? [];
        const normalizedHeaders = new Set(headers.map((h) => h.trim().toLowerCase()));

        const missingReq = REQUIRED_COLUMNS.filter(
          (col) => !normalizedHeaders.has(col.toLowerCase())
        );
        const missingOpt = OPTIONAL_COLUMNS.filter(
          (col) => !normalizedHeaders.has(col.toLowerCase())
        );
        setMissingColumns([...missingReq, ...missingOpt]);

        if (missingReq.length > 0) {
          toast.warning(`Missing CSV columns: ${missingReq.join(', ')}`);
        }

        const mapped = results.data
          .map((rawRow) => {
            const row: Record<string, string> = {};
            for (const [k, v] of Object.entries(rawRow)) {
              row[k.trim().toLowerCase()] = v;
            }

            const teamName = pickField(row, ['team name', 'teamname', 'team_name']);
            const leaderName = pickField(row, ['leader name', 'leadername', 'name']) || 'Leader';
            const leaderEmail = pickField(row, ['leader email', 'leaderemail', 'email']) || 'missing@example.com';
            const leaderPhone = normalizePhone(
              pickField(row, ['leader phone', 'leaderphone', 'phone', 'mobile'])
            ) || '0000000000';
            const leaderCollege = pickField(row, ['leader college', 'leadercollege', 'college']);

            const members: TeamMember[] = [];
            const m2Name = pickField(row, ['member 2 name', 'member2 name', 'member2_name']);
            if (m2Name) {
              members.push({
                name: m2Name,
                email: pickField(row, ['member 2 email', 'member2 email', 'member2_email']),
                phone: normalizePhone(
                  pickField(row, ['member 2 phone', 'member2 phone', 'member2_phone'])
                ),
                college: pickField(row, ['member 2 college', 'member2 college', 'member2_college']),
              });
            }

            const m3Name = pickField(row, ['member 3 name', 'member3 name', 'member3_name']);
            if (m3Name) {
              members.push({
                name: m3Name,
                email: pickField(row, ['member 3 email', 'member3 email', 'member3_email']),
                phone: normalizePhone(
                  pickField(row, ['member 3 phone', 'member3 phone', 'member3_phone'])
                ),
                college: pickField(row, ['member 3 college', 'member3 college', 'member3_college']),
              });
            }

            return { teamName, leaderName, leaderEmail, leaderPhone, leaderCollege, members };
          })
          .filter((t) => t.teamName.length > 0);

        if (mapped.length === 0) {
          toast.error('No valid team rows found in CSV (missing Team Name).');
          return;
        }

        let importSummary = `Imported ${mapped.length} team(s)`;
        await runAction(async () => {
          const res = await apiFetch<{
            importedCount: number;
            skippedCount: number;
            skipped: Array<{ teamName: string; reason: string }>;
          }>('/api/admin/teams/import', {
            method: 'POST',
            token,
            body: JSON.stringify({ teams: mapped }),
          });
          importSummary = `Imported ${res.importedCount} team(s)${
            res.skippedCount > 0 ? ` (${res.skippedCount} skipped)` : ''
          }`;
          if (res.skippedCount > 0) {
            toast.warning(
              `${res.skippedCount} row(s) skipped: ${res.skipped
                .slice(0, 3)
                .map((s) => `${s.teamName} (${s.reason})`)
                .join(', ')}${res.skippedCount > 3 ? '...' : ''}`
            );
          }
        }, importSummary);
      },
    });
    e.target.value = '';
  }

  function downloadSampleCsv() {
    // Prefix phone numbers with Excel text formula ="..." only when needed, or standard +91 string
    const sample = Papa.unparse([
      {
        'Team Name': 'Example Team',
        'Leader Name': 'Aarav Sharma',
        'Leader Email': 'aarav@college.edu',
        'Leader Phone': '+91 9876543210',
        'Leader College': 'NSUT',
        'Member 2 Name': 'Diya Patel',
        'Member 2 Email': 'diya@college.edu',
        'Member 2 Phone': '+91 9876543211',
        'Member 2 College': 'NSUT',
        'Member 3 Name': '',
        'Member 3 Email': '',
        'Member 3 Phone': '',
        'Member 3 College': '',
      },
    ]);
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'unstop-teams-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportAllCredentials() {
    const rows = teams.map((t) => ({
      'Team Name': t.teamName,
      Username: t.username,
      Password: t.password ?? '',
      'Leader Name': t.leaderName,
      'Leader Email': t.leaderEmail,
      'Leader Phone': `="${t.leaderPhone}"`,
      'Leader College': t.leaderCollege,
      Status: t.status,
      'Email Sent': t.credentialsSentAt ? new Date(t.credentialsSentAt).toLocaleString() : 'No',
    }));
    const csv = Papa.unparse(rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'spacecon-ctf-all-credentials.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  const pendingTeams = teams.filter(
    (t) => t.status === 'ELIGIBLE' && !t.credentialsSentAt && t.password
  );
  const pendingEmailCount = pendingTeams.length;

  async function sendPendingEmailsBatched() {
    const batchSize = 10;
    let totalSent = 0;
    let totalFailed = 0;

    for (let i = 0; i < pendingTeams.length; i += batchSize) {
      const chunkIds = pendingTeams.slice(i, i + batchSize).map((t) => t.id);
      const res = await apiFetch<{
        sentCount: number;
        failedCount: number;
      }>('/api/admin/teams/send-credentials', {
        method: 'POST',
        token,
        body: JSON.stringify({ teamIds: chunkIds }),
      });
      totalSent += res.sentCount;
      totalFailed += res.failedCount;
    }

    if (totalFailed > 0) {
      toast.warning(`Emailed ${totalSent} team(s), ${totalFailed} failed`);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-neutral-200 bg-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-neutral-950">Teams &amp; Credentials</h2>
            <p className="mt-1 text-xs text-neutral-500">
              Upload your Unstop CSV to create team logins, then export or email credentials directly to leaders.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void openEmailPreview(teams[0])}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
            >
              <Eye className="h-3.5 w-3.5" />
              Preview Email
            </button>

            <button
              type="button"
              onClick={downloadSampleCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
            >
              <Download className="h-3.5 w-3.5" />
              Sample CSV
            </button>

            {teams.length > 0 && (
              <button
                type="button"
                onClick={exportAllCredentials}
                className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
              >
                <Download className="h-3.5 w-3.5" />
                Export Credentials
              </button>
            )}

            {pendingEmailCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  void runAction(
                    sendPendingEmailsBatched,
                    `Processed credential emails for ${pendingEmailCount} team(s)`
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
              >
                <Mail className="h-3.5 w-3.5" />
                Email Pending ({pendingEmailCount})
              </button>
            )}

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-neutral-950 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800">
              <Upload className="h-3.5 w-3.5" />
              Upload CSV
              <input type="file" accept=".csv" onChange={handleCsvUpload} className="hidden" />
            </label>

            {teams.length > 0 && (
              <button
                type="button"
                disabled={!canDeleteAll}
                title={
                  canDeleteAll
                    ? 'Delete all imported teams'
                    : `Locked during ${currentPhase} phase`
                }
                onClick={() => setConfirmDeleteAll(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {canDeleteAll ? (
                  <Trash2 className="h-3.5 w-3.5" />
                ) : (
                  <Lock className="h-3.5 w-3.5" />
                )}
                Delete All
              </button>
            )}
          </div>
        </div>

        {missingColumns.length > 0 && (
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
            <div>
              <span className="font-semibold">Absent CSV columns detected:</span>{' '}
              <span className="font-mono">{missingColumns.join(', ')}</span>
            </div>
          </div>
        )}
      </div>

      <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
        <table className="w-full min-w-[1300px] text-left text-sm">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase text-neutral-500">
            <tr>
              <th className="px-4 py-3 whitespace-nowrap">Team Name</th>
              <th className="px-4 py-3 whitespace-nowrap">Credentials</th>
              <th className="px-4 py-3 whitespace-nowrap">Login &amp; Email</th>
              <th className="px-4 py-3 whitespace-nowrap">Leader</th>
              <th className="px-4 py-3 whitespace-nowrap">Member 2</th>
              <th className="px-4 py-3 whitespace-nowrap">Member 3</th>
              <th className="px-4 py-3 whitespace-nowrap">Status</th>
              <th className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {teams.map((t) => {
              const members = Array.isArray(t.membersJson) ? t.membersJson : [];
              const m2 = members[0];
              const m3 = members[1];

              return (
                <tr key={t.id} className="hover:bg-neutral-50/70 align-top">
                  <td className="px-4 py-3 font-medium text-neutral-950 whitespace-nowrap">
                    {t.teamName}
                  </td>

                  <td className="px-4 py-3 font-mono text-xs whitespace-nowrap space-y-1">
                    <div className="text-neutral-700">{t.username}</div>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-neutral-900">
                        {t.password ?? '-'}
                      </span>
                      {t.password && (
                        <button
                          type="button"
                          title="Copy credentials"
                          onClick={() => {
                            navigator.clipboard.writeText(
                              `Username: ${t.username}\nPassword: ${t.password}`
                            );
                            toast.success('Credentials copied');
                          }}
                          className="text-neutral-400 hover:text-neutral-800"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>

                  <td className="px-4 py-3 text-xs whitespace-nowrap space-y-1">
                    {t.credentialsSentAt ? (
                      <div className="inline-flex items-center gap-1 text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Emailed {new Date(t.credentialsSentAt).toLocaleTimeString()}
                      </div>
                    ) : (
                      <div className="text-amber-700">Email Pending</div>
                    )}
                    <div className="text-neutral-500">
                      {t.lastLoginAt
                        ? `Logged in ${new Date(t.lastLoginAt).toLocaleTimeString()}`
                        : 'Not logged in yet'}
                    </div>
                  </td>

                  <td className="px-4 py-3 text-xs text-neutral-700 whitespace-nowrap">
                    <MemberCell
                      name={t.leaderName}
                      email={t.leaderEmail}
                      phone={t.leaderPhone}
                      college={t.leaderCollege}
                    />
                  </td>

                  <td className="px-4 py-3 text-xs text-neutral-700 whitespace-nowrap">
                    <MemberCell
                      name={m2?.name}
                      email={m2?.email}
                      phone={m2?.phone}
                      college={m2?.college}
                      emptyLabel="Not provided"
                    />
                  </td>

                  <td className="px-4 py-3 text-xs text-neutral-700 whitespace-nowrap">
                    <MemberCell
                      name={m3?.name}
                      email={m3?.email}
                      phone={m3?.phone}
                      college={m3?.college}
                    />
                  </td>

                  <td className="px-4 py-3 whitespace-nowrap">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        t.status === 'ELIGIBLE'
                          ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                          : t.status === 'WITHDRAWN'
                            ? 'border border-neutral-300 bg-neutral-100 text-neutral-700'
                            : 'border border-red-200 bg-red-50 text-red-700'
                      }`}
                    >
                      {t.status === 'ELIGIBLE'
                        ? 'Eligible'
                        : t.status === 'DISQUALIFIED'
                          ? 'Disqualified'
                          : 'Withdrawn'}
                    </span>
                  </td>

                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void runAction(
                            () =>
                              apiFetch('/api/admin/teams/send-credentials', {
                                method: 'POST',
                                token,
                                body: JSON.stringify({ teamIds: [t.id] }),
                              }),
                            `Emailed credentials to ${t.leaderEmail}`
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                      >
                        <Mail className="h-3 w-3" />
                        {t.credentialsSentAt ? 'Resend' : 'Email'}
                      </button>

                      {t.status === 'ELIGIBLE' ? (
                        <button
                          onClick={() =>
                            void runAction(
                              () =>
                                apiFetch(`/api/admin/teams/${t.id}`, {
                                  method: 'PATCH',
                                  token,
                                  body: JSON.stringify({ status: 'DISQUALIFIED' }),
                                }),
                              `${t.teamName} disqualified`
                            )
                          }
                          className="rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                        >
                          Disqualify
                        </button>
                      ) : (
                        <button
                          onClick={() =>
                            void runAction(
                              () =>
                                apiFetch(`/api/admin/teams/${t.id}`, {
                                  method: 'PATCH',
                                  token,
                                  body: JSON.stringify({ status: 'ELIGIBLE' }),
                                }),
                              `${t.teamName} reinstated`
                            )
                          }
                          className="rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
                        >
                          Reinstate
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {teams.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-xs text-neutral-400">
                  No teams imported yet. Click Upload CSV to import teams.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {confirmDeleteAll && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
          <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-neutral-950">Delete All Teams?</h3>
            <p className="mt-2 text-sm text-neutral-600">
              This will permanently delete all <strong>{teams.length}</strong> imported team(s) and their credentials. Your admin account will not be affected.
            </p>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteAll(false)}
                className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteAll(false);
                  void runAction(
                    () => apiFetch('/api/admin/teams', { method: 'DELETE', token }),
                    'All teams deleted'
                  );
                }}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700"
              >
                Confirm Delete All
              </button>
            </div>
          </div>
        </div>
      )}

      {emailPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-neutral-200 bg-white shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4">
              <div>
                <h3 className="text-sm font-semibold text-neutral-950">Credential Email Preview</h3>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Subject: <span className="font-medium text-neutral-800">{emailPreview.subject}</span>
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-neutral-100 p-4">
              <iframe
                title="Email Preview"
                srcDoc={emailPreview.html}
                sandbox="allow-popups allow-popups-to-escape-sandbox"
                className="h-[460px] w-full rounded-lg border border-neutral-200 bg-white"
              />
            </div>

            <div className="flex justify-end border-t border-neutral-200 px-5 py-3">
              <button
                type="button"
                onClick={() => setEmailPreview(null)}
                className="rounded-lg bg-neutral-950 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
