// Tiny per-socket token bucket. allow(socket, 'cursor', 40, 20) = 40 events/sec, bursts of 20.
export const allow = (socket, key, perSecond, burst = perSecond) => {
  const buckets = (socket.data.buckets ??= {});
  const now = Date.now();
  const b = (buckets[key] ??= { tokens: burst, at: now });
  b.tokens = Math.min(burst, b.tokens + ((now - b.at) / 1000) * perSecond);
  b.at = now;
  if (b.tokens < 1) return false;
  b.tokens -= 1;
  return true;
};
