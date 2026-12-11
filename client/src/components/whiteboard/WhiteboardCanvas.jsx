import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState
} from 'react';
import Icon from '../ui/Icon';
import { jpegToPdf, dataUrlToBytes } from './pdf';
import {
  screenToWorld,
  worldToScreen,
  pickElement,
  translatePatch,
  renderElement,
  getBounds,
  boundsOfAll,
  isResizable,
  hitHandle,
  resizePatch,
  FONT
} from './canvasEngine';
import { setImageContext, whenLoaded } from './imageStore';

const BG = '#1b1d1b';
const GRID = '#3b4036';
const ACCENT = '#d85b40';
const MIN_ZOOM = 0.15;
const MAX_ZOOM = 4;

const TOOL_GROUPS = [
  [['cursor', 'Select / move', 'V']],
  [['pen', 'Draw', 'P'], ['eraser', 'Eraser', 'E']],
  [['square', 'Rectangle', 'R'], ['circle', 'Ellipse', 'O'], ['line', 'Arrow', 'A']],
  [['note', 'Sticky note', 'N'], ['text', 'Text', 'T']]
];
const TOOLS = TOOL_GROUPS.flat();
const KEY_TO_TOOL = Object.fromEntries(TOOLS.map(([id, , key]) => [key.toLowerCase(), id]));
const SHAPE_TYPE = { square: 'rectangle', circle: 'circle', line: 'arrow' };
const OPTION_TOOLS = ['pen', 'square', 'circle', 'line', 'text', 'note'];
const SIZE_TOOLS = ['pen', 'square', 'circle', 'line'];

const STROKE_COLORS = ['#ece9e3', '#ed937a', '#e0b04a', '#9bb58a', '#7fb0c9', '#b99ad6'];
const STROKE_WIDTHS = [
  ['S', 2],
  ['M', 4],
  ['L', 7]
];
const STICKY_COLORS = ['#f7e8a0', '#dceaf0', '#e5e9db', '#f2d7d3', '#eadff1'];

const dockButton =
  'inline-flex min-h-11 items-center justify-center rounded-lg px-2 text-sm font-medium transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d85b40] disabled:opacity-35 disabled:hover:bg-transparent';

const newId = (prefix) =>
  `${prefix}-${(globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36))
    .replace(/-/g, '')
    .slice(0, 14)}`;

const isTyping = (target) =>
  target instanceof HTMLElement &&
  (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable);

const WhiteboardCanvas = forwardRef(function WhiteboardCanvas({ board, workspaceId, onHelp, readOnly = false }, ref) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);

  const [tool, setTool] = useState('cursor');
  const [color, setColor] = useState(STROKE_COLORS[0]);
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [stickyColor, setStickyColor] = useState(STICKY_COLORS[0]);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [selectedId, setSelectedId] = useState(null);
  const [drawing, setDrawing] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const [dragging, setDragging] = useState(false); // hides the selection bar while moving things
  const [imageTick, setImageTick] = useState(0); // bumps when a board image finishes loading

  // Mirrors for event handlers (avoid stale closures)
  const gesture = useRef(null);
  const drawingRef = useRef(null);
  const view = useRef({ pan, zoom });
  const live = useRef({});
  view.current = { pan, zoom };
  live.current = { tool, color, strokeWidth, stickyColor, selectedId, editingId, spaceDown, board, size, readOnly };

  const { elements } = board;

  // ---- canvas size -------------------------------------------------------------
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ w: Math.max(1, Math.floor(width)), h: Math.max(1, Math.floor(height)) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Board images load asynchronously (they need the login token); repaint when one arrives.
  useEffect(() => {
    setImageContext({ workspaceId, onChange: () => setImageTick((t) => t + 1) });
  }, [workspaceId]);

  // ---- drawing -----------------------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const pw = Math.floor(size.w * dpr);
    const ph = Math.floor(size.h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, size.w, size.h);

    const step = 26 * zoom;
    if (step >= 9) {
      ctx.fillStyle = GRID;
      const ox = ((pan.x % step) + step) % step;
      const oy = ((pan.y % step) + step) % step;
      for (let x = ox; x < size.w; x += step) {
        for (let y = oy; y < size.h; y += step) ctx.fillRect(x, y, 1.4, 1.4);
      }
    }

    ctx.save();
    ctx.translate(pan.x, pan.y);
    ctx.scale(zoom, zoom);
    for (const el of elements) renderElement(ctx, el, el.id === selectedId, ACCENT, zoom);
    ctx.globalAlpha = 0.6;
    for (const el of Object.values(board.previews)) renderElement(ctx, el, false);
    ctx.globalAlpha = 1;
    if (drawing) renderElement(ctx, drawing, false);
    ctx.restore();
  }, [elements, board.previews, pan, zoom, size, selectedId, drawing, imageTick]);

  useEffect(() => {
    if (selectedId && !elements.some((e) => e.id === selectedId)) setSelectedId(null);
    if (editingId && !elements.some((e) => e.id === editingId)) setEditingId(null);
  }, [elements, selectedId, editingId]);

  // ---- viewport ----------------------------------------------------------------
  const zoomAt = useCallback((factor, cx, cy) => {
    const { pan: p, zoom: z } = view.current;
    const nz = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z * factor));
    if (nz === z) return;
    setPan({ x: cx - (cx - p.x) * (nz / z), y: cy - (cy - p.y) * (nz / z) });
    setZoom(nz);
  }, []);

  const fit = useCallback(() => {
    const { board: b, size: s } = live.current;
    const bounds = boundsOfAll(b.elements);
    if (!bounds) {
      setPan({ x: 0, y: 0 });
      setZoom(1);
      return;
    }
    const pad = 80;
    const z = Math.min(1.5, Math.max(MIN_ZOOM, Math.min(s.w / (bounds.w + pad * 2), s.h / (bounds.h + pad * 2))));
    setZoom(z);
    setPan({
      x: s.w / 2 - (bounds.x + bounds.w / 2) * z,
      y: s.h / 2 - (bounds.y + bounds.h / 2) * z
    });
  }, []);

  // Wheel needs a non-passive listener so it can stop the page from scrolling.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const mouseWheel = e.deltaMode === 1 || (e.deltaX === 0 && Number.isInteger(e.deltaY) && Math.abs(e.deltaY) >= 50);
      if (e.ctrlKey || e.metaKey || mouseWheel) {
        zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - rect.left, e.clientY - rect.top);
      } else {
        const { pan: p } = view.current;
        setPan({ x: p.x - e.deltaX, y: p.y - e.deltaY });
      }
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  // ---- pointer interaction -----------------------------------------------------
  const pointerWorld = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    return { sx, sy, world: screenToWorld(sx, sy, view.current.pan, view.current.zoom) };
  };

  const eraseAt = (world) => {
    const g = gesture.current;
    const { board: b } = live.current;
    const hit = pickElement(b.elements, world.x, world.y, 8 / view.current.zoom);
    if (hit && !g.ids.has(hit.id)) {
      g.ids.add(hit.id);
      b.live([{ t: 'del', id: hit.id }]);
    }
  };

  const onPointerDown = (e) => {
    const s = live.current;
    if (s.editingId) return;
    canvasRef.current.setPointerCapture?.(e.pointerId);
    const { sx, sy, world } = pointerWorld(e);

    if (s.readOnly || s.spaceDown || e.button === 1) {
      gesture.current = { type: 'pan', ox: sx - view.current.pan.x, oy: sy - view.current.pan.y };
      return;
    }
    if (e.button !== 0) return;
    const tol = 8 / view.current.zoom;

    switch (s.tool) {
      case 'cursor': {
        const selected = s.selectedId ? s.board.elements.find((e) => e.id === s.selectedId) : null;
        if (selected && isResizable(selected) && hitHandle(selected, world.x, world.y, view.current.zoom)) {
          gesture.current = { type: 'resize', id: selected.id, start: world, orig: selected, before: s.board.snapshot(), moved: false, last: null };
          break;
        }
        const hit = pickElement(s.board.elements, world.x, world.y, tol);
        setSelectedId(hit ? hit.id : null);
        if (hit) gesture.current = { type: 'move', id: hit.id, start: world, orig: hit, before: s.board.snapshot(), moved: false, last: null };
        else gesture.current = { type: 'pan', ox: sx - view.current.pan.x, oy: sy - view.current.pan.y }; // drag empty space to pan
        break;
      }
      case 'eraser':
        gesture.current = { type: 'erase', before: s.board.snapshot(), ids: new Set() };
        eraseAt(world);
        break;
      case 'pen': {
        const el = { id: newId('draw'), type: 'draw', points: [world], color: s.color, strokeWidth: s.strokeWidth };
        drawingRef.current = el;
        setDrawing(el);
        gesture.current = { type: 'draw' };
        break;
      }
      case 'square':
      case 'circle':
      case 'line': {
        const type = SHAPE_TYPE[s.tool];
        const base = { id: newId(type), type, x: world.x, y: world.y, color: s.color, strokeColor: s.color, strokeWidth: s.strokeWidth };
        const el =
          type === 'arrow'
            ? { ...base, endX: world.x, endY: world.y }
            : { ...base, width: 0, height: 0, fillColor: `${s.color}33` };
        drawingRef.current = el;
        setDrawing(el);
        gesture.current = { type: 'shape' };
        break;
      }
      case 'note': {
        const el = {
          id: newId('note'),
          type: 'sticky',
          x: world.x - 110,
          y: world.y - 90,
          width: 220,
          height: 180,
          color: s.stickyColor,
          textColor: '#302e2b',
          text: 'A new idea…'
        };
        s.board.commit([{ t: 'add', el }]);
        setSelectedId(el.id);
        setTool('cursor');
        setEditingId(el.id);
        break;
      }
      case 'text': {
        const el = { id: newId('text'), type: 'text', x: world.x, y: world.y, fontSize: 22, color: s.color, text: 'Write something…' };
        s.board.commit([{ t: 'add', el }]);
        setSelectedId(el.id);
        setTool('cursor');
        setEditingId(el.id);
        break;
      }
      default:
        break;
    }
  };

  const onPointerMove = (e) => {
    const { sx, sy, world } = pointerWorld(e);
    const s = live.current;
    s.board.moveCursor(world.x, world.y);
    const g = gesture.current;
    if (!g) return;

    if (g.type === 'pan') {
      setPan({ x: sx - g.ox, y: sy - g.oy });
    } else if (g.type === 'move') {
      const dx = world.x - g.start.x;
      const dy = world.y - g.start.y;
      if (!g.moved && Math.hypot(dx, dy) * view.current.zoom < 3) return;
      g.moved = true;
      setDragging(true);
      g.last = [{ t: 'upd', id: g.id, patch: translatePatch(g.orig, dx, dy) }];
      s.board.live(g.last);
    } else if (g.type === 'resize') {
      g.moved = true;
      setDragging(true);
      g.last = [{ t: 'upd', id: g.id, patch: resizePatch(g.orig, world.x - g.start.x, world.y - g.start.y) }];
      s.board.live(g.last);
    } else if (g.type === 'erase') {
      eraseAt(world);
    } else if (g.type === 'draw') {
      const cur = drawingRef.current;
      const last = cur.points[cur.points.length - 1];
      if (Math.hypot(world.x - last.x, world.y - last.y) * view.current.zoom < 2) return;
      const next = { ...cur, points: [...cur.points, world] };
      drawingRef.current = next;
      setDrawing(next);
      s.board.preview(next);
    } else if (g.type === 'shape') {
      const cur = drawingRef.current;
      const next =
        cur.type === 'arrow'
          ? { ...cur, endX: world.x, endY: world.y }
          : { ...cur, width: world.x - cur.x, height: world.y - cur.y };
      drawingRef.current = next;
      setDrawing(next);
      s.board.preview(next);
    }
  };

  const endGesture = () => {
    const g = gesture.current;
    gesture.current = null;
    setDragging(false);
    if (!g) return;
    const { board: b } = live.current;

    if ((g.type === 'move' || g.type === 'resize') && g.moved && g.last) {
      b.live(g.last, { final: true });
      b.record(g.before, g.last);
    } else if (g.type === 'erase') {
      if (g.ids.size) {
        b.live([], { final: true });
        b.record(g.before, [...g.ids].map((id) => ({ t: 'del', id })));
        setSelectedId(null);
      }
    } else if (g.type === 'draw' || g.type === 'shape') {
      const el = drawingRef.current;
      drawingRef.current = null;
      setDrawing(null);
      b.endPreview();
      if (!el) return;
      if (g.type === 'draw') {
        b.commit([{ t: 'add', el }]);
        return;
      }
      // A shape: dragging sizes it; a plain click drops a normal-sized one.
      const tooSmall = el.type === 'arrow'
        ? Math.hypot(el.endX - el.x, el.endY - el.y) < 8
        : Math.abs(el.width) < 8 && Math.abs(el.height) < 8;
      const placed = !tooSmall
        ? el
        : el.type === 'arrow'
          ? { ...el, endX: el.x + 160, endY: el.y }
          : { ...el, x: el.x - 80, y: el.y - 55, width: 160, height: 110 };
      b.commit([{ t: 'add', el: placed }]);
      setSelectedId(placed.id); // so its colour can be changed right away
      setTool('cursor');
    }
  };

  const onDoubleClick = (e) => {
    if (live.current.readOnly) return;
    const { world } = pointerWorld(e);
    const hit = pickElement(live.current.board.elements, world.x, world.y, 8 / view.current.zoom);
    if (hit && (hit.type === 'text' || hit.type === 'sticky')) {
      setSelectedId(hit.id);
      setEditingId(hit.id);
    }
  };

  // ---- keyboard ----------------------------------------------------------------
  useEffect(() => {
    const down = (e) => {
      const s = live.current;
      if (isTyping(e.target) || s.editingId) return;
      const mod = e.ctrlKey || e.metaKey;
      if (s.readOnly && e.code !== 'Space') return;

      if (e.code === 'Space' && !mod) {
        e.preventDefault();
        setSpaceDown(true);
        return;
      }
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) s.board.redo();
        else s.board.undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        s.board.redo();
        return;
      }
      if (mod || e.altKey) return;

      if ((e.key === 'Delete' || e.key === 'Backspace') && s.selectedId) {
        e.preventDefault();
        s.board.commit([{ t: 'del', id: s.selectedId }]);
        setSelectedId(null);
      } else if (e.key === 'Escape') {
        setSelectedId(null);
        setTool('cursor');
      } else if (KEY_TO_TOOL[e.key.toLowerCase()]) {
        setTool(KEY_TO_TOOL[e.key.toLowerCase()]);
      }
    };
    const up = (e) => {
      if (e.code === 'Space') setSpaceDown(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  // ---- exports / imperative API ------------------------------------------------
  const download = (href, name) => {
    const a = document.createElement('a');
    a.href = href;
    a.download = name;
    a.click();
  };

  useImperativeHandle(
    ref,
    () => ({
      addSticky(text, label) {
        const { size: s, board: b, stickyColor: c } = live.current;
        const { pan: p, zoom: z } = view.current;
        const center = screenToWorld(s.w / 2, s.h / 2, p, z);
        const el = {
          id: newId('note'),
          type: 'sticky',
          x: center.x - 110 + (Math.random() - 0.5) * 120,
          y: center.y - 90 + (Math.random() - 0.5) * 120,
          width: 220,
          height: 180,
          color: c,
          textColor: '#302e2b',
          text: String(text || '').slice(0, 400),
          ...(label ? { label } : {})
        };
        b.commit([{ t: 'add', el }]);
        setSelectedId(el.id);
        return el.id;
      },
      addImage({ assetId, width, height, alt }) {
        const { size: s, board: b } = live.current;
        const { pan: p, zoom: z } = view.current;
        const center = screenToWorld(s.w / 2, s.h / 2, p, z);
        const fit = Math.min(1, 360 / Math.max(width, height));
        const w = Math.round(width * fit);
        const h = Math.round(height * fit);
        const el = { id: newId('img'), type: 'image', x: Math.round(center.x - w / 2), y: Math.round(center.y - h / 2), width: w, height: h, assetId, alt: String(alt || '').slice(0, 200) };
        b.commit([{ t: 'add', el }]);
        setSelectedId(el.id);
        return el.id;
      },
      // Several sticky notes in one go (one undo step), laid out in a grid around the view centre.
      addStickies(texts, label) {
        const { size: s, board: b } = live.current;
        const { pan: p, zoom: z } = view.current;
        const list = texts.filter(Boolean).slice(0, 12);
        if (!list.length) return [];
        const center = screenToWorld(s.w / 2, s.h / 2, p, z);
        const cols = Math.min(3, Math.ceil(Math.sqrt(list.length)));
        const rows = Math.ceil(list.length / cols);
        const gapX = 240;
        const gapY = 200;
        const ops = list.map((text, i) => ({
          t: 'add',
          el: {
            id: newId('note'),
            type: 'sticky',
            x: Math.round(center.x - (cols * gapX - 20) / 2 + (i % cols) * gapX),
            y: Math.round(center.y - (rows * gapY - 20) / 2 + Math.floor(i / cols) * gapY),
            width: 220,
            height: 180,
            color: STICKY_COLORS[i % STICKY_COLORS.length],
            textColor: '#302e2b',
            text: String(text).slice(0, 400),
            ...(label ? { label } : {})
          }
        }));
        b.commit(ops);
        return ops.map((o) => o.el.id);
      },
      // A one-page PDF of the whole board (everything on it, not just what is on screen).
      async exportPDF(title = 'Whiteboard') {
        const list = live.current.board.elements;
        if (!list.length) return false;
        await whenLoaded(list.filter((e) => e.type === 'image').map((e) => e.assetId), workspaceId);
        const bounds = boundsOfAll(list);
        const pad = 60;
        const scale = Math.min(2, 3000 / Math.max(bounds.w + pad * 2, bounds.h + pad * 2));
        const out = document.createElement('canvas');
        out.width = Math.max(1, Math.ceil((bounds.w + pad * 2) * scale));
        out.height = Math.max(1, Math.ceil((bounds.h + pad * 2) * scale));
        const ctx = out.getContext('2d');
        ctx.fillStyle = BG;
        ctx.fillRect(0, 0, out.width, out.height);
        ctx.scale(scale, scale);
        ctx.translate(pad - bounds.x, pad - bounds.y);
        list.forEach((el) => renderElement(ctx, el, false, ACCENT, 1));
        const pdf = jpegToPdf(dataUrlToBytes(out.toDataURL('image/jpeg', 0.92)), out.width, out.height, title);
        const url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
        const safe = String(title).replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'whiteboard';
        download(url, `${safe}-board.pdf`);
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        return true;
      },
      fit
    }),
    [fit, workspaceId]
  );

  // ---- text editing ------------------------------------------------------------
  const editing = editingId ? elements.find((e) => e.id === editingId) : null;

  const saveText = (text) => {
    if (editing) board.commit([{ t: 'upd', id: editing.id, patch: { text } }]);
    setEditingId(null);
  };

  // ---- render ------------------------------------------------------------------
  const selected = selectedId ? elements.find((e) => e.id === selectedId) : null;
  const selectionColors = !selected || selected.type === 'image' ? [] : selected.type === 'sticky' ? STICKY_COLORS : STROKE_COLORS;
  const barPos = (() => {
    if (!selected) return { left: 0, top: 0 };
    const b = getBounds(selected);
    const above = worldToScreen(b.x + b.w / 2, b.y, pan, zoom);
    const below = worldToScreen(b.x + b.w / 2, b.y + b.h, pan, zoom);
    const left = Math.min(Math.max(above.x, 130), Math.max(130, size.w - 130));
    const top = above.y - 62 >= 8 ? above.y - 62 : Math.min(below.y + 24, size.h - 60);
    return { left, top };
  })();
  const recolor = (c) => {
    if (!selected) return;
    const patch = selected.type === 'rectangle' || selected.type === 'circle' ? { color: c, strokeColor: c, fillColor: `${c}33` } : { color: c };
    board.commit([{ t: 'upd', id: selected.id, patch }]);
  };
  const cursorClass =
    readOnly || spaceDown ? 'cursor-grab active:cursor-grabbing' : tool === 'cursor' ? 'cursor-default' : 'cursor-crosshair';

  return (
    <div ref={wrapRef} className="relative h-full w-full overflow-hidden select-none" style={{ background: BG }}>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="Collaborative whiteboard"
        style={{ width: size.w, height: size.h, touchAction: 'none' }}
        className={`block ${cursorClass}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endGesture}
        onPointerCancel={endGesture}
        onPointerLeave={() => board.leaveCursor()}
        onDoubleClick={onDoubleClick}
      />

      {/* Teammates' cursors */}
      {Object.entries(board.cursors).map(([sid, c]) => {
        const p = worldToScreen(c.x, c.y, pan, zoom);
        const tint = c.user?.color || '#7e9669';
        return (
          <div
            key={sid}
            className="pointer-events-none absolute left-0 top-0 z-10 transition-transform duration-75"
            style={{ transform: `translate(${p.x}px, ${p.y}px)` }}
          >
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M1 1l4 15 3-6 6-3z" fill={tint} stroke="#fff" strokeWidth="1.2" strokeLinejoin="round" />
            </svg>
            <span
              className="ml-3 -mt-0.5 inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold text-white"
              style={{ background: tint }}
            >
              {c.user?.name?.split(' ')[0] || 'Teammate'}
            </span>
          </div>
        );
      })}

      {/* Tools: a slim bar on the left edge, nothing floating over the middle of the board */}
      {!readOnly && (
        <div
          className="absolute left-3 top-1/2 z-10 flex max-h-[calc(100%-6rem)] -translate-y-1/2 flex-col items-center gap-0.5 overflow-y-auto rounded-xl border border-[#3c4037] bg-[#2b2e28] p-1 shadow-[0_4px_16px_rgba(0,0,0,0.25)]"
          role="toolbar"
          aria-orientation="vertical"
          aria-label="Whiteboard tools"
        >
          {TOOL_GROUPS.map((group, gi) => (
            <React.Fragment key={gi}>
              {gi > 0 && <span className="my-0.5 h-px w-6 bg-[#3c4037]" aria-hidden="true" />}
              {group.map(([id, label, key]) => (
                <button
                  key={id}
                  title={`${label} (${key})`}
                  aria-label={label}
                  aria-pressed={tool === id}
                  onClick={() => setTool(id)}
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d85b40] md:h-10 md:w-10 ${
                    tool === id ? 'bg-[#4b3028] text-[#f1a18a]' : 'text-[#ece9e3] hover:bg-[#363a31]'
                  }`}
                >
                  <Icon name={id} />
                </button>
              ))}
            </React.Fragment>
          ))}
        </div>
      )}

      {/* Options for the tool you are using; gone as soon as you switch back to Select */}
      {!readOnly && OPTION_TOOLS.includes(tool) && (
        <div className="absolute left-[4.25rem] top-1/2 z-10 w-[9.5rem] -translate-y-1/2 space-y-2 rounded-xl border border-[#3c4037] bg-[#2b2e28] p-2 shadow-[0_4px_16px_rgba(0,0,0,0.25)] md:left-16" role="group" aria-label="Tool options">
          <div className="grid grid-cols-3 gap-1">
            {(tool === 'note' ? STICKY_COLORS : STROKE_COLORS).map((c) => {
              const active = (tool === 'note' ? stickyColor : color) === c;
              return (
                <button
                  key={c}
                  onClick={() => (tool === 'note' ? setStickyColor(c) : setColor(c))}
                  aria-label={`Color ${c}`}
                  aria-pressed={active}
                  className="grid h-9 w-full place-items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d85b40]"
                >
                  <span className={`block h-6 w-6 rounded-full border-2 ${active ? 'border-[#ece9e3]' : 'border-transparent'}`} style={{ background: c }} />
                </button>
              );
            })}
          </div>
          {SIZE_TOOLS.includes(tool) && (
            <div className="flex gap-1 border-t border-[#3c4037] pt-2">
              {STROKE_WIDTHS.map(([label, w]) => (
                <button
                  key={label}
                  onClick={() => setStrokeWidth(w)}
                  aria-label={`Thickness ${label}`}
                  aria-pressed={strokeWidth === w}
                  className={`${dockButton} h-9 flex-1 text-xs ${strokeWidth === w ? 'bg-[#4b3028] text-[#f1a18a]' : 'text-[#b9b9ad]'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Like Canva: options for the selected object appear right above it */}
      {!readOnly && tool === 'cursor' && selected && !dragging && !editing && (
        <div
          className="absolute z-10 flex items-center gap-1 rounded-xl border border-[#3c4037] bg-[#2b2e28] p-1 shadow-[0_4px_16px_rgba(0,0,0,0.3)]"
          style={{ left: barPos.left, top: barPos.top, transform: 'translateX(-50%)' }}
          role="toolbar"
          aria-label="Selected item"
        >
          {selectionColors.map((c) => (
            <button
              key={c}
              onClick={() => recolor(c)}
              aria-label={`Color ${c}`}
              aria-pressed={selected.color === c}
              className="grid h-9 w-7 place-items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d85b40]"
            >
              <span className={`block h-5 w-5 rounded-full border-2 ${selected.color === c ? 'border-[#ece9e3]' : 'border-transparent'}`} style={{ background: c }} />
            </button>
          ))}
          {selectionColors.length > 0 && <span className="mx-0.5 h-5 w-px bg-[#3c4037]" aria-hidden="true" />}
          {(selected.type === 'text' || selected.type === 'sticky') && (
            <button className={`${dockButton} h-9 w-9`} aria-label="Edit text" title="Edit text" onClick={() => setEditingId(selected.id)}>
              <Icon name="pen" className="h-4 w-4" />
            </button>
          )}
          <button
            className={`${dockButton} h-9 w-9 text-[#f1a18a] hover:bg-[#4b3028]`}
            aria-label="Delete"
            title="Delete (Del)"
            onClick={() => {
              board.commit([{ t: 'del', id: selected.id }]);
              setSelectedId(null);
            }}
          >
            <Icon name="trash" className="h-4 w-4" />
          </button>
        </div>
      )}

      {readOnly && (
        <div role="status" className="absolute left-1/2 top-4 z-10 -translate-x-1/2 rounded-lg border border-[#3c4037] bg-[#2b2e28] px-3 py-1.5 text-xs text-[#b9b9ad]">
          View only. An owner has turned off editing for members.
        </div>
      )}

      {/* Zoom + history */}
      <div className="absolute bottom-5 left-4 flex items-center gap-1 rounded-lg border border-[#3c4037] bg-[#2b2e28] px-1 shadow-sm">
        <button className={dockButton} aria-label="Zoom out" onClick={() => zoomAt(1 / 1.2, size.w / 2, size.h / 2)}>
          −
        </button>
        <button className={`${dockButton} min-w-12 font-mono text-xs`} onClick={fit} aria-label="Fit board to screen" title="Fit board to screen">
          {Math.round(zoom * 100)}%
        </button>
        <button className={dockButton} aria-label="Zoom in" onClick={() => zoomAt(1.2, size.w / 2, size.h / 2)}>
          +
        </button>
        <span className="h-5 border-l border-[#3c4037]" />
        <button className={dockButton} onClick={board.undo} disabled={!board.canUndo} aria-label="Undo" title="Undo (Ctrl+Z)">
          <Icon name="undo" className="h-4 w-4" />
        </button>
        <button className={dockButton} onClick={board.redo} disabled={!board.canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)">
          <Icon name="redo" className="h-4 w-4" />
        </button>
      </div>

      <button
        className={`${dockButton} absolute bottom-5 right-4 rounded-full border border-[#3c4037] bg-[#2b2e28] px-3 shadow-sm`}
        aria-label="Whiteboard help"
        onClick={onHelp}
      >
        <Icon name="help" className="h-4 w-4" />
      </button>

      {/* Connection state */}
      {board.status === 'offline' && (
        <div role="status" className="absolute left-1/2 top-4 z-30 -translate-x-1/2 rounded-lg border border-[#795044] bg-[#4b3028] px-4 py-2 text-sm text-[#f1a18a]">
          Connection lost. Reconnecting; your changes will sync when it’s back.
        </div>
      )}
      {board.status === 'connecting' && elements.length === 0 && (
        <div role="status" className="absolute left-1/2 top-1/2 z-30 -translate-x-1/2 -translate-y-1/2 text-sm text-[#b9b9ad]">
          Opening board…
        </div>
      )}
      {board.status === 'denied' && (
        <div role="alert" className="absolute inset-0 z-30 grid place-items-center bg-[#1b1d1b]/90 p-6 text-center">
          <div>
            <p className="text-base font-semibold text-[#ece9e3]">This board isn’t available to you</p>
            <p className="mt-1 text-sm text-[#b9b9ad]">{board.error || 'Ask the owner to invite you again.'}</p>
          </div>
        </div>
      )}
      {board.status === 'live' && board.error && (
        <div role="status" className="absolute left-1/2 top-4 z-30 -translate-x-1/2 rounded-lg border border-[#795044] bg-[#4b3028] px-4 py-2 text-sm text-[#f1a18a]">
          {board.error}
        </div>
      )}

      {editing && <TextDialog element={editing} onSave={saveText} onCancel={() => setEditingId(null)} onDelete={() => { board.commit([{ t: 'del', id: editing.id }]); setSelectedId(null); setEditingId(null); }} />}
    </div>
  );
});

function TextDialog({ element, onSave, onCancel, onDelete }) {
  const [value, setValue] = useState(element.text || '');
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-5"
      onMouseDown={(e) => e.target === e.currentTarget && onCancel()}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label={element.type === 'sticky' ? 'Edit sticky note' : 'Edit text'}
        className="w-full max-w-md rounded-2xl border border-[#3c4037] bg-[#232520] p-5 shadow-2xl"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onCancel();
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) onSave(value);
        }}
      >
        <h2 className="mb-3 text-lg font-semibold text-[#ece9e3]">
          {element.type === 'sticky' ? 'Edit sticky note' : 'Edit text'}
        </h2>
        <textarea
          ref={ref}
          rows={5}
          value={value}
          maxLength={2000}
          onChange={(e) => setValue(e.target.value)}
          aria-label="Text"
          className="w-full rounded-lg border border-[#3c4037] bg-[#2b2e28] p-3 text-sm text-[#ece9e3] outline-none focus:border-[#737e65]"
          style={{ fontFamily: FONT }}
        />
        <div className="mt-4 flex items-center gap-2">
          <button type="submit" className={`${dockButton} bg-[#4c5b3f] px-4 text-white hover:bg-[#5b6d4c]`}>
            Save changes
          </button>
          <button type="button" onClick={onCancel} className={`${dockButton} px-3 text-[#b9b9ad]`}>
            Cancel
          </button>
          <button type="button" onClick={onDelete} className={`${dockButton} ml-auto px-3 text-[#f1a18a] hover:bg-[#4b3028]`}>
            Delete
          </button>
        </div>
        <p className="mt-3 text-xs text-[#b9b9ad]">Ctrl+Enter to save</p>
      </form>
    </div>
  );
}

export default WhiteboardCanvas;
