import helmet from 'helmet';
import { config } from '../config/env.js';
import { createLimiter } from '../utils/quota.js';

// Security headers. The CSP only allows what the app really uses: its own scripts, Google Fonts,
// images from https (avatars) and blobs (board images), and connections to its own server and
// LiveKit (for the video huddle).
export function securityHeaders() {
  const lk = config.livekit.url ? safeUrl(config.livekit.url) : null;
  const connect = ["'self'", 'wss://*.livekit.cloud', 'https://*.livekit.cloud'];
  if (lk) connect.push(`${lk.protocol}//${lk.host}`, `${lk.protocol === 'wss:' ? 'https:' : 'http:'}//${lk.host}`);

  const helmetMw = helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'"],
        'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
        'img-src': ["'self'", 'data:', 'blob:', 'https:'],
        'media-src': ["'self'", 'blob:'],
        'connect-src': connect,
        'worker-src': ["'self'", 'blob:'],
        'object-src': ["'none'"],
        'base-uri': ["'self'"],
        'form-action': ["'self'"],
        'frame-ancestors': ["'none'"]
      }
    },
    crossOriginEmbedderPolicy: false,
    hsts: config.isProd ? { maxAge: 15552000, includeSubDomains: true } : false
  });

  return (req, res, next) => {
    // Mic, camera and screen share are the point of the huddle, but only for this site.
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=()');
    helmetMw(req, res, next);
  };
}

function safeUrl(u) {
  try {
    return new URL(u);
  } catch {
    return null;
  }
}

const tooMany = (res, retryAfterSec, message) => {
  res.set('Retry-After', String(retryAfterSec));
  res.status(429).json({ success: false, code: 'rate_limited', retryAfter: retryAfterSec, message });
};

// Per-visitor request limit (in memory; one server process).
export function rateLimit({ windowMs, max, message = 'Too many requests. Please slow down.', skip }) {
  const limiter = createLimiter({ windowMs, max });
  return (req, res, next) => {
    if (skip?.(req)) return next();
    const hit = limiter.hit(req.ip || 'unknown');
    if (!hit.ok) return tooMany(res, hit.retryAfterSec, message);
    next();
  };
}

// Brute-force guard for login: repeated failures for one email from one address are refused for a while.
export function loginGuard({ max, windowMs = 15 * 60 * 1000 }) {
  const limiter = createLimiter({ windowMs, max });
  return (req, res, next) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : '';
    const key = `${req.ip}|${email}`;
    const block = limiter.blocked(key);
    if (block) return tooMany(res, block.retryAfterSec, 'Too many failed sign-in attempts. Try again later.');
    res.locals.loginFailed = () => limiter.hit(key);
    res.locals.loginOk = () => limiter.clear(key);
    next();
  };
}
