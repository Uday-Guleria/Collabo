import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load server/.env regardless of the directory the process was started from.
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const isProd = process.env.NODE_ENV === 'production';

const jwtSecret = process.env.JWT_SECRET || '';
if (!jwtSecret) {
  throw new Error(
    'JWT_SECRET is not set. Copy server/.env.example to server/.env and set a long random value.'
  );
}
if (jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters long.');
}
if (isProd && jwtSecret.includes('collabo_super_secret')) {
  throw new Error('JWT_SECRET is still the old sample value. Generate a new one before deploying.');
}

if (isProd && process.env.ALLOW_LOCAL_MONGODB !== 'true' && /^mongodb:\/\/(127\.0\.0\.1|localhost)/.test(process.env.MONGODB_URI || 'mongodb://127.0.0.1')) {
  throw new Error('MONGODB_URI points at localhost in production. Set it to your MongoDB Atlas connection string.');
}

export const config = {
  env: process.env.NODE_ENV || 'development',
  isProd,
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/collabo',
  jwtSecret,
  jwtExpire: process.env.JWT_EXPIRE || '7d',
  // Who may call the API from a browser on another origin. Unset in production = same origin only
  // (the server serves the client itself). In development any origin is allowed.
  corsOrigins: process.env.CLIENT_ORIGIN
    ? process.env.CLIENT_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean)
    : isProd ? false : true,
  // Number of reverse proxies in front (Render = 1) so req.ip is the visitor, not the proxy.
  trustProxy: process.env.TRUST_PROXY !== undefined ? Number(process.env.TRUST_PROXY) : isProd ? 1 : false,
  rateLimit: {
    apiPerMin: Number(process.env.RATE_LIMIT_API_PER_MIN) || 300,
    authPer15Min: Number(process.env.RATE_LIMIT_AUTH_PER_15MIN) || 30,
    loginFailsPer15Min: Number(process.env.RATE_LIMIT_LOGIN_FAILS) || 8
  },
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  ai: {
    geminiKey: process.env.GEMINI_API_KEY || '',
    geminiBaseUrl: process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta',
    textTimeoutMs: 1000 * Math.min(300, Math.max(1, Number(process.env.GEMINI_TEXT_TIMEOUT_SECONDS) || 90)),
    textModel: process.env.GEMINI_TEXT_MODEL || 'gemini-3.7-flash',
    imageModel: process.env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-image',
    // pollinations (free, no key) | gemini (paid tier) | off
    imageProvider: (process.env.AI_IMAGE_PROVIDER || 'pollinations').toLowerCase(),
    pollinationsBaseUrl: process.env.POLLINATIONS_BASE_URL || 'https://image.pollinations.ai/prompt',
    // per person: text questions and images
    // Images are stored in MongoDB (a free Atlas cluster holds 0.5 GB), so keep them modest.
    maxImageBytes: (Number(process.env.AI_MAX_IMAGE_MB) || 3) * 1024 * 1024,
    maxTotalAssetBytes: (Number(process.env.AI_MAX_TOTAL_IMAGE_MB) || 200) * 1024 * 1024,
    limits: { textPerMin: 8, textPerDay: 150, imagePerMin: 3, imagePerDay: 30, maxImagesPerWorkspace: Number(process.env.AI_MAX_IMAGES_PER_BOARD) || 30 }
  },
  livekit: {
    url: process.env.LIVEKIT_URL || '', // what browsers connect to, e.g. ws://localhost:7880 or wss://<project>.livekit.cloud
    apiUrl: process.env.LIVEKIT_API_URL || '', // optional: server-to-server address if different from url
    apiKey: process.env.LIVEKIT_API_KEY || '',
    apiSecret: process.env.LIVEKIT_API_SECRET || ''
  },
  seedDemo: process.env.SEED_DEMO ? process.env.SEED_DEMO === 'true' : !isProd
};

export default config;
