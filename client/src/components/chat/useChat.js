import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../services/api';

const TYPING_TTL_MS = 4000;
const TYPING_RESEND_MS = 2500;
const READ_DEBOUNCE_MS = 400;

const newClientId = () =>
  (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`).replace(/-/g, '').slice(0, 32);

const isServerMsg = (m) => !m.pending && !m.failed;

// Team chat for one workspace.
//  - History comes over REST (newest page first, older pages on demand).
//  - New messages arrive over the socket; sending is optimistic and retry-safe (clientId).
//  - `reading` says whether the chat is on screen right now: only then do messages count as read.
export default function useChat(socket, workspaceId, { me, reading }) {
  const [messages, setMessages] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [unread, setUnread] = useState(0);
  const [typing, setTyping] = useState({}); // userId -> name

  const msgs = useRef([]);
  const readingRef = useRef(reading);
  const lastReadSent = useRef(null);
  const typingTimers = useRef({});
  const typingSentAt = useRef(0);
  const readTimer = useRef(null);
  readingRef.current = reading;

  const setAll = (next) => {
    msgs.current = next;
    setMessages(next);
  };

  // Merge server messages into the list: by id, keep order by id, keep my unsent ones last.
  const mergeServer = (incoming) => {
    const byId = new Map(msgs.current.filter(isServerMsg).map((m) => [m._id, m]));
    for (const m of incoming) byId.set(m._id, m);
    const sent = [...byId.values()].sort((a, b) => (a._id < b._id ? -1 : a._id > b._id ? 1 : 0));
    const sentClientIds = new Set(sent.map((m) => m.clientId).filter(Boolean));
    const unsent = msgs.current.filter((m) => !isServerMsg(m) && !sentClientIds.has(m.clientId));
    setAll([...sent, ...unsent]);
  };

  const lastServerId = () => {
    const server = msgs.current.filter(isServerMsg);
    return server.length ? server[server.length - 1]._id : null;
  };

  const recountUnread = (upTo) => {
    const mine = String(me?._id);
    setUnread(msgs.current.filter((m) => isServerMsg(m) && String(m.sender?._id) !== mine && m._id > upTo).length);
  };

  // ---- sending ---------------------------------------------------------------------------
  const emitSend = useCallback(
    (m) => {
      if (!socket?.connected) return; // stays pending; resent on reconnect
      socket.emit('chat:send', { workspaceId, text: m.text, clientId: m.clientId }, (res) => {
        if (res?.ok) {
          mergeServer([res.message]); // replaces my pending copy (same clientId)
        } else {
          setAll(msgs.current.map((x) => (x.clientId === m.clientId ? { ...x, pending: false, failed: true, error: res?.error || 'Could not send' } : x)));
        }
      });
    },
    [socket, workspaceId]
  );

  const send = useCallback(
    (text) => {
      const clean = String(text || '').trim();
      if (!clean) return false;
      const clientId = newClientId();
      const m = {
        _id: `pending-${clientId}`,
        clientId,
        pending: true,
        sender: { _id: String(me?._id), name: me?.name, color: me?.color, avatar: me?.avatar },
        text: clean,
        createdAt: new Date().toISOString()
      };
      setAll([...msgs.current, m]);
      emitSend(m);
      return true;
    },
    [me, emitSend]
  );

  const retry = useCallback(
    (clientId) => {
      const m = msgs.current.find((x) => x.clientId === clientId && x.failed);
      if (!m) return;
      const again = { ...m, failed: false, pending: true, error: undefined };
      setAll(msgs.current.map((x) => (x.clientId === clientId ? again : x)));
      emitSend(again);
    },
    [emitSend]
  );

  // ---- typing ----------------------------------------------------------------------------
  const notifyTyping = useCallback(() => {
    if (!socket?.connected) return;
    const now = Date.now();
    if (now - typingSentAt.current < TYPING_RESEND_MS) return;
    typingSentAt.current = now;
    socket.emit('chat:typing', { workspaceId, typing: true });
  }, [socket, workspaceId]);

  const stopTyping = useCallback(() => {
    if (!socket?.connected || !typingSentAt.current) return;
    typingSentAt.current = 0;
    socket.emit('chat:typing', { workspaceId, typing: false });
  }, [socket, workspaceId]);

  // ---- history ---------------------------------------------------------------------------
  useEffect(() => {
    setAll([]);
    setHasMore(false);
    setUnread(0);
    setTyping({});
    setLoading(true);
    lastReadSent.current = null;
    if (!workspaceId) return undefined;
    let cancelled = false;
    api
      .get(`/workspaces/${workspaceId}/chat`)
      .then((res) => {
        if (cancelled) return;
        mergeServer(res.messages || []);
        setHasMore(!!res.hasMore);
        setUnread(res.unread || 0);
      })
      .catch(() => {})
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId]);

  const loadOlder = useCallback(async () => {
    const first = msgs.current.find(isServerMsg);
    if (!first || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const res = await api.get(`/workspaces/${workspaceId}/chat?before=${first._id}`);
      mergeServer(res.messages || []);
      setHasMore(!!res.hasMore);
    } finally {
      setLoadingOlder(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, loadingOlder]);

  // ---- realtime --------------------------------------------------------------------------
  useEffect(() => {
    if (!socket || !workspaceId) return undefined;
    const mine = String(me?._id);

    const clearTyper = (userId) => {
      clearTimeout(typingTimers.current[userId]);
      delete typingTimers.current[userId];
      setTyping((t) => {
        if (!(userId in t)) return t;
        const next = { ...t };
        delete next[userId];
        return next;
      });
    };

    const onMessage = ({ message }) => {
      if (String(message.workspace) !== String(workspaceId)) return;
      if (msgs.current.some((m) => m._id === message._id)) return;
      mergeServer([message]);
      clearTyper(message.sender._id);
      if (String(message.sender._id) !== mine && !readingRef.current) setUnread((n) => n + 1);
    };

    const onTyping = ({ workspaceId: id, user, typing: on }) => {
      if (String(id) !== String(workspaceId) || String(user._id) === mine) return;
      if (!on) return clearTyper(user._id);
      setTyping((t) => ({ ...t, [user._id]: user.name }));
      clearTimeout(typingTimers.current[user._id]);
      typingTimers.current[user._id] = setTimeout(() => clearTyper(user._id), TYPING_TTL_MS);
    };

    const onReadSync = ({ workspaceId: id, upTo }) => {
      if (String(id) === String(workspaceId)) recountUnread(upTo);
    };

    // After a drop: fetch what we missed, then resend anything still unsent (the server de-duplicates).
    const onConnect = async () => {
      const last = lastServerId();
      try {
        const res = await api.get(`/workspaces/${workspaceId}/chat${last ? `?after=${last}` : ''}`);
        const fresh = (res.messages || []).filter((m) => !msgs.current.some((x) => x._id === m._id));
        if (fresh.length) {
          mergeServer(fresh);
          if (!readingRef.current) setUnread((n) => n + fresh.filter((m) => String(m.sender._id) !== mine).length);
        }
      } catch {
        /* the next reconnect will try again */
      }
      msgs.current.filter((m) => m.pending).forEach(emitSend);
    };

    socket.on('chat:message', onMessage);
    socket.on('chat:typing', onTyping);
    socket.on('chat:read-sync', onReadSync);
    socket.on('connect', onConnect);
    return () => {
      socket.off('chat:message', onMessage);
      socket.off('chat:typing', onTyping);
      socket.off('chat:read-sync', onReadSync);
      socket.off('connect', onConnect);
      Object.values(typingTimers.current).forEach(clearTimeout);
      typingTimers.current = {};
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket, workspaceId, me?._id, emitSend]);

  // ---- read marker -----------------------------------------------------------------------
  useEffect(() => {
    if (!reading || !socket?.connected) return undefined;
    const latest = lastServerId();
    if (!latest || lastReadSent.current === latest) {
      if (unread && latest === lastReadSent.current) setUnread(0);
      return undefined;
    }
    clearTimeout(readTimer.current);
    readTimer.current = setTimeout(() => {
      lastReadSent.current = latest;
      socket.emit('chat:read', { workspaceId, upTo: latest });
      setUnread(0);
    }, READ_DEBOUNCE_MS);
    return () => clearTimeout(readTimer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reading, messages, socket, workspaceId, unread]);

  return {
    messages,
    hasMore,
    loading,
    loadingOlder,
    unread,
    typingNames: Object.values(typing),
    send,
    retry,
    loadOlder,
    notifyTyping,
    stopTyping
  };
}
