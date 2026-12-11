// @vitest-environment jsdom
import React, { StrictMode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act, cleanup } from '@testing-library/react';

const made = vi.hoisted(() => []);
vi.mock('socket.io-client', () => ({
  io: vi.fn((url, opts) => {
    const s = { url, opts, handlers: {}, disconnected: false, on(ev, fn) { this.handlers[ev] = fn; }, removeAllListeners() { this.handlers = {}; }, disconnect() { this.disconnected = true; } };
    made.push(s);
    return s;
  })
}));
const auth = vi.hoisted(() => ({ token: 't1' }));
vi.mock('./AuthContext', () => ({ useAuth: () => ({ token: auth.token }) }));

import { SocketProvider, useSocket } from './SocketContext';

let seen;
const Probe = () => {
  seen = useSocket();
  return null;
};
const mount = (strict) => render(strict ? <StrictMode><SocketProvider><Probe /></SocketProvider></StrictMode> : <SocketProvider><Probe /></SocketProvider>);

beforeEach(() => { vi.useFakeTimers(); made.length = 0; auth.token = 't1'; localStorage.setItem('collabo_token', 't1'); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('SocketProvider', () => {
  it('under StrictMode (double mount) opens exactly one connection, never a cut-off one', () => {
    mount(true);
    act(() => { vi.runAllTimers(); });
    expect(made).toHaveLength(1);
    expect(made[0].disconnected).toBe(false);
    expect(seen.socket).toBe(made[0]);
  });

  it('opens no connection when logged out, and passes the current token at handshake time', () => {
    auth.token = null;
    mount(false);
    act(() => { vi.runAllTimers(); });
    expect(made).toHaveLength(0);
    cleanup();

    auth.token = 't1';
    mount(false);
    act(() => { vi.runAllTimers(); });
    let sent;
    made[0].opts.auth((a) => { sent = a; });
    expect(sent).toEqual({ token: 't1' });
  });

  it('closes the connection on unmount, and one that was never opened is not left behind', () => {
    const { unmount } = mount(false);
    act(() => { vi.runAllTimers(); });
    unmount();
    expect(made[0].disconnected).toBe(true);

    made.length = 0;
    const second = mount(false);
    second.unmount(); // before the deferred connect fires
    act(() => { vi.runAllTimers(); });
    expect(made).toHaveLength(0);
  });

  it('stops retrying when the server refuses the token', () => {
    mount(false);
    act(() => { vi.runAllTimers(); });
    made[0].handlers.connect_error({ message: 'Authentication required' });
    expect(made[0].disconnected).toBe(true);
  });
});
