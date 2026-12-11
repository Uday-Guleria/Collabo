import http from 'http';
import { createApp } from './app.js';
import { initializeSocket } from './services/socketService.js';

// Builds the HTTP + Socket.IO server without starting it (used by server.js and the tests).
export const createServer = () => {
  const app = createApp();
  const server = http.createServer(app);
  const io = initializeSocket(server);
  app.set('io', io);
  return { app, server, io };
};
