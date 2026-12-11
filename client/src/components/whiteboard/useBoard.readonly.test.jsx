// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useBoard from './useBoard';

class FakeSocket {
  constructor() { this.handlers = {}; this.connected = true; this.sent = []; }
  on(ev, fn) { (this.handlers[ev] ||= new Set()).add(fn); }
  off(ev, fn) { this.handlers[ev]?.delete(fn); }
  trigger(ev, data) { [...(this.handlers[ev] || [])].forEach((fn) => fn(data)); }
  emit(ev, payload, ack) {
    this.sent.push({ ev, payload });
    if (ev === 'board:join') ack?.({ ok: true, elements: [{ id: 'a', type: 'rectangle', x: 0, y: 0, width: 10, height: 10 }], version: 1 });
  }
}
const rect = (id) => ({ id, type: 'rectangle', x: 0, y: 0, width: 10, height: 10 });

describe('useBoard when an owner makes the board view-only', () => {
  it('members can still see changes from others, but nothing they do is applied or sent', () => {
    const socket = new FakeSocket();
    const { result, rerender } = renderHook(({ ro }) => useBoard(socket, 'ws1', { readOnly: ro }), { initialProps: { ro: true } });
    expect(result.current.status).toBe('live');
    let ok;
    act(() => { ok = result.current.commit([{ t: 'add', el: rect('mine') }]); });
    expect(ok).toBe(false);
    act(() => result.current.live([{ t: 'upd', id: 'a', patch: { x: 50 } }], { final: true }));
    act(() => result.current.undo());
    expect(result.current.elements.map((e) => e.id)).toEqual(['a']);
    expect(result.current.elements[0].x).toBe(0);
    expect(socket.sent.filter((s) => s.ev === 'board:ops')).toHaveLength(0);
    expect(result.current.canUndo).toBe(false);

    act(() => socket.trigger('board:ops', { ops: [{ t: 'add', el: rect('theirs') }] }));
    expect(result.current.elements.map((e) => e.id)).toEqual(['a', 'theirs']); // the owner's edits still appear

    rerender({ ro: false }); // unlocked while the page is open
    act(() => { result.current.commit([{ t: 'add', el: rect('mine') }]); });
    expect(socket.sent.filter((s) => s.ev === 'board:ops')).toHaveLength(1);
  });
});
