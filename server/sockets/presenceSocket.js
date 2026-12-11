import { isMember } from '../utils/membership.js';

// workspaceId -> Map(userId -> { user, sockets:Set })
const presence = new Map();

const pub = (u) => ({ _id: String(u._id), name: u.name, color: u.color, avatar: u.avatar });

const broadcast = (io, workspaceId) => {
  const users = presence.get(workspaceId);
  io.to(`workspace:${workspaceId}`).emit('workspace:online-users', {
    users: users ? [...users.values()].map((v) => v.user) : [],
    count: users ? users.size : 0
  });
};

export const setupPresenceSocket = (io, socket) => {
  const user = socket.data.user;
  socket.data.workspaces = new Set();

  socket.on('workspace:join', async ({ workspaceId } = {}, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    if (!(await isMember(user._id, workspaceId))) return reply({ ok: false, error: 'Not a member of this workspace' });
    const id = String(workspaceId);
    socket.join(`workspace:${id}`);
    socket.data.workspaces.add(id);

    if (!presence.has(id)) presence.set(id, new Map());
    const room = presence.get(id);
    const entry = room.get(String(user._id)) || { user: pub(user), sockets: new Set() };
    const firstTab = entry.sockets.size === 0;
    entry.sockets.add(socket.id);
    room.set(String(user._id), entry);

    broadcast(io, id);
    if (firstTab) socket.to(`workspace:${id}`).emit('workspace:member-joined', { user: entry.user });
    reply({ ok: true });
  });

  socket.on('workspace:leave', ({ workspaceId } = {}) => leave(io, socket, String(workspaceId)));

  socket.on('disconnect', () => {
    for (const id of [...socket.data.workspaces]) leave(io, socket, id);
  });
};

const leave = (io, socket, workspaceId) => {
  if (!socket.data.workspaces.has(workspaceId)) return;
  socket.data.workspaces.delete(workspaceId);
  socket.leave(`workspace:${workspaceId}`);

  const room = presence.get(workspaceId);
  const uid = String(socket.data.user._id);
  const entry = room?.get(uid);
  if (!entry) return;
  entry.sockets.delete(socket.id);
  if (entry.sockets.size === 0) {
    room.delete(uid);
    socket.to(`workspace:${workspaceId}`).emit('workspace:member-left', { user: entry.user });
  }
  if (room.size === 0) presence.delete(workspaceId);
  broadcast(io, workspaceId);
};

// Called when someone is removed from a workspace (left, or deleted): forget them everywhere.
export const dropUserFromPresence = (io, userId, workspaceId) => {
  const id = String(workspaceId);
  const room = presence.get(id);
  if (room?.delete(String(userId))) {
    if (room.size === 0) presence.delete(id);
    broadcast(io, id);
  }
};
