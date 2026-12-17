import http from 'http';
import express from 'express';
import cors from 'cors';
import { env } from './config/env';
import { prisma } from './db/prisma';
import { initSocketIO } from './sockets';
import authRoutes from './routes/auth';
import phase1Routes from './routes/phase1';
import phase2Routes from './routes/phase2';
import adminRoutes from './routes/admin';
import announcementRoutes from './routes/announcements';
import { recoverActiveKnockoutTimers } from './services/knockout';

const app = express();
const server = http.createServer(app);

app.set('trust proxy', 1);

app.use(
  cors({
    origin: env.FRONTEND_URL,
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));

// Health check for Render + Supabase keepalive
app.get('/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ ok: true, db: 'connected', serverTime: new Date().toISOString() });
  } catch (err) {
    console.error('Health check failed:', err);
    res.status(500).json({ ok: false, db: 'disconnected' });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/phase1', phase1Routes);
app.use('/api/phase2', phase2Routes);
app.use('/api/admin', adminRoutes);
app.use('/api/announcements', announcementRoutes);

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled error:', err);
  const status = (err as { status?: number })?.status ?? 500;
  const message = status < 500 && err instanceof Error ? err.message : 'Internal server error';
  res.status(status).json({ error: message });
});

initSocketIO(server);

server.listen(env.PORT, () => {
  console.log(`CTF Backend listening on port ${env.PORT} (${env.NODE_ENV})`);
  void recoverActiveKnockoutTimers().catch((err) => {
    console.error('Failed to recover knockout timers:', err);
  });
});
