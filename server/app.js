import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import mongoose from 'mongoose';
import { fileURLToPath } from 'url';
import { config } from './config/env.js';
import { notFound, errorHandler } from './middleware/error.js';
import { securityHeaders, rateLimit, loginGuard } from './middleware/security.js';
import authRoutes from './routes/authRoutes.js';
import workspaceRoutes from './routes/workspaceRoutes.js';
import whiteboardRoutes from './routes/whiteboardRoutes.js';
import huddleRoutes from './routes/huddleRoutes.js';
import aiRoutes from './routes/aiRoutes.js';
import assetRoutes from './routes/assetRoutes.js';
import inboxRoutes from './routes/inboxRoutes.js';
import userRoutes from './routes/userRoutes.js';
import { workspaceChatRoutes, chatSummaryRoutes } from './routes/chatRoutes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const createApp = () => {
  const app = express();
  const { rateLimit: limits } = config;

  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  app.use(securityHeaders());
  app.use(cors({ origin: config.corsOrigins, credentials: true }));
  app.use(express.json({ limit: '256kb' }));

  // Health check (Render pings this). Reports 503 when the database is unreachable.
  app.get('/api/health', (req, res) => {
    const db = mongoose.connection.readyState === 1;
    res.status(db ? 200 : 503).json({ status: db ? 'healthy' : 'degraded', db: db ? 'up' : 'down', timestamp: new Date().toISOString() });
  });

  // Lets the client know what this server offers (e.g. whether public demo accounts exist).
  app.get('/api/config', (req, res) => {
    res.status(200).json({ demoEnabled: config.seedDemo });
  });

  const api = express.Router();
  api.use(rateLimit({ windowMs: 60 * 1000, max: limits.apiPerMin }));
  api.use('/auth', rateLimit({ windowMs: 15 * 60 * 1000, max: limits.authPer15Min, skip: (req) => req.method === 'GET' || req.path === '/me' || req.path === '/profile', message: 'Too many sign-in attempts. Try again in a few minutes.' }));
  api.use('/auth/login', loginGuard({ max: limits.loginFailsPer15Min }));
  api.use('/auth', authRoutes);
  api.use('/workspaces', workspaceRoutes);
  api.use('/workspaces/:workspaceId/whiteboard', whiteboardRoutes);
  api.use('/workspaces/:workspaceId/huddle', huddleRoutes);
  api.use('/workspaces/:workspaceId/ai', aiRoutes);
  api.use('/workspaces/:workspaceId/assets', assetRoutes);
  api.use('/workspaces/:workspaceId/chat', workspaceChatRoutes);
  api.use('/chat', chatSummaryRoutes);
  api.use('/inbox', inboxRoutes);
  api.use('/users', userRoutes);
  app.use('/api', api);
  app.use('/api', (req, res) => res.status(404).json({ success: false, message: 'Not found' }));

  // Serve the built client when present (single-service deployment)
  const clientDist = path.resolve(__dirname, '../client/dist');
  if (fs.existsSync(clientDist)) {
    // Hashed build files never change, so browsers may cache them for a year; index.html must stay fresh.
    app.use('/assets', express.static(path.join(clientDist, 'assets'), { maxAge: '1y', immutable: true, fallthrough: false }));
    app.use(express.static(clientDist, { index: false, maxAge: '1h' }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/socket.io')) return next();
      res.set('Cache-Control', 'no-cache');
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
};

