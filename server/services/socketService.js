import { Server } from 'socket.io';
import { config } from '../config/env.js';
import { createLimiter } from '../utils/quota.js';
import User from '../models/User.js';
import { verifyToken } from '../utils/jwt.js';
import { setupBoardSocket } from '../sockets/boardSocket.js';
import { setupChatSocket } from '../sockets/chatSocket.js';
import { setupPresenceSocket } from '../sockets/presenceSocket.js';

export const initializeSocket = (httpServer) => {
  const connectLimiter = createLimiter({ windowMs: 60 * 1000, max: 120 });
  const io = new Server(httpServer, {
    cors: { origin: config.corsOrigins, credentials: true },
    pingTimeout: 60000,
    pingInterval: 25000,
    maxHttpBufferSize: 1e6 // boards sync as small operations, not whole-board snapshots
  });

  // Every connection must present a valid JWT. The user comes from the database,
  // never from anything the client sends later.
  io.use(async (socket, next) => {
    // Throttle handshakes per visitor (behind a proxy the real address is in x-forwarded-for).
    const forwarded = config.trustProxy ? String(socket.handshake.headers['x-forwarded-for'] || '').split(',')[0].trim() : '';
    if (!connectLimiter.hit(forwarded || socket.handshake.address).ok) return next(new Error('Too many connections'));
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error('Authentication required'));
      const { id } = verifyToken(token);
      const user = await User.findById(id).select('name email avatar color').lean();
      if (!user) return next(new Error('Authentication required'));
      socket.data.user = user;
      next();
    } catch {
      next(new Error('Authentication required'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(`user:${socket.data.user._id}`);
    setupPresenceSocket(io, socket);
    setupBoardSocket(io, socket);
    setupChatSocket(io, socket);

    socket.on('error', (err) => {
      console.error(`[Socket ${socket.id}] error: ${err.message}`);
    });
  });

  return io;
};
