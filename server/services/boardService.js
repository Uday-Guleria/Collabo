import mongoose from 'mongoose';
import Whiteboard from '../models/Whiteboard.js';
import Asset from '../models/Asset.js';
import { applyOps, validateOp, LIMITS } from '../../shared/boardOps.js';

// One authoritative in-memory copy of each active board. Clients send operations,
// the server applies them in arrival order, broadcasts them and saves the board to
// MongoDB shortly after (debounced), so a burst of drawing is one write, not hundreds.

const SAVE_DELAY_MS = 800;
const SAVE_MAX_WAIT_MS = 4000;

const boards = new Map(); // workspaceId -> board

const wsKey = (id) => String(id);

async function load(workspaceId) {
  const doc = await Whiteboard.findOne({ workspace: workspaceId }).lean();
  return {
    workspaceId,
    elements: Array.isArray(doc?.elements) ? doc.elements : [],
    version: doc?.version || 1,
    dirty: false,
    saving: null,
    timer: null,
    firstDirtyAt: 0,
    lastUserId: null,
    subscribers: new Set()
  };
}

async function getBoard(workspaceId) {
  const key = wsKey(workspaceId);
  let entry = boards.get(key);
  if (!entry) {
    entry = { promise: load(key) };
    boards.set(key, entry);
    entry.promise.then(
      (b) => boards.set(key, b),
      () => boards.delete(key)
    );
  }
  return entry.promise ? entry.promise : entry;
}

async function save(board) {
  if (board.saving) return board.saving;
  if (!board.dirty) return;
  clearTimeout(board.timer);
  board.timer = null;
  board.dirty = false;
  board.firstDirtyAt = 0;
  const snapshot = board.elements;
  const version = board.version;
  board.saving = Whiteboard.updateOne(
    { workspace: board.workspaceId },
    { $set: { elements: snapshot, version, lastModifiedBy: board.lastUserId || undefined } },
    { upsert: true }
  )
    .catch((err) => {
      console.error(`[board ${board.workspaceId}] save failed, will retry:`, err.message);
      board.dirty = true;
      schedule(board);
    })
    .finally(() => {
      board.saving = null;
    });
  return board.saving;
}

function schedule(board) {
  if (!board.firstDirtyAt) board.firstDirtyAt = Date.now();
  clearTimeout(board.timer);
  const wait = Math.max(0, Math.min(SAVE_DELAY_MS, board.firstDirtyAt + SAVE_MAX_WAIT_MS - Date.now()));
  board.timer = setTimeout(() => save(board), wait);
}

export async function joinBoard(workspaceId, socketId) {
  const board = await getBoard(workspaceId);
  board.subscribers.add(socketId);
  return { elements: board.elements, version: board.version };
}

export async function leaveBoard(workspaceId, socketId) {
  const board = boards.get(wsKey(workspaceId));
  if (!board || board.promise) return;
  board.subscribers.delete(socketId);
  if (board.subscribers.size === 0) {
    await save(board);
    if (board.saving) await board.saving;
    if (!board.dirty && board.subscribers.size === 0) boards.delete(wsKey(workspaceId));
  }
}

// An image element may only point at an asset that belongs to this workspace.
async function dropUnknownAssets(workspaceId, ops) {
  const wanted = [...new Set(ops.filter((o) => o.t === 'add' && o.el.type === 'image').map((o) => o.el.assetId))];
  if (!wanted.length) return ops;
  const valid = wanted.filter((id) => mongoose.isValidObjectId(id));
  const found = new Set(
    (await Asset.find({ _id: { $in: valid }, workspace: workspaceId }).select('_id').lean()).map((a) => String(a._id))
  );
  return ops.filter((o) => !(o.t === 'add' && o.el.type === 'image') || found.has(o.el.assetId));
}

// Validate and apply a batch from a client. Returns the ops that took effect.
export async function applyClientOps(workspaceId, rawOps, userId) {
  if (!Array.isArray(rawOps) || rawOps.length === 0 || rawOps.length > LIMITS.maxOpsPerBatch) {
    return { applied: [], version: null, error: 'Invalid operation batch' };
  }
  const board = await getBoard(workspaceId);
  const ops = await dropUnknownAssets(workspaceId, rawOps.map(validateOp).filter(Boolean));
  const { elements, applied } = applyOps(board.elements, ops);
  if (applied.length) {
    board.elements = elements;
    board.version += 1;
    board.lastUserId = userId;
    board.dirty = true;
    schedule(board);
  }
  return { applied, version: board.version, rejected: rawOps.length - applied.length };
}

export async function getElementCount(workspaceId) {
  const live = boards.get(wsKey(workspaceId));
  if (live && !live.promise) return live.elements.length;
  const doc = await Whiteboard.findOne({ workspace: workspaceId }).select('elements').lean();
  return doc?.elements?.length || 0;
}

export async function getElements(workspaceId) {
  const live = boards.get(wsKey(workspaceId));
  if (live && !live.promise) return { elements: live.elements, version: live.version };
  const doc = await Whiteboard.findOne({ workspace: workspaceId }).lean();
  return { elements: doc?.elements || [], version: doc?.version || 1 };
}

export async function disposeBoard(workspaceId) {
  const board = boards.get(wsKey(workspaceId));
  if (board && !board.promise) {
    clearTimeout(board.timer);
    board.dirty = false;
  }
  boards.delete(wsKey(workspaceId));
}

export async function flushAll() {
  const live = [...boards.values()].filter((b) => !b.promise);
  await Promise.all(live.map((b) => save(b).then(() => b.saving)));
}
