// Per-key sliding-window limiter, in memory (one server process). With several server
// instances, move this to Redis so the limits are shared.
export const createLimiter = ({ windowMs, max }) => {
  const hits = new Map();
  return {
    hit(key, now = Date.now()) {
      const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
      if (recent.length >= max) {
        hits.set(key, recent);
        return { ok: false, retryAfterSec: Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000)) };
      }
      recent.push(now);
      hits.set(key, recent);
      return { ok: true };
    },
    // Is this key already over its limit? (Without counting a new hit.)
    blocked(key, now = Date.now()) {
      const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
      return recent.length >= max ? { retryAfterSec: Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000)) } : null;
    },
    clear(key) {
      hits.delete(key);
    },
    reset() {
      hits.clear();
    }
  };
};
