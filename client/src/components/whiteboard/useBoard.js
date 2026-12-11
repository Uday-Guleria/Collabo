import { useCallback, useEffect, useRef, useState } from 'react';
import { applyOps, invertOps, validateOp, LIMITS } from '../../../../shared/boardOps.js';

const LIVE_FLUSH_MS = 40;
const PREVIEW_MS = 33;
const CURSOR_MS = 30;
const UNDO_LIMIT = 100;

// Client side of the board sync protocol.
//  - Every change is a small operation. It is applied locally at once (optimistic) and sent
//    to the server, which applies it in arrival order and relays it to everyone else.
//  - Undo/redo only reverses YOUR operations; it never rolls back what teammates did.
//  - On (re)connect the server sends the full board; operations not yet acknowledged are
//    replayed on top of it, so going offline for a moment doesn't lose work.
export default function useBoard(socket, workspaceId, { readOnly = false } = {}) {
  const [elements, setElements] = useState([]);
  const [status, setStatus] = useState('connecting'); // connecting | live | offline | denied
  const [error, setError] = useState('');
  const [previews, setPreviews] = useState({});
  const [cursors, setCursors] = useState({});
  const [counts, setCounts] = useState({ undo: 0, redo: 0 });

  const els = useRef([]);
  const joined = useRef(false);
  const pending = useRef([]); // batches sent but not yet acknowledged
  const undoStack = useRef([]);
  const redoStack = useRef([]);
  const liveQueue = useRef([]);
  const liveTimer = useRef(null);
  const sentPoints = useRef({});
  const lastPreviewAt = useRef(0);
  const lastCursorAt = useRef(0);
  const rejoin = useRef(() => {});
  const readOnlyRef = useRef(readOnly);
  readOnlyRef.current = readOnly; // owners can switch editing off while you are looking at the board

  const syncCounts = () => setCounts({ undo: undoStack.current.length, redo: redoStack.current.length });

  const setAll = (next) => {
    els.current = next;
    setElements(next);
  };

  const applyLocal = (ops) => {
    const { elements: next, applied } = applyOps(els.current, ops);
    if (applied.length) setAll(next);
    return applied;
  };

  const emitBatch = useCallback(
    (batch) => {
      if (!socket || !joined.current) return;
      socket.emit('board:ops', { workspaceId, ops: batch.ops }, (res) => {
        if (res?.ok) {
          pending.current = pending.current.filter((b) => b !== batch);
        } else if (res?.error === 'Slow down') {
          setTimeout(() => emitBatch(batch), 400);
        } else {
          pending.current = pending.current.filter((b) => b !== batch);
          setError(res?.error || 'Could not save your last change');
          rejoin.current(); // resync with the server's version
        }
      });
    },
    [socket, workspaceId]
  );

  const send = useCallback(
    (ops) => {
      for (let i = 0; i < ops.length; i += LIMITS.maxOpsPerBatch) {
        const batch = { ops: ops.slice(i, i + LIMITS.maxOpsPerBatch) };
        pending.current.push(batch);
        emitBatch(batch);
      }
    },
    [emitBatch]
  );

  const clean = (ops) => ops.map(validateOp).filter(Boolean);

  // Make an undoable change.
  const commit = useCallback(
    (rawOps) => {
      if (readOnlyRef.current) return false;
      const ops = clean(rawOps);
      const before = els.current;
      const applied = applyLocal(ops);
      if (!applied.length) return false;
      undoStack.current.push({ undo: invertOps(before, applied), redo: applied });
      if (undoStack.current.length > UNDO_LIMIT) undoStack.current.shift();
      redoStack.current = [];
      syncCounts();
      send(applied);
      return true;
    },
    [send]
  );

  const flushLive = useCallback(() => {
    clearTimeout(liveTimer.current);
    liveTimer.current = null;
    const ops = liveQueue.current;
    liveQueue.current = [];
    if (ops.length) send(ops);
  }, [send]);

  // Change in the middle of a gesture (dragging). Applied at once, sent in coalesced batches.
  const live = useCallback(
    (rawOps, { final = false } = {}) => {
      if (readOnlyRef.current) return;
      const ops = clean(rawOps);
      const applied = applyLocal(ops);
      for (const op of applied) {
        const last = liveQueue.current[liveQueue.current.length - 1];
        if (op.t === 'upd' && last?.t === 'upd' && last.id === op.id) {
          liveQueue.current[liveQueue.current.length - 1] = { ...last, patch: { ...last.patch, ...op.patch } };
        } else {
          liveQueue.current.push(op);
        }
      }
      if (final) flushLive();
      else if (!liveTimer.current) liveTimer.current = setTimeout(flushLive, LIVE_FLUSH_MS);
    },
    [flushLive]
  );

  // Register a finished gesture as one undo step. `before` is the board when it began.
  const record = useCallback((before, rawOps) => {
    const ops = clean(rawOps);
    if (!ops.length) return;
    undoStack.current.push({ undo: invertOps(before, ops), redo: ops });
    if (undoStack.current.length > UNDO_LIMIT) undoStack.current.shift();
    redoStack.current = [];
    syncCounts();
  }, []);

  const undo = useCallback(() => {
    if (readOnlyRef.current) return;
    const entry = undoStack.current.pop();
    if (!entry) return;
    redoStack.current.push(entry);
    syncCounts();
    const applied = applyLocal(entry.undo);
    if (applied.length) send(applied);
  }, [send]);

  const redo = useCallback(() => {
    if (readOnlyRef.current) return;
    const entry = redoStack.current.pop();
    if (!entry) return;
    undoStack.current.push(entry);
    syncCounts();
    const applied = applyLocal(entry.redo);
    if (applied.length) send(applied);
  }, [send]);

  // Ephemeral previews (not saved): what somebody is drawing right now.
  const preview = useCallback(
    (el, { force = false } = {}) => {
      if (!socket || !joined.current) return;
      const now = Date.now();
      if (!force && now - lastPreviewAt.current < PREVIEW_MS) return;
      lastPreviewAt.current = now;
      if (el.type === 'draw') {
        const from = sentPoints.current[el.id] || 0;
        const delta = el.points.slice(from);
        if (!delta.length) return;
        sentPoints.current[el.id] = el.points.length;
        socket.emit('board:preview', { workspaceId, el: { ...el, points: delta }, append: from > 0 });
      } else {
        socket.emit('board:preview', { workspaceId, el });
      }
    },
    [socket, workspaceId]
  );

  const endPreview = useCallback(() => {
    sentPoints.current = {};
    if (socket && joined.current) socket.emit('board:preview-end', { workspaceId });
  }, [socket, workspaceId]);

  const moveCursor = useCallback(
    (x, y) => {
      if (!socket || !joined.current) return;
      const now = Date.now();
      if (now - lastCursorAt.current < CURSOR_MS) return;
      lastCursorAt.current = now;
      socket.emit('cursor:move', { workspaceId, x, y });
    },
    [socket, workspaceId]
  );

  const leaveCursor = useCallback(() => {
    if (socket && joined.current) socket.emit('cursor:leave', { workspaceId });
  }, [socket, workspaceId]);

  useEffect(() => {
    // New workspace (or first mount): start from a clean slate.
    joined.current = false;
    pending.current = [];
    undoStack.current = [];
    redoStack.current = [];
    liveQueue.current = [];
    setAll([]);
    setPreviews({});
    setCursors({});
    setError('');
    syncCounts();

    if (!socket || !workspaceId) {
      setStatus('connecting');
      return undefined;
    }

    let cancelled = false;

    const join = () => {
      joined.current = false;
      setStatus(socket.connected ? 'connecting' : 'offline');
      socket.emit('board:join', { workspaceId }, (res) => {
        if (cancelled) return;
        if (!res?.ok) {
          setStatus('denied');
          setError(res?.error || 'Could not open this board');
          return;
        }
        let next = res.elements || [];
        const replay = pending.current.slice();
        if (replay.length) next = applyOps(next, replay.flatMap((b) => b.ops)).elements;
        setAll(next);
        setPreviews({});
        setCursors({});
        joined.current = true;
        setStatus('live');
        setError('');
        replay.forEach(emitBatch);
      });
    };
    rejoin.current = join;

    const onOps = ({ ops }) => {
      const applied = applyLocal(ops);
      if (applied.length) {
        const added = new Set(applied.filter((o) => o.t === 'add').map((o) => o.el.id));
        if (added.size) {
          setPreviews((prev) => {
            const next = { ...prev };
            for (const [sid, p] of Object.entries(prev)) if (added.has(p.id)) delete next[sid];
            return next;
          });
        }
      }
    };
    const onPreview = ({ socketId, el, append }) =>
      setPreviews((prev) => {
        const old = prev[socketId];
        if (append && old && old.id === el.id && old.type === 'draw') {
          return { ...prev, [socketId]: { ...old, points: [...old.points, ...el.points] } };
        }
        return { ...prev, [socketId]: el };
      });
    const onPreviewEnd = ({ socketId }) =>
      setPreviews((prev) => {
        if (!(socketId in prev)) return prev;
        const next = { ...prev };
        delete next[socketId];
        return next;
      });
    const onCursor = ({ socketId, x, y, user }) =>
      setCursors((prev) => ({ ...prev, [socketId]: { x, y, user } }));
    const onCursorLeft = ({ socketId }) =>
      setCursors((prev) => {
        if (!(socketId in prev)) return prev;
        const next = { ...prev };
        delete next[socketId];
        return next;
      });
    const onDisconnect = () => {
      joined.current = false;
      setStatus('offline');
    };
    const onRemoved = ({ workspaceId: id }) => {
      if (id === String(workspaceId)) {
        joined.current = false;
        setStatus('denied');
        setError('You no longer have access to this board');
      }
    };

    socket.on('connect', join);
    socket.on('disconnect', onDisconnect);
    socket.on('board:ops', onOps);
    socket.on('board:preview', onPreview);
    socket.on('board:preview-end', onPreviewEnd);
    socket.on('cursor:moved', onCursor);
    socket.on('cursor:left', onCursorLeft);
    socket.on('workspace:removed', onRemoved);
    if (socket.connected) join();
    else setStatus('offline');

    return () => {
      cancelled = true;
      flushLive();
      socket.off('connect', join);
      socket.off('disconnect', onDisconnect);
      socket.off('board:ops', onOps);
      socket.off('board:preview', onPreview);
      socket.off('board:preview-end', onPreviewEnd);
      socket.off('cursor:moved', onCursor);
      socket.off('cursor:left', onCursorLeft);
      socket.off('workspace:removed', onRemoved);
      if (joined.current) socket.emit('board:leave', { workspaceId });
      joined.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket, workspaceId]);

  return {
    elements,
    status,
    error,
    previews,
    cursors,
    canUndo: !readOnly && counts.undo > 0,
    canRedo: !readOnly && counts.redo > 0,
    snapshot: () => els.current,
    commit,
    live,
    record,
    undo,
    redo,
    preview,
    endPreview,
    moveCursor,
    leaveCursor
  };
}
