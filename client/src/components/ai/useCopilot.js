import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../services/api';

const sameId = (a, b) => String(a._id) === String(b._id);

// The co-pilot conversation is shared by everyone on the board: answers and images show up for
// all members as they are created.
export default function useCopilot(socket, workspaceId) {
  const [messages, setMessages] = useState([]);
  const [status, setStatus] = useState(null); // { text:{provider,model}, image:{enabled,provider,model} }
  const [busy, setBusy] = useState(null); // null | 'ask' | 'notes' | 'image'
  const [error, setError] = useState('');
  const busyRef = useRef(null);

  const merge = useCallback((incoming) => {
    setMessages((prev) => {
      const fresh = incoming.filter((m) => !prev.some((p) => sameId(p, m)));
      return fresh.length ? [...prev.filter((p) => !String(p._id).startsWith('temp-') || !incoming.some((m) => m.role === 'user' && m.content === p.content)), ...fresh] : prev;
    });
  }, []);

  useEffect(() => {
    setMessages([]);
    setError('');
    setStatus(null);
    if (!workspaceId) return undefined;
    let cancelled = false;
    api.get(`/workspaces/${workspaceId}/ai/messages`).then((r) => !cancelled && setMessages(r.messages || [])).catch(() => {});
    api.get(`/workspaces/${workspaceId}/ai/status`).then((r) => !cancelled && r.text && setStatus({ text: r.text, image: r.image || { enabled: false } })).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  useEffect(() => {
    if (!socket || !workspaceId) return undefined;
    const onMessages = ({ workspaceId: id, messages: incoming }) => {
      if (String(id) === String(workspaceId)) merge(incoming);
    };
    const onCleared = ({ workspaceId: id }) => {
      if (String(id) === String(workspaceId)) setMessages([]);
    };
    socket.on('ai:messages', onMessages);
    socket.on('ai:cleared', onCleared);
    return () => {
      socket.off('ai:messages', onMessages);
      socket.off('ai:cleared', onCleared);
    };
  }, [socket, workspaceId, merge]);

  const run = useCallback(
    async (kind, optimisticText, request) => {
      if (busyRef.current) return null;
      busyRef.current = kind;
      setBusy(kind);
      setError('');
      const tempId = `temp-${Date.now()}`;
      setMessages((m) => [...m, { _id: tempId, role: 'user', content: optimisticText }]);
      try {
        const res = await request();
        setMessages((m) => {
          const rest = m.filter((x) => x._id !== tempId && !sameId(x, res.userMessage) && !sameId(x, res.assistantMessage));
          return [...rest, res.userMessage, res.assistantMessage];
        });
        return res;
      } catch (err) {
        setMessages((m) => m.filter((x) => x._id !== tempId));
        setError(err.message || 'Something went wrong');
        return null;
      } finally {
        busyRef.current = null;
        setBusy(null);
      }
    },
    []
  );

  const ask = useCallback(
    (prompt, mode = 'ask') => {
      const text = String(prompt || '').trim();
      if (!text) return Promise.resolve(null);
      return run(mode, text, () => api.post(`/workspaces/${workspaceId}/ai/chat`, { prompt: text, mode }));
    },
    [run, workspaceId]
  );

  const makeImage = useCallback(
    (prompt, aspect = 'square') => {
      const text = String(prompt || '').trim();
      if (!text) return Promise.resolve(null);
      return run('image', text, () => api.post(`/workspaces/${workspaceId}/ai/image`, { prompt: text, aspect }));
    },
    [run, workspaceId]
  );

  const clear = useCallback(async () => {
    try {
      await api.post(`/workspaces/${workspaceId}/ai/clear`);
      setMessages([]);
      return true;
    } catch (err) {
      setError(err.message || 'Could not clear the history');
      return false;
    }
  }, [workspaceId]);

  return { messages, status, busy, error, clearError: () => setError(''), ask, makeImage, clear };
}
