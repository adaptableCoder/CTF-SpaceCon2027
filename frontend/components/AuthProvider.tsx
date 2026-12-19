'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { apiFetch, ApiError, SOCKET_URL } from '@/lib/api';
import { AdminUser, AuthUser, TeamInfo } from '@/lib/types';

interface AuthContextValue {
  token: string | null;
  team: TeamInfo | null;
  adminToken: string | null;
  admin: AdminUser | null;
  loading: boolean;
  socket: Socket | null;
  serverOffsetMs: number;
  syncServerTime: (serverTimeIso?: string) => void;
  login: (username: string, password: string) => Promise<AuthUser>;
  logout: () => void;
  logoutAdmin: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const TEAM_TOKEN_KEY = 'spacecon_ctf_team_token';
const ADMIN_TOKEN_KEY = 'spacecon_ctf_admin_token';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [team, setTeam] = useState<TeamInfo | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [socket, setSocket] = useState<Socket | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);

  const syncServerTime = useCallback((serverTimeIso?: string) => {
    if (!serverTimeIso) return;
    const serverMs = new Date(serverTimeIso).getTime();
    if (!Number.isNaN(serverMs)) {
      setServerOffsetMs(serverMs - Date.now());
    }
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(TEAM_TOKEN_KEY);
    setToken(null);
    setTeam(null);
    socketRef.current?.disconnect();
    socketRef.current = null;
    setSocket(null);
  }, []);

  const logoutAdmin = useCallback(() => {
    localStorage.removeItem(ADMIN_TOKEN_KEY);
    setAdminToken(null);
    setAdmin(null);
  }, []);

  useEffect(() => {
    const savedTeam = localStorage.getItem(TEAM_TOKEN_KEY);
    const savedAdmin = localStorage.getItem(ADMIN_TOKEN_KEY);

    const tasks: Promise<void>[] = [];

    if (savedTeam) {
      const fetchTeamSession = (): Promise<void> =>
        apiFetch<{ user: AuthUser; serverTime: string }>('/api/auth/me', { token: savedTeam })
          .then((res) => {
            if (res.user.role === 'TEAM') {
              setToken(savedTeam);
              setTeam(res.user);
              syncServerTime(res.serverTime);
            } else {
              localStorage.removeItem(TEAM_TOKEN_KEY);
            }
          })
          .catch((err) => {
            if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
              localStorage.removeItem(TEAM_TOKEN_KEY);
              return;
            }
            // Transient network/timeout error: keep token in localStorage and retry once
            return new Promise<void>((resolve) => setTimeout(resolve, 2000)).then(() =>
              apiFetch<{ user: AuthUser; serverTime: string }>('/api/auth/me', { token: savedTeam })
                .then((res) => {
                  if (res.user.role === 'TEAM') {
                    setToken(savedTeam);
                    setTeam(res.user);
                    syncServerTime(res.serverTime);
                  } else {
                    localStorage.removeItem(TEAM_TOKEN_KEY);
                  }
                })
                .catch((retryErr) => {
                  if (retryErr instanceof ApiError && (retryErr.status === 401 || retryErr.status === 403)) {
                    localStorage.removeItem(TEAM_TOKEN_KEY);
                  }
                })
            );
          });
      tasks.push(fetchTeamSession());
    }

    if (savedAdmin) {
      tasks.push(
        apiFetch<{ user: AuthUser; serverTime: string }>('/api/auth/me', { token: savedAdmin })
          .then((res) => {
            if (res.user.role === 'ADMIN') {
              setAdminToken(savedAdmin);
              setAdmin(res.user);
              syncServerTime(res.serverTime);
            } else {
              localStorage.removeItem(ADMIN_TOKEN_KEY);
            }
          })
          .catch((err) => {
            if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
              localStorage.removeItem(ADMIN_TOKEN_KEY);
            }
          })
      );
    }

    Promise.all(tasks).finally(() => {
      setLoading(false);
    });
  }, [syncServerTime]);

  useEffect(() => {
    if (!token) return;
    const s = io(SOCKET_URL, {
      auth: { token },
      transports: ['websocket', 'polling'],
    });
    s.on('team:status_changed', (payload: { status?: string }) => {
      if (payload.status && payload.status !== 'ELIGIBLE') {
        logout();
      }
    });
    socketRef.current = s;
    setSocket(s);

    return () => {
      s.disconnect();
      socketRef.current = null;
      setSocket(null);
    };
  }, [token, logout]);

  const login = useCallback(
    async (username: string, password: string) => {
      const res = await apiFetch<{ token: string; user: AuthUser; serverTime: string }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ username, password }),
        }
      );

      if (res.user.role === 'ADMIN') {
        localStorage.setItem(ADMIN_TOKEN_KEY, res.token);
        setAdminToken(res.token);
        setAdmin(res.user);
      } else {
        localStorage.setItem(TEAM_TOKEN_KEY, res.token);
        setToken(res.token);
        setTeam(res.user);
      }

      syncServerTime(res.serverTime);
      return res.user;
    },
    [syncServerTime]
  );

  return (
    <AuthContext.Provider
      value={{
        token,
        team,
        adminToken,
        admin,
        loading,
        socket,
        serverOffsetMs,
        syncServerTime,
        login,
        logout,
        logoutAdmin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
