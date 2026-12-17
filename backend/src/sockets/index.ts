import { Server as HttpServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { env } from '../config/env';
import { verifyToken, AuthPayload } from '../middleware/auth';

let io: SocketIOServer | null = null;

export function initSocketIO(httpServer: HttpServer): SocketIOServer {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.FRONTEND_URL,
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token as string | undefined;
    if (!token) {
      return next(new Error('Authentication token required'));
    }
    try {
      const user = verifyToken(token);
      socket.data.user = user;
      return next();
    } catch {
      return next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user as AuthPayload;
    socket.join('global');

    if (user.role === 'ADMIN') {
      socket.join('admin');
    } else {
      socket.join(`team:${user.teamId}`);
    }

    socket.on('match:join', (matchId: string) => {
      if (typeof matchId === 'string' && matchId.length > 0) {
        socket.join(`match:${matchId}`);
      }
    });

    socket.on('match:leave', (matchId: string) => {
      if (typeof matchId === 'string' && matchId.length > 0) {
        socket.leave(`match:${matchId}`);
      }
    });
  });

  return io;
}

export function getIO(): SocketIOServer | null {
  return io;
}
