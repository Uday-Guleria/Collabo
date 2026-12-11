import { io as connect } from 'socket.io-client';

// Test environment: throw-away database, fixed secret. Must run before the app is imported.
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123456';
process.env.NODE_ENV = 'test';
process.env.SEED_DEMO = 'false';
process.env.RATE_LIMIT_API_PER_MIN = '100000';
process.env.RATE_LIMIT_AUTH_PER_15MIN = '100000';
process.env.RATE_LIMIT_LOGIN_FAILS = '100000';
process.env.LIVEKIT_URL = process.env.TEST_LIVEKIT_URL || 'ws://127.0.0.1:7880';
process.env.LIVEKIT_API_KEY = process.env.TEST_LIVEKIT_KEY || 'devkey';
process.env.LIVEKIT_API_SECRET = process.env.TEST_LIVEKIT_SECRET || 'secret';
const dbName = `collabo_test_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
process.env.MONGODB_URI = `${process.env.TEST_MONGODB_BASE || 'mongodb://127.0.0.1:27017'}/${dbName}`;

export async function startTestServer() {
  const mongoose = (await import('mongoose')).default;
  const { connectDB } = await import('../config/db.js');
  const { createServer } = await import('../bootstrap.js');
  await connectDB();
  const { server, io } = createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const boardService = await import('../services/boardService.js');

  const api = async (method, path, { token, body } = {}) => {
    const res = await fetch(`${base}/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };

  const sockets = [];
  const socket = (token) => {
    const s = connect(base, { auth: token ? { token } : {}, transports: ['websocket'], reconnection: false });
    sockets.push(s);
    return s;
  };

  const stop = async () => {
    sockets.forEach((s) => s.close());
    await boardService.flushAll();
    io.close();
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  };

  return { base, api, socket, stop, boardService, mongoose };
}

export const connected = (s) =>
  new Promise((resolve, reject) => {
    s.once('connect', () => resolve(s));
    s.once('connect_error', (e) => reject(e));
  });

export const emitAck = (s, event, payload, ms = 3000) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`no ack for ${event} within ${ms}ms`)), ms);
    s.emit(event, payload, (res) => {
      clearTimeout(t);
      resolve(res);
    });
  });

export const nextEvent = (s, event, ms = 2000) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timed out waiting for ${event}`)), ms);
    s.once(event, (data) => {
      clearTimeout(t);
      resolve(data);
    });
  });

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
