import { Router } from 'express';
import { prisma } from '../db/prisma';
import { requireAuth } from '../middleware/auth';
import { getCachedEventState } from '../services/eventStateCache';

const router = Router();

router.use(requireAuth);

router.get('/', async (_req, res) => {
  const eventState = await getCachedEventState();
  const currentPhase = eventState?.currentPhase ?? 'LOBBY';

  const announcements = await prisma.announcement.findMany({
    where: {
      targetPhase: { in: ['ALL', currentPhase] },
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });

  res.json({ announcements, serverTime: new Date().toISOString() });
});

export default router;
