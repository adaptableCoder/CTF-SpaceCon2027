import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { prisma } from '../db/prisma';

export type AuthPayload =
  | {
      role: 'ADMIN';
      username: string;
    }
  | {
      role: 'TEAM';
      teamId: string;
      username: string;
      teamName: string;
    };

declare global {
  namespace Express {
    interface Request {
      user?: AuthPayload;
    }
  }
}

export function signToken(payload: AuthPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export function verifyToken(token: string): AuthPayload {
  return jwt.verify(token, env.JWT_SECRET) as AuthPayload;
}

const TEAM_STATUS_TTL_MS = 15_000;
const teamStatusCache = new Map<string, { status: string; expiresAt: number }>();

export function invalidateTeamStatusCache(teamId: string): void {
  teamStatusCache.delete(teamId);
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing or invalid Authorization header' });
    return;
  }

  const token = header.slice(7);
  try {
    const payload = verifyToken(token);
    if (payload.role === 'ADMIN') {
      req.user = payload;
      next();
      return;
    }

    const now = Date.now();
    const cached = teamStatusCache.get(payload.teamId);

    let status: string | null = null;
    if (cached && cached.expiresAt > now) {
      status = cached.status;
    } else {
      const team = await prisma.team.findUnique({
        where: { id: payload.teamId },
        select: { status: true },
      });
      if (team) {
        status = team.status;
        teamStatusCache.set(payload.teamId, {
          status: team.status,
          expiresAt: now + TEAM_STATUS_TTL_MS,
        });
      }
    }

    if (!status || status !== 'ELIGIBLE') {
      res.status(403).json({ error: `Team is ${status ? status.toLowerCase() : 'ineligible'}` });
      return;
    }
    req.user = payload;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  if (req.user.role !== 'ADMIN') {
    res.status(403).json({ error: 'Admin access required' });
    return;
  }
  next();
}

export function requireTeam(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  if (req.user.role !== 'TEAM') {
    res.status(403).json({ error: 'Participant team account required' });
    return;
  }
  next();
}
