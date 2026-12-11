// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getBounds, handlePoint, hitHandle, isResizable, resizePatch, translatePatch, pickElement } from './canvasEngine';
import { getImage, whenLoaded, clearImageCache, setImageContext } from './imageStore';

describe('resize', () => {
  const rect = { id: 'r', type: 'rectangle', x: 100, y: 100, width: 200, height: 100 };
  it('only boxes can be resized', () => {
    expect(['rectangle', 'circle', 'sticky', 'image'].every((type) => isResizable({ type }))).toBe(true);
    expect(['draw', 'line', 'arrow', 'text'].some((type) => isResizable({ type }))).toBe(false);
  });
  it('grabs the handle at the bottom-right of the selection, not elsewhere', () => {
    const h = handlePoint(rect);
    expect(hitHandle(rect, h.x, h.y, 1)).toBe(true);
    expect(hitHandle(rect, 100, 100, 1)).toBe(false);
    expect(hitHandle({ type: 'draw', points: [] }, 0, 0, 1)).toBe(false);
    expect(hitHandle(rect, h.x + 15, h.y, 1)).toBe(false);
    expect(hitHandle(rect, h.x + 15, h.y, 0.5)).toBe(true); // easier to grab when zoomed out
  });
  it('rectangles grow freely, and shapes drawn backwards are normalised', () => {
    expect(resizePatch(rect, 50, 20)).toEqual({ x: 100, y: 100, width: 250, height: 120 });
    expect(resizePatch(rect, -500, -500)).toEqual({ x: 100, y: 100, width: 20, height: 20 });
    expect(resizePatch({ ...rect, width: -200, height: -100 }, 10, 10)).toEqual({ x: -100, y: 0, width: 210, height: 110 });
  });
  it('images keep their proportions and never collapse', () => {
    const img = { id: 'i', type: 'image', x: 0, y: 0, width: 300, height: 150, assetId: 'a' };
    expect(resizePatch(img, 100, 9999)).toEqual({ width: 400, height: 200 });
    expect(resizePatch(img, -9999, 0).width).toBe(40);
  });
  it('sticky notes have a sensible minimum size', () => {
    expect(resizePatch({ type: 'sticky', x: 0, y: 0, width: 220, height: 180 }, -500, -500)).toEqual({ width: 120, height: 80 });
  });
});

describe('images in the engine', () => {
  const img = { id: 'i', type: 'image', x: 10, y: 20, width: 300, height: 200, assetId: 'a' };
  it('have bounds, can be picked and moved like other elements', () => {
    expect(getBounds(img)).toEqual({ x: 10, y: 20, w: 300, h: 200 });
    expect(pickElement([img], 100, 100)).toBe(img);
    expect(pickElement([img], 500, 500)).toBeNull();
    expect(translatePatch(img, 5, 5)).toEqual({ x: 15, y: 25 });
  });
});

describe('imageStore', () => {
  beforeEach(() => {
    clearImageCache();
    localStorage.setItem('collabo_token', 'tok');
    globalThis.createImageBitmap = vi.fn(async () => ({ width: 1, height: 1 }));
  });

  it('fetches with the login token once, decodes, and notifies when ready', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(['x']) });
    const onChange = vi.fn();
    setImageContext({ workspaceId: 'ws1', onChange });
    const first = getImage('a1');
    expect(first.state).toBe('loading');
    getImage('a1'); // asking again must not refetch
    await whenLoaded(['a1']);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(globalThis.fetch).toHaveBeenCalledWith('/api/workspaces/ws1/assets/a1', { headers: { Authorization: 'Bearer tok' } });
    expect(getImage('a1').state).toBe('ready');
    expect(onChange).toHaveBeenCalled();
  });

  it('marks failures instead of throwing, and retries only after a pause', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, status: 403 });
    setImageContext({ workspaceId: 'ws1', onChange: () => {} });
    getImage('bad');
    await whenLoaded(['bad']);
    expect(getImage('bad').state).toBe('error');
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 20000);
    getImage('bad');
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
