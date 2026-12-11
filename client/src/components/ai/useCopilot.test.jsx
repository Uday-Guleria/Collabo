// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../services/api', () => ({ default: api }));
import useCopilot from './useCopilot';

class FakeSocket {
  constructor() { this.handlers = {}; }
  on(ev, fn) { (this.handlers[ev] ||= new Set()).add(fn); }
  off(ev, fn) { this.handlers[ev]?.delete(fn); }
  trigger(ev, data) { [...(this.handlers[ev] || [])].forEach((f) => f(data)); }
}
const msg = (id, role, content, extra = {}) => ({ _id: id, role, content, ...extra });

const setup = async (history = []) => {
  api.get.mockReset().mockImplementation(async (url) =>
    url.endsWith('/status')
      ? { success: true, text: { provider: 'builtin' }, image: { enabled: true, provider: 'pollinations' } }
      : { success: true, messages: history }
  );
  const socket = new FakeSocket();
  const hook = renderHook(() => useCopilot(socket, 'ws1'));
  await waitFor(() => expect(hook.result.current.status).not.toBeNull());
  return { socket, ...hook };
};

beforeEach(() => api.post.mockReset());

describe('useCopilot', () => {
  it('loads the conversation and what the server can do', async () => {
    const { result } = await setup([msg('1', 'user', 'hi'), msg('2', 'assistant', 'hello')]);
    expect(result.current.messages).toHaveLength(2);
    expect(result.current.status.image.enabled).toBe(true);
  });

  it('asks optimistically, then swaps in the saved messages', async () => {
    const { result } = await setup();
    let resolve;
    api.post.mockReturnValue(new Promise((r) => (resolve = r)));
    let pending;
    act(() => { pending = result.current.ask('Summarize', 'ask'); });
    expect(result.current.busy).toBe('ask');
    expect(result.current.messages).toEqual([expect.objectContaining({ role: 'user', content: 'Summarize' })]);
    await act(async () => {
      resolve({ userMessage: msg('u1', 'user', 'Summarize'), assistantMessage: msg('a1', 'assistant', 'Summary') });
      await pending;
    });
    expect(result.current.busy).toBeNull();
    expect(result.current.messages.map((m) => m._id)).toEqual(['u1', 'a1']);
    expect(api.post).toHaveBeenCalledWith('/workspaces/ws1/ai/chat', { prompt: 'Summarize', mode: 'ask' });
  });

  it('shows the real error and removes the optimistic message when the AI fails (no made-up answer)', async () => {
    const { result } = await setup();
    api.post.mockRejectedValueOnce(new Error('You’re asking for answers too quickly. Try again in 20s.'));
    await act(async () => { await result.current.ask('hi'); });
    expect(result.current.messages).toEqual([]);
    expect(result.current.error).toMatch(/too quickly/);
    act(() => result.current.clearError());
    expect(result.current.error).toBe('');
  });

  it('ignores a second request while one is running', async () => {
    const { result } = await setup();
    let finish;
    api.post.mockReturnValue(new Promise((r) => (finish = r)));
    let first;
    act(() => { first = result.current.ask('one'); });
    let second;
    await act(async () => { second = await result.current.ask('two'); });
    expect(second).toBeNull();
    expect(api.post).toHaveBeenCalledTimes(1);
    await act(async () => { finish({ userMessage: msg('u1', 'user', 'one'), assistantMessage: msg('a1', 'assistant', 'ok') }); await first; });
  });

  it('generates images with the chosen shape', async () => {
    const { result } = await setup();
    api.post.mockResolvedValue({
      userMessage: msg('u1', 'user', 'a fox', { metadata: { kind: 'image-request' } }),
      assistantMessage: msg('a1', 'assistant', 'a fox', { metadata: { kind: 'image', assetId: 'x', width: 10, height: 10 } })
    });
    await act(async () => { await result.current.makeImage('a fox', 'landscape'); });
    expect(api.post).toHaveBeenCalledWith('/workspaces/ws1/ai/image', { prompt: 'a fox', aspect: 'landscape' });
    expect(result.current.messages.at(-1).metadata.kind).toBe('image');
  });

  it('receives teammates’ answers live without duplicating your own', async () => {
    const { result, socket } = await setup();
    const theirs = [msg('t1', 'user', 'their question'), msg('t2', 'assistant', 'their answer')];
    act(() => socket.trigger('ai:messages', { workspaceId: 'ws1', messages: theirs }));
    expect(result.current.messages.map((m) => m._id)).toEqual(['t1', 't2']);
    act(() => socket.trigger('ai:messages', { workspaceId: 'ws1', messages: theirs }));
    expect(result.current.messages).toHaveLength(2);

    api.post.mockResolvedValue({ userMessage: msg('u9', 'user', 'mine'), assistantMessage: msg('a9', 'assistant', 'reply') });
    act(() => socket.trigger('ai:messages', { workspaceId: 'ws1', messages: [msg('u9', 'user', 'mine'), msg('a9', 'assistant', 'reply')] })); // push arrives first
    await act(async () => { await result.current.ask('mine'); });
    expect(result.current.messages.filter((m) => m._id === 'u9')).toHaveLength(1);
    expect(result.current.messages.filter((m) => m._id === 'a9')).toHaveLength(1);

    act(() => socket.trigger('ai:messages', { workspaceId: 'other', messages: [msg('z', 'user', 'elsewhere')] }));
    expect(result.current.messages.some((m) => m._id === 'z')).toBe(false);
    act(() => socket.trigger('ai:cleared', { workspaceId: 'ws1' }));
    expect(result.current.messages).toEqual([]);
  });

  it('clearing reports a refusal instead of pretending it worked', async () => {
    const { result } = await setup([msg('1', 'user', 'hi')]);
    api.post.mockRejectedValueOnce(new Error('Only an owner or admin can clear the co-pilot history'));
    let ok;
    await act(async () => { ok = await result.current.clear(); });
    expect(ok).toBe(false);
    expect(result.current.messages).toHaveLength(1);
    expect(result.current.error).toMatch(/owner or admin/);
  });
});
