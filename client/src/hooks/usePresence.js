import { useEffect, useState } from 'react';

// Who is online in a workspace (deduplicated per person by the server).
export default function usePresence(socket, workspaceId) {
  const [onlineUserIds, setOnlineUserIds] = useState(() => new Set());

  useEffect(() => {
    if (!socket || !workspaceId) return undefined;

    const join = () => socket.emit('workspace:join', { workspaceId });
    const onOnline = ({ users }) => setOnlineUserIds(new Set((users || []).map((u) => u._id)));

    socket.on('connect', join);
    socket.on('workspace:online-users', onOnline);
    if (socket.connected) join();

    return () => {
      socket.off('connect', join);
      socket.off('workspace:online-users', onOnline);
      socket.emit('workspace:leave', { workspaceId });
      setOnlineUserIds(new Set());
    };
  }, [socket, workspaceId]);

  return onlineUserIds;
}
