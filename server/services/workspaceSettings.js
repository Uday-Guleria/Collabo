import Workspace from '../models/Workspace.js';

// The owner switches (who may edit the board / speak / use camera), cached briefly because the
// board checks them on every change. Updating settings clears the cache at once.
const TTL_MS = 5000;
const cache = new Map(); // workspaceId -> { value, at }

export const effectiveSettings = (settings = {}) => ({
  membersCanEditBoard: settings.membersCanEditBoard !== false,
  membersCanSpeak: settings.membersCanSpeak !== false,
  membersCanUseCamera: settings.membersCanUseCamera !== false
});

export async function getSettings(workspaceId) {
  const key = String(workspaceId);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const doc = await Workspace.findById(key).select('settings').lean();
  const value = effectiveSettings(doc?.settings);
  cache.set(key, { value, at: Date.now() });
  return value;
}

// Synchronous look at what we last saw (undefined if nothing cached): for high-frequency checks.
export const peekSettings = (workspaceId) => cache.get(String(workspaceId))?.value;

export const invalidateSettings = (workspaceId) => cache.delete(String(workspaceId));
