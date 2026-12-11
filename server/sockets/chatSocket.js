import { postMessage, markRead, otherMemberIds } from '../services/chatService.js';
import { allow } from '../utils/rateLimit.js';
import { isMember } from '../utils/membership.js';

const room = (workspaceId) => `workspace:${workspaceId}`;

// Chat rides on the workspace presence room, so only members who joined it (the server checked
// membership at that point) can send or receive.
export const setupChatSocket = (io, socket) => {
  const user = socket.data.user;
  const joined = (workspaceId) => socket.data.workspaces?.has(String(workspaceId));

  socket.on('chat:send', async ({ workspaceId, text, clientId } = {}, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    if (!joined(workspaceId)) return reply({ ok: false, error: 'Join the workspace first' });
    if (!allow(socket, 'chat', 3, 8)) return reply({ ok: false, error: 'You’re sending messages too fast' });
    try {
      if (!(await isMember(user._id, workspaceId))) return reply({ ok: false, error: 'Not a member of this workspace' });
      const { message, error, duplicate } = await postMessage({ workspaceId, user, text, clientId });
      if (error) return reply({ ok: false, error });
      reply({ ok: true, message });
      if (duplicate) return; // a retry of something already delivered

      socket.to(room(workspaceId)).emit('chat:message', { message });

      // Members who have this workspace open get the message above. Everyone else only gets a
      // nudge so their unread badge can go up. (Never call io.to([]): an empty list means everyone.)
      const others = await otherMemberIds(workspaceId, user._id);
      if (others.length) {
        io.to(others.map((id) => `user:${id}`))
          .except(room(workspaceId))
          .emit('chat:notify', { workspaceId: String(workspaceId), messageId: message._id });
      }
    } catch (err) {
      console.error('[chat:send]', err.message);
      reply({ ok: false, error: 'Could not send your message' });
    }
  });

  socket.on('chat:typing', ({ workspaceId, typing } = {}) => {
    if (!joined(workspaceId) || !allow(socket, 'typing', 4, 6)) return;
    socket.to(room(workspaceId)).volatile.emit('chat:typing', {
      workspaceId: String(workspaceId),
      user: { _id: String(user._id), name: user.name },
      typing: !!typing
    });
  });

  socket.on('chat:read', async ({ workspaceId, upTo } = {}, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    if (!joined(workspaceId) || !allow(socket, 'read', 5, 10)) return reply({ ok: false });
    try {
      const ok = await markRead(workspaceId, user._id, upTo);
      if (ok) socket.to(`user:${user._id}`).emit('chat:read-sync', { workspaceId: String(workspaceId), upTo });
      reply({ ok });
    } catch {
      reply({ ok: false });
    }
  });
};
