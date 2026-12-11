// Board images are private: they're fetched with the login token (an <img src> can't send it),
// decoded once, and cached so redraws are free.
const cache = new Map(); // "workspaceId/assetId" -> { state: 'loading'|'ready'|'error', bitmap, listeners, failedAt }
const RETRY_AFTER_MS = 15000;
let ctx = { workspaceId: null, onChange: () => {} };

export const setImageContext = (next) => {
  ctx = { ...ctx, ...next };
};

async function load(workspaceId, assetId, entry) {
  try {
    const res = await fetch(`/api/workspaces/${workspaceId}/assets/${assetId}`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('collabo_token')}` }
    });
    if (!res.ok) throw new Error(String(res.status));
    entry.bitmap = await createImageBitmap(await res.blob());
    entry.state = 'ready';
  } catch {
    entry.state = 'error';
    entry.failedAt = Date.now();
  }
  entry.listeners.forEach((fn) => fn());
  entry.listeners.clear();
}

// Returns the cache entry; starts loading it the first time (or retries an old failure).
export function getImage(assetId, workspaceId = ctx.workspaceId) {
  const key = `${workspaceId}/${assetId}`;
  let entry = cache.get(key);
  if (entry && entry.state === 'error' && Date.now() - entry.failedAt > RETRY_AFTER_MS) {
    cache.delete(key);
    entry = undefined;
  }
  if (!entry) {
    entry = { state: 'loading', bitmap: null, listeners: new Set([() => ctx.onChange()]), failedAt: 0 };
    cache.set(key, entry);
    load(workspaceId, assetId, entry);
  }
  return entry;
}

// Resolves once every image has loaded (or failed, or the wait runs out): used before exporting.
export function whenLoaded(assetIds, workspaceId = ctx.workspaceId, timeoutMs = 6000) {
  const waits = [...new Set(assetIds)].map(
    (id) =>
      new Promise((resolve) => {
        const entry = getImage(id, workspaceId);
        if (entry.state !== 'loading') return resolve();
        entry.listeners.add(resolve);
      })
  );
  return Promise.race([Promise.all(waits), new Promise((r) => setTimeout(r, timeoutMs))]);
}

export const clearImageCache = () => cache.clear();
