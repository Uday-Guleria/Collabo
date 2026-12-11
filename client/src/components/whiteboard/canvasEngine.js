/**
 * Canvas math, hit-testing and drawing for the Collabo whiteboard.
 * Elements: draw | rectangle | circle | line | arrow | text | sticky (see shared/boardOps.js).
 */

import { getImage } from './imageStore';

export const FONT = "'DM Sans', 'Inter', system-ui, sans-serif";

export const screenToWorld = (sx, sy, pan, zoom) => ({ x: (sx - pan.x) / zoom, y: (sy - pan.y) / zoom });
export const worldToScreen = (wx, wy, pan, zoom) => ({ x: wx * zoom + pan.x, y: wy * zoom + pan.y });

export const distanceToSegment = (px, py, x1, y1, x2, y2) => {
  const l2 = (x2 - x1) ** 2 + (y2 - y1) ** 2;
  if (l2 === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * (x2 - x1)), py - (y1 + t * (y2 - y1)));
};

const endOf = (el) => ({
  x: el.endX !== undefined ? el.endX : el.x + (el.width || 0),
  y: el.endY !== undefined ? el.endY : el.y + (el.height || 0)
});

const textSize = (el) => {
  const fontSize = el.fontSize || 20;
  const lines = (el.text || '').split('\n');
  const longest = Math.max(1, ...lines.map((l) => l.length));
  return { w: Math.max(40, longest * fontSize * 0.58), h: lines.length * fontSize * 1.35 };
};

/** Axis-aligned bounds {x, y, w, h} in world coordinates. */
export const getBounds = (el) => {
  switch (el.type) {
    case 'draw': {
      const pts = el.points || [];
      if (!pts.length) return { x: 0, y: 0, w: 0, h: 0 };
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of pts) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
    }
    case 'line':
    case 'arrow': {
      const e = endOf(el);
      return { x: Math.min(el.x, e.x), y: Math.min(el.y, e.y), w: Math.abs(e.x - el.x), h: Math.abs(e.y - el.y) };
    }
    case 'text': {
      const s = textSize(el);
      return { x: el.x, y: el.y, w: el.width || s.w, h: el.height || s.h };
    }
    case 'sticky':
      return { x: el.x, y: el.y, w: el.width || 220, h: el.height || 180 };
    default:
      return {
        x: Math.min(el.x, el.x + (el.width || 0)),
        y: Math.min(el.y, el.y + (el.height || 0)),
        w: Math.abs(el.width || 0),
        h: Math.abs(el.height || 0)
      };
  }
};

export const boundsOfAll = (elements) => {
  if (!elements.length) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const el of elements) {
    const b = getBounds(el);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
};

/** The patch that moves `el` by (dx, dy). */
export const translatePatch = (el, dx, dy) => {
  if (el.type === 'draw') return { points: (el.points || []).map((p) => ({ x: p.x + dx, y: p.y + dy })) };
  if (el.type === 'line' || el.type === 'arrow') {
    const e = endOf(el);
    return { x: el.x + dx, y: el.y + dy, endX: e.x + dx, endY: e.y + dy };
  }
  return { x: el.x + dx, y: el.y + dy };
};

const RESIZABLE = ['rectangle', 'circle', 'sticky', 'image'];
export const isResizable = (el) => !!el && RESIZABLE.includes(el.type);
const HANDLE_PAD = 6;

/** Centre of the resize handle (just outside the bottom-right corner of the selection box). */
export const handlePoint = (el) => {
  const b = getBounds(el);
  return { x: b.x + b.w + HANDLE_PAD, y: b.y + b.h + HANDLE_PAD };
};

export const hitHandle = (el, x, y, zoom = 1) => {
  if (!isResizable(el)) return false;
  const h = handlePoint(el);
  return Math.hypot(x - h.x, y - h.y) <= 12 / zoom;
};

/** The patch that grows/shrinks `el` by dragging its corner by (dx, dy). Images keep their shape. */
export const resizePatch = (el, dx, dy) => {
  const b = getBounds(el);
  const min = el.type === 'sticky' ? { w: 120, h: 80 } : { w: 20, h: 20 };
  if (el.type === 'image') {
    const ratio = b.h / b.w || 1;
    const w = Math.max(40, b.w + dx);
    return { width: Math.round(w), height: Math.round(w * ratio) };
  }
  const width = Math.max(min.w, b.w + dx);
  const height = Math.max(min.h, b.h + dy);
  // Shapes may have been drawn "backwards" (negative size): store them normalised once resized.
  return el.type === 'sticky' ? { width, height } : { x: b.x, y: b.y, width, height };
};

export const hitTestElement = (x, y, el, tolerance = 8) => {
  if (!el) return false;
  switch (el.type) {
    case 'circle': {
      const rx = Math.abs(el.width) / 2;
      const ry = Math.abs(el.height) / 2;
      if (rx <= 0 || ry <= 0) return false;
      const cx = Math.min(el.x, el.x + el.width) + rx;
      const cy = Math.min(el.y, el.y + el.height) + ry;
      return ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
    }
    case 'line':
    case 'arrow': {
      const e = endOf(el);
      return distanceToSegment(x, y, el.x, el.y, e.x, e.y) <= tolerance;
    }
    case 'draw': {
      const pts = el.points || [];
      if (pts.length === 1) return Math.hypot(x - pts[0].x, y - pts[0].y) <= tolerance;
      for (let i = 0; i < pts.length - 1; i++) {
        if (distanceToSegment(x, y, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) <= tolerance) return true;
      }
      return false;
    }
    default: {
      const b = getBounds(el);
      return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
    }
  }
};

/** Topmost element under a point. */
export const pickElement = (elements, x, y, tolerance) => {
  for (let i = elements.length - 1; i >= 0; i--) {
    if (hitTestElement(x, y, elements[i], tolerance)) return elements[i];
  }
  return null;
};

export const drawArrow = (ctx, fromX, fromY, toX, toY, color, width) => {
  const head = 10 + width * 2;
  const angle = Math.atan2(toY - fromY, toX - fromX);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(fromX, fromY);
  ctx.lineTo(toX, toY);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(toX, toY);
  ctx.lineTo(toX - head * Math.cos(angle - Math.PI / 6), toY - head * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(toX - head * Math.cos(angle + Math.PI / 6), toY - head * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
};

const wrapText = (ctx, text, maxWidth) => {
  const out = [];
  for (const raw of text.split('\n')) {
    const words = raw.split(' ');
    let line = '';
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(test).width > maxWidth) {
        out.push(line);
        line = word;
      } else {
        line = test;
      }
    }
    out.push(line);
  }
  return out;
};

export const renderElement = (ctx, el, isSelected = false, accent = '#d85b40', zoom = 1) => {
  ctx.save();
  const stroke = el.strokeColor || el.color || '#ece9e3';
  const lineWidth = el.strokeWidth || 2;

  switch (el.type) {
    case 'draw': {
      const pts = el.points || [];
      if (!pts.length) break;
      ctx.strokeStyle = el.color || '#ece9e3';
      ctx.fillStyle = el.color || '#ece9e3';
      ctx.lineWidth = el.strokeWidth || el.width || 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (pts.length === 1) {
        ctx.beginPath();
        ctx.arc(pts[0].x, pts[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i].x + pts[i + 1].x) / 2;
        const my = (pts[i].y + pts[i + 1].y) / 2;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
      break;
    }
    case 'rectangle': {
      const b = getBounds(el);
      if (el.fillColor) {
        ctx.fillStyle = el.fillColor;
        ctx.fillRect(b.x, b.y, b.w, b.h);
      }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.lineJoin = 'round';
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      break;
    }
    case 'circle': {
      const rx = Math.abs(el.width) / 2;
      const ry = Math.abs(el.height) / 2;
      if (rx <= 0 || ry <= 0) break;
      const cx = Math.min(el.x, el.x + el.width) + rx;
      const cy = Math.min(el.y, el.y + el.height) + ry;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      if (el.fillColor) {
        ctx.fillStyle = el.fillColor;
        ctx.fill();
      }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
      break;
    }
    case 'line': {
      const e = endOf(el);
      ctx.strokeStyle = el.color || '#ece9e3';
      ctx.lineWidth = lineWidth;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(el.x, el.y);
      ctx.lineTo(e.x, e.y);
      ctx.stroke();
      break;
    }
    case 'arrow': {
      const e = endOf(el);
      drawArrow(ctx, el.x, el.y, e.x, e.y, el.color || '#ece9e3', el.strokeWidth || 3);
      break;
    }
    case 'text': {
      const size = el.fontSize || 20;
      ctx.font = `${size}px ${FONT}`;
      ctx.fillStyle = el.color || '#ece9e3';
      ctx.textBaseline = 'top';
      (el.text || '').split('\n').forEach((line, i) => ctx.fillText(line, el.x, el.y + i * size * 1.35));
      break;
    }
    case 'sticky': {
      const w = el.width || 220;
      const h = el.height || 180;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.beginPath();
      ctx.roundRect(el.x + 3, el.y + 5, w, h, 4);
      ctx.fill();
      ctx.fillStyle = el.color || '#f7e8a0';
      ctx.beginPath();
      ctx.roundRect(el.x, el.y, w, h, 4);
      ctx.fill();

      const pad = 16;
      ctx.font = `500 16px ${FONT}`;
      ctx.fillStyle = el.textColor || '#302e2b';
      ctx.textBaseline = 'top';
      const lines = wrapText(ctx, el.text || '', w - pad * 2);
      let y = el.y + pad;
      for (const line of lines) {
        if (y + 20 > el.y + h - pad + 4) break;
        ctx.fillText(line, el.x + pad, y);
        y += 22;
      }
      break;
    }
    case 'image': {
      const w = el.width || 300;
      const h = el.height || 200;
      const entry = getImage(el.assetId);
      if (entry.state === 'ready') {
        ctx.drawImage(entry.bitmap, el.x, el.y, w, h);
      } else {
        ctx.fillStyle = '#2b2e28';
        ctx.fillRect(el.x, el.y, w, h);
        ctx.fillStyle = '#b9b9ad';
        ctx.font = `14px ${FONT}`;
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'center';
        ctx.fillText(entry.state === 'loading' ? 'Loading image…' : 'Image unavailable', el.x + w / 2, el.y + h / 2);
      }
      ctx.strokeStyle = '#3c4037';
      ctx.lineWidth = 1;
      ctx.strokeRect(el.x, el.y, w, h);
      break;
    }
    default:
      break;
  }

  if (isSelected) {
    const b = getBounds(el);
    const pad = 6;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2);
    if (isResizable(el)) {
      const h = handlePoint(el);
      const size = 10 / zoom;
      ctx.setLineDash([]);
      ctx.fillStyle = accent;
      ctx.fillRect(h.x - size / 2, h.y - size / 2, size, size);
    }
  }
  ctx.restore();
};
