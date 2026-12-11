// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../services/api', () => ({ default: api }));
import useChat from './useChat';

class FakeSocket {
  constructor() { this.handlers = {}; this.connected = true; this.sent = []; this.ackWith = (m) => ({ ok: true, message: m }); }
  on(ev, fn) { (this.handlers[ev] ||= new Set()).add(fn); }
  off(ev, fn) { this.handlers[ev]?.delete(fn); }
  trigger(ev, data) { return Promise.all([...(this.handlers[ev] || [])].map((fn) => fn(data))); }
  emit(ev, payload, ack) {
    this.sent.push({ ev, payload });
    if (ev === 'chat:send' && ack) {
      const server = { _id: `s${String(this.sent.length).padStart(3, '0')}z`, workspace: 'ws1', sender: { _id: 'me', name: 'Me' }, text: payload.text, clientId: payload.clientId, createdAt: new Date().toISOString() };
      ack(this.ackWith(server));
    }
  }
  ofType(ev) { return this.sent.filter((s) => s.ev === ev); }
}

const ME = { _id: 'me', name: 'Me' };
const bobSays = (id, text) => ({ _id: id, workspace: 'ws1', sender: { _id: 'bob', name: 'Bob' }, text, createdAt: new Date().toISOString() });

const setup = async ({ history = [], unread = 0, reading = false, hasMore = false } = {}) => {
  api.get.mockReset().mockResolvedValue({ messages: history, hasMore, unread });
  const socket = new FakeSocket();
  const hook = renderHook(({ reading: r }) => useChat(socket, 'ws1', { me: ME, reading: r }), { initialProps: { reading } });
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  return { socket, ...hook };
};

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => vi.useRealTimers());

describe('useChat', () => {
  it('loads recent history and the unread count', async () => {
    const { result } = await setup({ history: [bobSays('a1', 'hi'), bobSays('a2', 'there')], unread: 2, hasMore: true });
    expect(result.current.messages.map((m) => m.text)).toEqual(['hi', 'there']);
    expect(result.current.unread).toBe(2);
    expect(result.current.hasMore).toBe(true);
  });

  it('appends live messages, ignores duplicates, and counts unread only while the chat is not on screen', async () => {
    const { result, socket } = await setup();
    await act(async () => { await socket.trigger('chat:message', { message: bobSays('m1', 'one') }); });
    await act(async () => { await socket.trigger('chat:message', { message: bobSays('m1', 'one') }); });
    expect(result.current.messages).toHaveLength(1);
    expect(result.current.unread).toBe(1);
  });

  it('marks messages read (once, debounced) when the chat is on screen', async () => {
    const { result, socket, rerender } = await setup({ history: [bobSays('a1', 'hi')], unread: 1 });
    expect(result.current.unread).toBe(1);
    rerender({ reading: true });
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    expect(socket.ofType('chat:read')).toEqual([{ ev: 'chat:read', payload: { workspaceId: 'ws1', upTo: 'a1' } }]);
    expect(result.current.unread).toBe(0);
    await act(async () => { await socket.trigger('chat:message', { message: bobSays('a2', 'again') }); });
    expect(result.current.unread).toBe(0); // arrives while reading
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    expect(socket.ofType('chat:read').at(-1).payload.upTo).toBe('a2');
  });

  it('sends optimistically, then swaps in the server copy without duplicating', async () => {
    const { result, socket } = await setup();
    socket.ackWith = null;
    const realEmit = socket.emit.bind(socket);
    let ackFn;
    socket.emit = (ev, payload, ack) => { if (ev === 'chat:send') { socket.sent.push({ ev, payload }); ackFn = ack; } else realEmit(ev, payload, ack); };
    act(() => { result.current.send('  hello  '); });
    expect(result.current.messages).toHaveLength(1);
    expect(result.current.messages[0]).toMatchObject({ text: 'hello', pending: true });
    const { clientId } = socket.ofType('chat:send')[0].payload;
    act(() => ackFn({ ok: true, message: { _id: 'srv1', workspace: 'ws1', sender: ME, text: 'hello', clientId, createdAt: new Date().toISOString() } }));
    expect(result.current.messages).toHaveLength(1);
    expect(result.current.messages[0]).toMatchObject({ _id: 'srv1' });
    expect(result.current.messages[0].pending).toBeUndefined();
  });

  it('ignores empty messages', async () => {
    const { result, socket } = await setup();
    let ok;
    act(() => { ok = result.current.send('   '); });
    expect(ok).toBe(false);
    expect(socket.ofType('chat:send')).toHaveLength(0);
  });

  it('shows a failed message with the reason and lets you retry it', async () => {
    const { result, socket } = await setup();
    socket.ackWith = () => ({ ok: false, error: 'You’re sending messages too fast' });
    act(() => { result.current.send('hi'); });
    expect(result.current.messages[0]).toMatchObject({ failed: true, error: expect.stringMatching(/too fast/) });
    socket.ackWith = (m) => ({ ok: true, message: m });
    act(() => { result.current.retry(result.current.messages[0].clientId); });
    expect(result.current.messages).toHaveLength(1);
    expect(result.current.messages[0].failed).toBeUndefined();
    expect(socket.ofType('chat:send')[1].payload.clientId).toBe(socket.ofType('chat:send')[0].payload.clientId);
  });

  it('queues while offline, then catches up and resends after reconnecting', async () => {
    const { result, socket } = await setup({ history: [bobSays('a1', 'hi')] });
    socket.connected = false;
    act(() => { result.current.send('typed offline'); });
    expect(socket.ofType('chat:send')).toHaveLength(0);
    expect(result.current.messages.at(-1)).toMatchObject({ pending: true });

    api.get.mockResolvedValue({ messages: [bobSays('a2', 'missed while away')], hasMore: false, unread: 1 });
    socket.connected = true;
    await act(async () => { await socket.trigger('connect'); });
    expect(api.get).toHaveBeenLastCalledWith('/workspaces/ws1/chat?after=a1');
    expect(socket.ofType('chat:send')).toHaveLength(1);
    const texts = result.current.messages.map((m) => m.text);
    expect(texts[0]).toBe('hi');
    expect(texts).toContain('missed while away');
    expect(texts.filter((t) => t === 'typed offline')).toHaveLength(1);
    expect(result.current.unread).toBe(1);
  });

  it('shows who is typing and forgets them after a few seconds or when their message lands', async () => {
    const { result, socket } = await setup();
    await act(async () => { await socket.trigger('chat:typing', { workspaceId: 'ws1', user: { _id: 'bob', name: 'Bob' }, typing: true }); });
    expect(result.current.typingNames).toEqual(['Bob']);
    await act(async () => { await vi.advanceTimersByTimeAsync(4500); });
    expect(result.current.typingNames).toEqual([]);
    await act(async () => { await socket.trigger('chat:typing', { workspaceId: 'ws1', user: { _id: 'bob', name: 'Bob' }, typing: true }); });
    await act(async () => { await socket.trigger('chat:message', { message: bobSays('m9', 'done') }); });
    expect(result.current.typingNames).toEqual([]);
    await act(async () => { await socket.trigger('chat:typing', { workspaceId: 'ws1', user: ME, typing: true }); });
    expect(result.current.typingNames).toEqual([]); // never shows yourself
  });

  it('throttles my own typing signal and sends a stop', async () => {
    const { result, socket } = await setup();
    act(() => { for (let i = 0; i < 10; i++) result.current.notifyTyping(); });
    expect(socket.ofType('chat:typing')).toHaveLength(1);
    act(() => result.current.stopTyping());
    expect(socket.ofType('chat:typing').at(-1).payload.typing).toBe(false);
  });

  it('loads older pages in front of the existing ones', async () => {
    const { result } = await setup({ history: [bobSays('b3', 'three')], hasMore: true });
    api.get.mockResolvedValue({ messages: [bobSays('b1', 'one'), bobSays('b2', 'two')], hasMore: false });
    await act(async () => { await result.current.loadOlder(); });
    expect(api.get).toHaveBeenLastCalledWith('/workspaces/ws1/chat?before=b3');
    expect(result.current.messages.map((m) => m.text)).toEqual(['one', 'two', 'three']);
    expect(result.current.hasMore).toBe(false);
  });

  it('recomputes unread when you read on another device', async () => {
    const { result, socket } = await setup({ history: [bobSays('a1', 'x'), bobSays('a2', 'y'), bobSays('a3', 'z')], unread: 3 });
    await act(async () => { await socket.trigger('chat:read-sync', { workspaceId: 'ws1', upTo: 'a2' }); });
    expect(result.current.unread).toBe(1);
  });
});
