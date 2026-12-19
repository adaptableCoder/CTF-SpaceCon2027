import { Router } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { env } from '../config/env';
import { prisma } from '../db/prisma';
import { requireAuth, signToken } from '../middleware/auth';
import { loginRateLimiter } from '../middleware/rateLimit';
import { decryptSecret } from '../utils/crypto';

const router = Router();

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

router.post('/login', loginRateLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Username and password are required' });
    return;
  }

  const username = parsed.data.username.trim();
  const password = parsed.data.password;

  // Env-backed Admin authentication (no DB row needed)
  if (username === env.ADMIN_USERNAME) {
    if (!env.ADMIN_PASSWORD || !safeEqual(password, env.ADMIN_PASSWORD)) {
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }

    const token = signToken({
      role: 'ADMIN',
      username: env.ADMIN_USERNAME,
    });

    res.json({
      token,
      user: {
        role: 'ADMIN' as const,
        username: env.ADMIN_USERNAME,
      },
      serverTime: new Date().toISOString(),
    });
    return;
  }

  const team = await prisma.team.findUnique({ where: { username } });

  if (!team) {
    res.status(401).json({ error: 'Invalid credentials' });
    return;
  }

  if (team.status !== 'ELIGIBLE') {
    res.status(403).json({ error: `Team is ${team.status.toLowerCase()}` });
    return;
  }

  const decrypted = decryptSecret(team.encryptedPassword);
  const valid =
    decrypted !== null
      ? safeEqual(password, decrypted)
      : await bcrypt.compare(password, team.passwordHash);
  if (!valid) {
    res.status(401).json({ error: 'Invalid credentials' });
    return;
  }

  void prisma.team
    .update({
      where: { id: team.id },
      data: { lastLoginAt: new Date() },
    })
    .catch(() => {});

  const token = signToken({
    role: 'TEAM',
    teamId: team.id,
    username: team.username,
    teamName: team.teamName,
  });

  res.json({
    token,
    user: {
      role: 'TEAM' as const,
      id: team.id,
      teamName: team.teamName,
      username: team.username,
      status: team.status,
    },
    serverTime: new Date().toISOString(),
  });
});

router.get('/me', requireAuth, async (req, res) => {
  if (req.user!.role === 'ADMIN') {
    res.json({
      user: {
        role: 'ADMIN' as const,
        username: req.user!.username,
      },
      serverTime: new Date().toISOString(),
    });
    return;
  }

  const team = await prisma.team.findUnique({
    where: { id: req.user!.teamId },
    select: {
      id: true,
      teamName: true,
      username: true,
      status: true,
      leaderName: true,
    },
  });

  if (!team) {
    res.status(404).json({ error: 'Team not found' });
    return;
  }

  res.json({
    user: {
      role: 'TEAM' as const,
      ...team,
    },
    serverTime: new Date().toISOString(),
  });
});

export default router;
