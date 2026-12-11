import { joinBoard, leaveBoard, applyClientOps } from '../services/boardService.js';
import { sanitizeElement } from '../../shared/boardOps.js';
import { isMember } from '../utils/membership.js';
import WorkspaceMember from '../models/WorkspaceMember.js';
import { getSettings, peekSettings } from '../services/workspaceSettings.js';
import { allow } from '../utils/rateLimit.js';
import { dropUserFromPresence } from './presenceSocket.js';

const room = (workspaceId) => `board:${workspaceId}`;
const pub = (user) => ({ _id: String(user._id), name: user.name, color: user.color, avatar: user.avatar });

export const setupBoardSocket = (io, socket) => {
  const user = socket.data.user;
  socket.data.boards = new Set();
  socket.data.boardRoles = new Map(); // workspaceId -> 'owner' | 'admin' | 'member'
  const isHost = (workspaceId) => ['owner', 'admin'].includes(socket.data.boardRoles.get(String(workspaceId)));

  const requireJoined = (workspaceId) => socket.data.boards.has(String(workspaceId));

  // Join a board. The ack carries the full current state, so a reconnect always resyncs.
  socket.on('board:join', async ({ workspaceId } = {}, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    try {
      if (!(await isMember(user._id, workspaceId))) return reply({ ok: false, error: 'Not a member of this workspace' });
      const member = await WorkspaceMember.findOne({ workspace: workspaceId, user: user._id }).select('role').lean();
      socket.data.boardRoles.set(String(workspaceId), member?.role || 'member');
      socket.join(room(workspaceId));
      socket.data.boards.add(String(workspaceId));
      const { elements, version } = await joinBoard(workspaceId, socket.id);
      reply({ ok: true, elements, version });
    } catch (err) {
      console.error('[board:join]', err.message);
      reply({ ok: false, error: 'Could not load board' });
    }
  });

  socket.on('board:leave', async ({ workspaceId } = {}) => {
    await leaveRoom(socket, workspaceId);
  });

  // Operations: applied on the server, then relayed to everyone else in the room.
  socket.on('board:ops', async ({ workspaceId, ops } = {}, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    if (!requireJoined(workspaceId)) return reply({ ok: false, error: 'Join the board first' });
    if (!allow(socket, 'ops', 60, 120)) return reply({ ok: false, error: 'Slow down' });
    try {
      // Owner switch: with editing turned off, only owners and admins may change the board.
      if (!isHost(workspaceId) && !(await getSettings(workspaceId)).membersCanEditBoard) {
        return reply({ ok: false, code: 'board_locked', error: 'An owner has made this board view-only' });
      }
      if (Array.isArray(ops) && ops.some((o) => o?.t === 'clear') && !isHost(workspaceId)) {
        return reply({ ok: false, error: 'Only owners and admins can clear the board' });
      }
      const { applied, version, error, rejected } = await applyClientOps(workspaceId, ops, user._id);
      if (error) return reply({ ok: false, error });
      if (applied.length) {
        socket.to(room(workspaceId)).emit('board:ops', { ops: applied, by: pub(user), version });
      }
      reply({ ok: true, version, rejected });
    } catch (err) {
      console.error('[board:ops]', err.message);
      reply({ ok: false, error: 'Could not apply changes' });
    }
  });

  // Live, unsaved preview of an element somebody is still drawing.
  socket.on('board:preview', ({ workspaceId, el, append } = {}) => {
    if (!requireJoined(workspaceId) || !allow(socket, 'preview', 40, 40)) return;
    if (!isHost(workspaceId) && peekSettings(workspaceId)?.membersCanEditBoard === false) return; // view-only
    const clean = sanitizeElement(el);
    if (!clean) return;
    socket
      .to(room(workspaceId))
      .volatile.emit('board:preview', { socketId: socket.id, el: clean, append: !!append });
  });

  socket.on('board:preview-end', ({ workspaceId } = {}) => {
    if (!requireJoined(workspaceId)) return;
    socket.to(room(workspaceId)).emit('board:preview-end', { socketId: socket.id });
  });

  socket.on('cursor:move', ({ workspaceId, x, y } = {}) => {
    if (!requireJoined(workspaceId) || !allow(socket, 'cursor', 40, 40)) return;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    socket.to(room(workspaceId)).volatile.emit('cursor:moved', { socketId: socket.id, x, y, user: pub(user) });
  });

  socket.on('cursor:leave', ({ workspaceId } = {}) => {
    if (!requireJoined(workspaceId)) return;
    socket.to(room(workspaceId)).emit('cursor:left', { socketId: socket.id });
  });

  socket.on('disconnect', async () => {
    for (const workspaceId of [...socket.data.boards]) {
      await leaveRoom(socket, workspaceId, true);
    }
  });
};

async function leaveRoom(socket, workspaceId, disconnecting = false) {
  const id = String(workspaceId);
  if (!socket.data.boards.has(id)) return;
  socket.data.boards.delete(id);
  socket.data.boardRoles?.delete(id);
  socket.to(room(id)).emit('cursor:left', { socketId: socket.id });
  socket.to(room(id)).emit('board:preview-end', { socketId: socket.id });
  if (!disconnecting) socket.leave(room(id));
  await leaveBoard(id, socket.id);
}

export const removeFromBoard = async (io, userId, workspaceId) => {
  const sockets = await io.in(`user:${userId}`).fetchSockets();
  for (const s of sockets) {
    s.leave(room(workspaceId));
    s.leave(`workspace:${workspaceId}`);
    s.data.boards?.delete(String(workspaceId));
    s.data.workspaces?.delete(String(workspaceId));
    await leaveBoard(String(workspaceId), s.id);
  }
  dropUserFromPresence(io, userId, workspaceId);
  io.to(`user:${userId}`).emit('workspace:removed', { workspaceId: String(workspaceId) });
};
