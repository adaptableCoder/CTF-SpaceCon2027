import 'dotenv/config';
import { io, Socket } from 'socket.io-client';
import { prisma } from '../src/db/prisma';

const BASE_URL = process.env.SMOKE_BASE_URL || 'http://127.0.0.1:4000';
const TEAM_COUNT = 70;
const VIEWER_COUNT = 100;

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

function summarize(label: string, results: Array<{ ok: boolean; status: number; ms: number }>) {
  const okCount = results.filter((r) => r.ok).length;
  const failCount = results.length - okCount;
  const times = results.map((r) => r.ms).sort((a, b) => a - b);
  const statuses = results.reduce<Record<number, number>>((acc, r) => {
    acc[r.status] = (acc[r.status] ?? 0) + 1;
    return acc;
  }, {});
  console.log(
    `${label}: ${okCount}/${results.length} ok | fail=${failCount} | p50=${percentile(times, 50)}ms p95=${percentile(times, 95)}ms max=${times[times.length - 1] ?? 0}ms | statuses=${JSON.stringify(statuses)}`
  );
  if (failCount > 0) {
    throw new Error(`${label} had ${failCount} failure(s)`);
  }
}

async function timedFetch(url: string, init?: RequestInit) {
  const start = Date.now();
  const res = await fetch(url, init);
  const ms = Date.now() - start;
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, ms, data };
}

async function main() {
  const adminUsername = process.env.ADMIN_USERNAME || 'admin';
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword) {
    throw new Error('ADMIN_USERNAME / ADMIN_PASSWORD must be set in backend/.env');
  }

  console.log(`Running smoke test against ${BASE_URL} (${TEAM_COUNT} teams, ${VIEWER_COUNT} viewers)...`);

  const originalEventState = await prisma.eventState.findUnique({ where: { id: 'singleton' } });
  const existingSets = await prisma.problemSet.findMany({ select: { setNumber: true } });
  const usedSetNums = new Set(existingSets.map((s) => s.setNumber));
  const freeSetNum = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1].find((n) => !usedSetNums.has(n));
  if (!freeSetNum) {
    throw new Error('All 10 set numbers (1-10) already exist in DB; free 1 slot before running smoke test.');
  }

  let createdSetId: string | null = null;
  const createdUsernames: string[] = [];
  const sockets: Socket[] = [];

  try {
    // 1. Admin Login
    const adminLogin = await timedFetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: adminUsername, password: adminPassword }),
    });
    if (!adminLogin.ok) throw new Error(`Admin login failed: ${adminLogin.status}`);
    const adminToken = (adminLogin.data as { token: string }).token;

    // 2. Import 70 temporary teams
    const prefix = `__smoke_${Date.now()}`;
    const teamsPayload = Array.from({ length: TEAM_COUNT }, (_, i) => ({
      teamName: `${prefix}_Team_${i + 1}`,
      leaderName: `Leader ${i + 1}`,
      leaderEmail: `smoke${i + 1}@example.com`,
      leaderPhone: `9000000${String(i + 1).padStart(3, '0')}`,
      leaderCollege: 'NSUT',
      members: [],
    }));

    const importRes = await timedFetch(`${BASE_URL}/api/admin/teams/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ teams: teamsPayload }),
    });
    if (!importRes.ok) throw new Error(`Team import failed: ${importRes.status} ${JSON.stringify(importRes.data)}`);
    const creds = (importRes.data as { credentials: Array<{ username: string; password: string }> }).credentials;
    creds.forEach((c) => createdUsernames.push(c.username));
    const dbTeamCount = await prisma.team.count({ where: { username: { in: createdUsernames } } });
    console.log(`Imported ${creds.length} smoke-test teams (verified in DB: ${dbTeamCount}) in ${importRes.ms}ms`);

    // 3. Create temporary Set + Tier A problem & start PHASE1
    const setRes = await timedFetch(`${BASE_URL}/api/admin/sets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ setNumber: freeSetNum, topic: `${prefix}_Topic` }),
    });
    if (!setRes.ok) throw new Error(`Create set failed: ${setRes.status}`);
    createdSetId = (setRes.data as { set: { id: string } }).set.id;

    const probRes = await timedFetch(`${BASE_URL}/api/admin/problems`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        phase: 'PHASE1',
        setId: createdSetId,
        tier: 'A',
        weight: 10,
        title: 'Smoke Test Problem',
        statementMd: 'Compute $2 + 2$.',
        answerType: 'INTEGER',
        acceptedAnswers: ['4'],
      }),
    });
    if (!probRes.ok) throw new Error(`Create problem failed: ${probRes.status}`);
    const problemId = (probRes.data as { problem: { id: string } }).problem.id;

    await timedFetch(`${BASE_URL}/api/admin/event`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ currentPhase: 'PHASE1', phase1DurationMinutes: 120 }),
    });

    // 4. 70 Concurrent Team Logins
    const loginResults = await Promise.all(
      creds.map((c) =>
        timedFetch(`${BASE_URL}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: c.username, password: c.password }),
        })
      )
    );
    summarize('70 concurrent logins', loginResults);
    const teamTokens = loginResults.map((r) => (r.data as { token: string }).token);

    // 5. Connect 170 Concurrent Socket.IO Clients (70 teams + 100 viewers)
    const sockStart = Date.now();
    await Promise.all(
      Array.from({ length: TEAM_COUNT + VIEWER_COUNT }, (_, idx) => {
        const tok = teamTokens[idx % teamTokens.length];
        return new Promise<void>((resolve, reject) => {
          const s = io(BASE_URL, {
            auth: { token: tok },
            transports: ['websocket'],
            reconnection: false,
          });
          sockets.push(s);
          const timer = setTimeout(() => reject(new Error(`Socket ${idx} connect timeout`)), 10000);
          s.on('connect', () => {
            clearTimeout(timer);
            resolve();
          });
          s.on('connect_error', (err) => {
            clearTimeout(timer);
            reject(err);
          });
        });
      })
    );
    console.log(`Connected ${sockets.length} concurrent WebSockets in ${Date.now() - sockStart}ms`);

    // 6. 100 Concurrent Viewer Leaderboard Requests
    const viewerResults = await Promise.all(
      Array.from({ length: VIEWER_COUNT }, (_, i) =>
        timedFetch(`${BASE_URL}/api/phase1/leaderboard`, {
          headers: { Authorization: `Bearer ${teamTokens[i % teamTokens.length]}` },
        })
      )
    );
    summarize('100 concurrent viewer leaderboard fetches', viewerResults);

    // 7. 70 Concurrent Problem Opens
    const openResults = await Promise.all(
      teamTokens.map((tok) =>
        timedFetch(`${BASE_URL}/api/phase1/sets/${createdSetId}/open`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
          body: JSON.stringify({ problemId }),
        })
      )
    );
    summarize('70 concurrent problem opens', openResults);

    // 8. 70 Concurrent Answer Submissions
    const submitResults = await Promise.all(
      teamTokens.map((tok) =>
        timedFetch(`${BASE_URL}/api/phase1/sets/${createdSetId}/submit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
          body: JSON.stringify({ answer: '4' }),
        })
      )
    );
    summarize('70 concurrent answer submissions', submitResults);

    console.log('ALL SMOKE TESTS PASSED!');
  } finally {
    sockets.forEach((s) => s.disconnect());
    if (createdSetId) {
      await prisma.problemSet.delete({ where: { id: createdSetId } }).catch(() => {});
    }
    if (createdUsernames.length > 0) {
      await prisma.team.deleteMany({ where: { username: { in: createdUsernames } } }).catch(() => {});
    }
    if (originalEventState) {
      await prisma.eventState
        .update({
          where: { id: 'singleton' },
          data: {
            currentPhase: originalEventState.currentPhase,
            phase1StartsAt: originalEventState.phase1StartsAt,
            phase1EndsAt: originalEventState.phase1EndsAt,
            phase1PausedAt: originalEventState.phase1PausedAt,
            phase1TotalPausedMs: originalEventState.phase1TotalPausedMs,
          },
        })
        .catch(() => {});
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('Smoke test failed:', err);
  process.exit(1);
});
