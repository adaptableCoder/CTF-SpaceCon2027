'use client';

import { useCallback, useEffect, useState } from 'react';
import { Toaster, toast } from 'sonner';
import { Menu, RefreshCw } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { AdminLoginView } from '@/components/admin/AdminLoginView';
import { AdminSidebar, ADMIN_NAV_ITEMS } from '@/components/admin/AdminSidebar';
import { EventTab } from '@/components/admin/EventTab';
import { StandingsTab } from '@/components/admin/StandingsTab';
import { BroadcastsTab } from '@/components/admin/BroadcastsTab';
import { TeamsTab } from '@/components/admin/TeamsTab';
import { ProblemsTab } from '@/components/admin/ProblemsTab';
import { KnockoutTab } from '@/components/admin/KnockoutTab';
import { LogsTab } from '@/components/admin/LogsTab';
import {
  AdminProblem,
  AdminSet,
  AdminSubmission,
  AdminTab,
  AdminTeam,
} from '@/components/admin/types';
import { apiFetch } from '@/lib/api';
import { Announcement, EventState, KnockoutMatch, LeaderboardEntry } from '@/lib/types';

export default function AdminPage() {
  const { adminToken, admin, loading, logoutAdmin, syncServerTime } = useAuth();

  const [tab, setTab] = useState<AdminTab>('event');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const [eventState, setEventState] = useState<EventState | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [teams, setTeams] = useState<AdminTeam[]>([]);
  const [sets, setSets] = useState<AdminSet[]>([]);
  const [phase2Problems, setPhase2Problems] = useState<AdminProblem[]>([]);
  const [matches, setMatches] = useState<KnockoutMatch[]>([]);
  const [submissions, setSubmissions] = useState<AdminSubmission[]>([]);
  const [logStatusFilter, setLogStatusFilter] = useState('');

  const loadTab = useCallback(
    async (targetTab: AdminTab) => {
      if (!adminToken) return;
      try {
        if (targetTab === 'event') {
          const evRes = await apiFetch<{ eventState: EventState; serverTime: string }>(
            '/api/admin/event',
            { token: adminToken }
          );
          setEventState(evRes.eventState);
          syncServerTime(evRes.serverTime);
        } else if (targetTab === 'leaderboard') {
          const lbRes = await apiFetch<{
            eventState: EventState;
            leaderboard: LeaderboardEntry[];
            serverTime: string;
          }>('/api/admin/leaderboard', { token: adminToken });
          setEventState(lbRes.eventState);
          setLeaderboard(lbRes.leaderboard);
          syncServerTime(lbRes.serverTime);
        } else if (targetTab === 'broadcasts') {
          const annRes = await apiFetch<{ announcements: Announcement[] }>(
            '/api/admin/announcements',
            { token: adminToken }
          );
          setAnnouncements(annRes.announcements);
        } else if (targetTab === 'teams') {
          const [tRes, evRes] = await Promise.all([
            apiFetch<{ teams: AdminTeam[] }>('/api/admin/teams', { token: adminToken }),
            apiFetch<{ eventState: EventState; serverTime: string }>('/api/admin/event', {
              token: adminToken,
            }),
          ]);
          setTeams(tRes.teams);
          setEventState(evRes.eventState);
          syncServerTime(evRes.serverTime);
        } else if (targetTab === 'problems') {
          const [sRes, evRes] = await Promise.all([
            apiFetch<{ sets: AdminSet[]; phase2Problems: AdminProblem[] }>('/api/admin/sets', {
              token: adminToken,
            }),
            apiFetch<{ eventState: EventState; serverTime: string }>('/api/admin/event', {
              token: adminToken,
            }),
          ]);
          setSets(sRes.sets);
          setPhase2Problems(sRes.phase2Problems);
          setEventState(evRes.eventState);
          syncServerTime(evRes.serverTime);
        } else if (targetTab === 'knockout') {
          const bRes = await apiFetch<{ matches: KnockoutMatch[] }>('/api/phase2/bracket', {
            token: adminToken,
          });
          setMatches(bRes.matches);
        } else if (targetTab === 'logs') {
          const subRes = await apiFetch<{ submissions: AdminSubmission[] }>(
            `/api/admin/submissions${logStatusFilter ? `?status=${logStatusFilter}` : ''}`,
            { token: adminToken }
          );
          setSubmissions(subRes.submissions);
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to load admin data');
      }
    },
    [adminToken, syncServerTime, logStatusFilter]
  );

  useEffect(() => {
    if (!loading && adminToken && admin?.role === 'ADMIN') {
      void loadTab(tab);
    }
  }, [loading, adminToken, admin?.role, tab, loadTab]);

  async function handleRefresh() {
    if (busy) return;
    setBusy(true);
    try {
      await loadTab(tab);
      toast.success('Refreshed');
    } finally {
      setBusy(false);
    }
  }

  async function runAction(
    fn: () => Promise<void>,
    successMsg: string,
    refreshTab: AdminTab = tab
  ) {
    if (busy) return;
    setBusy(true);
    const promise = (async () => {
      await fn();
      await loadTab(refreshTab);
    })();

    toast.promise(promise, {
      loading: 'Updating...',
      success: successMsg,
      error: (err) => (err instanceof Error ? err.message : 'Action failed'),
    });

    try {
      await promise;
    } catch {
      // handled by toast.promise
    } finally {
      setBusy(false);
    }
  }

  if (!admin || admin.role !== 'ADMIN' || !adminToken) {
    return <AdminLoginView />;
  }

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 flex flex-col lg:flex-row">
      <Toaster richColors position="top-right" />

      <AdminSidebar
        admin={admin}
        activeTab={tab}
        mobileOpen={mobileMenuOpen}
        onSelectTab={setTab}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onLogout={logoutAdmin}
      />

      <main className="relative flex-1 min-w-0 p-4 sm:p-6 lg:p-8 space-y-6">
        {busy && (
          <div className="absolute inset-x-0 top-0 h-0.5 bg-neutral-200 overflow-hidden">
            <div className="h-full w-1/3 bg-neutral-950 animate-[pulse_1s_ease-in-out_infinite]" />
          </div>
        )}

        <div className="flex items-center justify-between gap-3 border-b border-neutral-200 pb-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="rounded-lg border border-neutral-200 bg-white p-2 text-neutral-700 hover:bg-neutral-100 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div>
              <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-neutral-950">
                {ADMIN_NAV_ITEMS.find((n) => n.id === tab)?.label}
              </h1>
              <p className="text-xs text-neutral-500 mt-0.5">
                Phase:{' '}
                <span className="font-mono font-medium text-neutral-900">
                  {eventState?.currentPhase ?? 'LOBBY'}
                </span>
              </p>
            </div>
          </div>

          <button
            disabled={busy}
            onClick={() => void handleRefresh()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {tab === 'event' && (
          <EventTab token={adminToken} eventState={eventState} runAction={runAction} />
        )}
        {tab === 'leaderboard' && (
          <StandingsTab
            token={adminToken}
            eventState={eventState}
            leaderboard={leaderboard}
            runAction={runAction}
          />
        )}
        {tab === 'broadcasts' && (
          <BroadcastsTab token={adminToken} announcements={announcements} runAction={runAction} />
        )}
        {tab === 'teams' && (
          <TeamsTab
            token={adminToken}
            teams={teams}
            currentPhase={eventState?.currentPhase ?? 'LOBBY'}
            runAction={runAction}
          />
        )}
        {tab === 'problems' && (
          <ProblemsTab
            token={adminToken}
            sets={sets}
            phase2Problems={phase2Problems}
            currentPhase={eventState?.currentPhase ?? 'LOBBY'}
            runAction={runAction}
          />
        )}
        {tab === 'knockout' && (
          <KnockoutTab token={adminToken} matches={matches} runAction={runAction} />
        )}
        {tab === 'logs' && (
          <LogsTab
            submissions={submissions}
            statusFilter={logStatusFilter}
            onStatusFilterChange={setLogStatusFilter}
          />
        )}
      </main>
    </div>
  );
}
