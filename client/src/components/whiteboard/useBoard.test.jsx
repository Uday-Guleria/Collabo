// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useBoard from './useBoard';

// A scripted stand-in for the Socket.IO client + server: records what the hook emits and
// lets each test decide how the "server" answers.
class FakeSocket {
  constructor() {
    this.handlers = {};
    this.connected = true;
    this.sent = [];
    this.serverElements = [];
  }
  on(ev, fn) { (this.handlers[ev] ||= new Set()).add(fn); }
  off(ev, fn) { this.handlers[ev]?.delete(fn); }
  trigger(ev, data) { [...(this.handlers[ev] || [])].forEach((fn) => fn(data)); }
  emit(ev, payload, ack) {
    this.sent.push({ ev, payload });
    if (ev === 'board:join') ack?.({ ok: true, elements: this.serverElements, version: 1 });
    else if (ev === 'board:ops') this.opsAck = ack;
  }
  disconnect() { this.connected = false; this.trigger('disconnect'); }
  reconnect() { this.connected = true; this.trigger('connect'); }
  opsSent() { return this.sent.filter((s) => s.ev === 'board:ops'); }
}

const rect = (id, x = 0) => ({ id, type: 'rectangle', x, y: 0, width: 10, height: 10 });
const setup = (serverElements = []) => {
  const socket = new FakeSocket();
  socket.serverElements = serverElements;
  const hook = renderHook(() => useBoard(socket, 'ws1'));
  return { socket, ...hook };
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('useBoard', () => {
  it('joins and loads the server snapshot', () => {
    const { result } = setup([rect('a')]);
    expect(result.current.status).toBe('live');
    expect(result.current.elements.map((e) => e.id)).toEqual(['a']);
  });

  it('applies local changes immediately and sends one operation', () => {
    const { result, socket } = setup();
    act(() => { result.current.commit([{ t: 'add', el: rect('n1') }]); });
    expect(result.current.elements).toHaveLength(1); // optimistic, before any ack
    expect(socket.opsSent()).toHaveLength(1);
    expect(socket.opsSent()[0].payload.ops[0]).toMatchObject({ t: 'add' });
  });

  it('applies teammates’ operations', () => {
    const { result, socket } = setup();
    act(() => socket.trigger('board:ops', { ops: [{ t: 'add', el: rect('remote') }], by: { name: 'Bob' } }));
    expect(result.current.elements.map((e) => e.id)).toEqual(['remote']);
    act(() => socket.trigger('board:ops', { ops: [{ t: 'del', id: 'remote' }] }));
    expect(result.current.elements).toHaveLength(0);
  });

  it('undo only reverses my own changes, never a teammate’s', () => {
    const { result, socket } = setup();
    act(() => { result.current.commit([{ t: 'add', el: rect('mine') }]); });
    act(() => socket.trigger('board:ops', { ops: [{ t: 'add', el: rect('theirs', 50) }] }));
    expect(result.current.elements).toHaveLength(2);
    act(() => result.current.undo());
    expect(result.current.elements.map((e) => e.id)).toEqual(['theirs']);
    act(() => result.current.redo());
    expect(result.current.elements.map((e) => e.id).sort()).toEqual(['mine', 'theirs']);
    // the undo itself was sent to the server as an operation
    expect(socket.opsSent().map((s) => s.payload.ops[0].t)).toEqual(['add', 'del', 'add']);
  });

  it('a drag is one undo step and one coalesced network batch', () => {
    const { result, socket } = setup([rect('a')]);
    const before = result.current.snapshot();
    act(() => {
      for (let x = 1; x <= 30; x++) result.current.live([{ t: 'upd', id: 'a', patch: { x } }]);
    });
    expect(result.current.elements[0].x).toBe(30); // smooth locally
    expect(socket.opsSent()).toHaveLength(0);
    act(() => { vi.advanceTimersByTime(60); });
    expect(socket.opsSent()).toHaveLength(1);
    expect(socket.opsSent()[0].payload.ops).toEqual([{ t: 'upd', id: 'a', patch: { x: 30 } }]);
    act(() => result.current.record(before, [{ t: 'upd', id: 'a', patch: { x: 30 } }]));
    act(() => result.current.undo());
    expect(result.current.elements[0].x).toBe(0);
  });

  it('keeps working offline and replays unsent changes after reconnect', () => {
    const { result, socket } = setup([rect('a')]);
    act(() => socket.disconnect());
    expect(result.current.status).toBe('offline');
    act(() => { result.current.commit([{ t: 'add', el: rect('offline-1', 20) }]); });
    expect(result.current.elements).toHaveLength(2); // still drawable
    expect(socket.opsSent()).toHaveLength(0);        // nothing sent while disconnected

    // meanwhile a teammate added something; the server's snapshot doesn't have our change yet
    socket.serverElements = [rect('a'), rect('theirs', 99)];
    act(() => socket.reconnect());
    expect(result.current.status).toBe('live');
    expect(result.current.elements.map((e) => e.id).sort()).toEqual(['a', 'offline-1', 'theirs']);
    expect(socket.opsSent()).toHaveLength(1); // our offline change is resent
    expect(socket.opsSent()[0].payload.ops[0].el.id).toBe('offline-1');
  });

  it('streams only new points of a freehand stroke as previews', () => {
    const { result, socket } = setup();
    const p = (x) => ({ x, y: x });
    act(() => result.current.preview({ id: 'd1', type: 'draw', color: '#fff', points: [p(1), p(2)] }, { force: true }));
    act(() => result.current.preview({ id: 'd1', type: 'draw', color: '#fff', points: [p(1), p(2), p(3)] }, { force: true }));
    const previews = socket.sent.filter((s) => s.ev === 'board:preview');
    expect(previews[0].payload.el.points).toHaveLength(2);
    expect(previews[0].payload.append).toBe(false);
    expect(previews[1].payload.el.points).toEqual([p(3)]);
    expect(previews[1].payload.append).toBe(true);
  });

  it('shows teammates’ in-progress strokes, then replaces them with the saved element', () => {
    const { result, socket } = setup();
    const stroke = (pts) => ({ id: 'd9', type: 'draw', points: pts });
    act(() => socket.trigger('board:preview', { socketId: 's2', el: stroke([{ x: 0, y: 0 }]), append: false }));
    act(() => socket.trigger('board:preview', { socketId: 's2', el: stroke([{ x: 1, y: 1 }]), append: true }));
    expect(result.current.previews.s2.points).toHaveLength(2);
    act(() => socket.trigger('board:ops', { ops: [{ t: 'add', el: { ...stroke([{ x: 0, y: 0 }, { x: 1, y: 1 }]) } }] }));
    expect(result.current.previews.s2).toBeUndefined();
    expect(result.current.elements).toHaveLength(1);
  });

  it('drops invalid elements locally before they reach the server', () => {
    const { result, socket } = setup();
    act(() => { result.current.commit([{ t: 'add', el: { id: 'x', type: 'script' } }]); });
    expect(result.current.elements).toHaveLength(0);
    expect(socket.opsSent()).toHaveLength(0);
  });
});
