// @vitest-environment jsdom
// Smoke test: the real Workspace shell renders with all of its pieces wired together
// (board, chat, huddle, co-pilot) and the rail tabs and chat flow work.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const ME = { _id: 'me', name: 'Alex Rivera', email: 'alex@x.dev', color: '#7e9669' };
const NEW = { _id: 'new1', name: 'Nina Newcomer', color: '#c9a' };
const scenario = vi.hoisted(() => ({ role: 'owner', extraMember: false, settings: {} }));
const BOB = { _id: 'bob', name: 'Bob Stone', color: '#abc' };

const sockets = vi.hoisted(() => ({ current: null }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: ME, token: 't', login: vi.fn() }) }));
vi.mock('../context/SocketContext', () => ({
  useSocket: () => ({ socket: sockets.current, isConnected: !!sockets.current?.connected })
}));

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }));
vi.mock('../services/api', () => ({ default: api }));
vi.mock('livekit-client', () => ({
  Room: class { on() { return this; } },
  RoomEvent: {}, Track: { Source: {}, Kind: {} }, DisconnectReason: {}
}));

const huddleStub = vi.hoisted(() => ({ value: null }));
vi.mock('../components/huddle/useHuddle', async () => {
  const actual = await vi.importActual('../components/huddle/useHuddle');
  // Always runs the real hook; a test can override fields (e.g. pretend we're in the call).
  return { default: (id) => ({ ...actual.default(id), ...(huddleStub.value || {}) }) };
});

import Workspace from './Workspace';

class FakeSocket {
  constructor() { this.handlers = {}; this.connected = true; this.sent = []; }
  on(ev, fn) { (this.handlers[ev] ||= new Set()).add(fn); return this; }
  off(ev, fn) { this.handlers[ev]?.delete(fn); return this; }
  trigger(ev, data) { [...(this.handlers[ev] || [])].forEach((fn) => fn(data)); }
  emit(ev, payload, ack) {
    this.sent.push({ ev, payload });
    if (ev === 'board:join') ack?.({ ok: true, elements: [{ id: 'n1', type: 'sticky', x: 10, y: 10, width: 220, height: 180, text: 'hello board' }], version: 1 });
    if (ev === 'chat:send') ack?.({ ok: true, message: { _id: 'srv1', workspace: 'ws1', sender: ME, text: payload.text, clientId: payload.clientId, createdAt: new Date().toISOString() } });
  }
  ofType(ev) { return this.sent.filter((s) => s.ev === ev); }
}

const history = [{ _id: 'h1', workspace: 'ws1', sender: BOB, text: 'welcome to the board', createdAt: new Date().toISOString() }];

const renderShell = () =>
  render(
    <MemoryRouter initialEntries={['/workspace/ws1']}>
      <Routes>
        <Route path="/workspace/:id" element={<Workspace />} />
        <Route path="/dashboard" element={<p>dashboard</p>} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  huddleStub.value = null;
  scenario.role = 'owner';
  scenario.extraMember = false;
  scenario.settings = {};
  sockets.current = new FakeSocket();
  window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener() {}, removeEventListener() {} });
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  HTMLCanvasElement.prototype.getContext = () =>
    new Proxy({}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 10 }) : () => {}), set: () => true });
  Element.prototype.scrollTo = vi.fn();

  api.__base = async (url) => {
    if (url === '/workspaces/ws1') return { success: true, workspace: { _id: 'ws1', name: 'Project Orion', inviteCode: 'ABC123', owner: ME, settings: scenario.settings }, members: [{ _id: 'm1', role: scenario.role, user: ME }, { _id: 'm2', role: 'member', user: BOB }, ...(scenario.extraMember ? [{ _id: 'm3', role: 'member', user: NEW }] : [])] };
    if (url === '/workspaces') return { success: true, workspaces: [{ _id: 'ws1', name: 'Project Orion' }, { _id: 'ws2', name: 'Side project' }] };
    if (url.endsWith('/ai/messages')) return { success: true, messages: [] };
    if (url.endsWith('/ai/status')) return { success: true, text: { provider: 'gemini', model: 'gemini-3.7-flash' }, image: { enabled: true, provider: 'pollinations' } };
    if (url === '/chat/unread') return { success: true, counts: { ws2: 3 } };
    if (url.startsWith('/workspaces/ws1/chat')) return { success: true, messages: history, hasMore: false, unread: 1 };
    if (url === '/workspaces/ws1/huddle') return { success: true, enabled: true, participants: [] };
    return { success: true };
  };
  api.get.mockReset().mockImplementation(api.__base);
  api.delete.mockReset().mockResolvedValue({ success: true });
  api.put.mockReset().mockResolvedValue({ success: true });
  api.post.mockReset().mockResolvedValue({ success: true });
});
afterEach(cleanup);
const openPeople = () => fireEvent.click(within(screen.getByRole('tablist')).getByRole('tab', { name: /people/i }));

describe('Workspace shell', () => {
  it('renders with the board, chat history and sidebar badges', async () => {
    renderShell();
    expect(await screen.findByText('welcome to the board')).toBeTruthy();
    expect(screen.getByRole('img', { name: /collaborative whiteboard/i })).toBeTruthy();
    expect(screen.getByRole('toolbar', { name: /whiteboard tools/i })).toBeTruthy();
    await waitFor(() => expect(screen.getByLabelText('3 unread messages')).toBeTruthy()); // other board's badge
    expect(sockets.current.ofType('board:join')[0].payload).toEqual({ workspaceId: 'ws1' });
    expect(sockets.current.ofType('workspace:join')[0].payload).toEqual({ workspaceId: 'ws1' });
  });

  it('opens on the chat tab, marks messages read, and sends a message', async () => {
    renderShell();
    await screen.findByText('welcome to the board');
    await waitFor(() => expect(sockets.current.ofType('chat:read')).toHaveLength(1), { timeout: 2000 });
    expect(sockets.current.ofType('chat:read')[0].payload.upTo).toBe('h1');

    const box = screen.getByLabelText('Message the team');
    fireEvent.change(box, { target: { value: 'looks great' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect((await screen.findAllByText('looks great')).length).toBeGreaterThan(0);
    expect(sockets.current.ofType('chat:send')[0].payload.text).toBe('looks great');
  });

  it('badges the chat button while another tab is open, and a live message raises it', async () => {
    renderShell();
    await screen.findByText('welcome to the board');
    const tabs = screen.getByRole('tablist');
    fireEvent.click(within(tabs).getByRole('tab', { name: /co-pilot/i }));
    await waitFor(() => expect(screen.queryByLabelText('Message the team')).toBeNull());

    sockets.current.trigger('chat:message', {
      message: { _id: 'h2', workspace: 'ws1', sender: BOB, text: 'new while away', createdAt: new Date().toISOString() }
    });
    await waitFor(() => expect(screen.getAllByLabelText(/Chat, \d+ unread/).length).toBeGreaterThan(0));
    expect(document.title).toMatch(/^\(\d+\) Collabo/);

    fireEvent.click(within(tabs).getByRole('tab', { name: /^chat/i }));
    expect(await screen.findByText('new while away')).toBeTruthy();
    await waitFor(() => expect(document.title).toBe('Collabo'), { timeout: 2000 });
  });

  it('co-pilot: drafts sticky notes and puts them on the shared board as one undoable change', async () => {
    api.post.mockImplementation(async (url, body) => {
      if (url === '/workspaces/ws1/ai/chat') {
        return {
          success: true,
          userMessage: { _id: 'u1', role: 'user', content: body.prompt },
          assistantMessage: { _id: 'a1', role: 'assistant', content: 'drafted', metadata: { kind: 'notes', provider: 'gemini', notes: ['Idea A', 'Idea B', 'Idea C'] } }
        };
      }
      return { success: true };
    });
    renderShell();
    await screen.findByText('welcome to the board');
    fireEvent.click(within(screen.getByRole('tablist')).getByRole('tab', { name: /co-pilot/i }));
    expect(await screen.findByText(/gemini-3.7-flash/)).toBeTruthy();
    expect(screen.getByText(/Board context on/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Sticky notes' }));
    fireEvent.change(screen.getByLabelText('Ask co-pilot'), { target: { value: 'launch ideas' } });
    fireEvent.click(screen.getByLabelText('Send to co-pilot'));
    expect(api.post).toHaveBeenCalledWith('/workspaces/ws1/ai/chat', { prompt: 'launch ideas', mode: 'notes' });

    fireEvent.click(await screen.findByText('Add 3 notes to board'));
    const ops = sockets.current.ofType('board:ops').flatMap((s) => s.payload.ops);
    const added = ops.filter((o) => o.t === 'add' && o.el.type === 'sticky' && /^Idea /.test(o.el.text));
    expect(added.map((o) => o.el.text)).toEqual(['Idea A', 'Idea B', 'Idea C']);
    expect(sockets.current.ofType('board:ops').filter((s) => s.payload.ops.some((o) => /^Idea /.test(o.el?.text || ''))).length).toBe(1); // one batch = one undo step
  });

  it('the huddle bar has no join step: mic and camera are always there, red while off', async () => {
    renderShell();
    const mic = await screen.findByRole('button', { name: 'Microphone' });
    const cam = screen.getByRole('button', { name: 'Camera' });
    expect(screen.queryByRole('button', { name: /join huddle/i })).toBeNull();
    expect(mic.getAttribute('aria-pressed')).toBe('false');
    expect(mic.className).toMatch(/bg-\[#7a2e22\]/); // off = red, like Meet
    expect(cam.className).toMatch(/bg-\[#7a2e22\]/); // the camera too, not just the mic
  });

  it('a new member shows up for people already on the board, with no refresh', async () => {
    renderShell();
    await screen.findByText('welcome to the board');
    openPeople();
    expect(await screen.findByText(/IN THIS BOARD · 2/)).toBeTruthy();
    expect(screen.queryByText('Nina Newcomer')).toBeNull();

    scenario.extraMember = true; // the server now knows about her
    sockets.current.trigger('workspace:members-changed', { workspaceId: 'ws1', reason: 'joined' });
    expect(await screen.findByText(/IN THIS BOARD · 3/)).toBeTruthy();
    expect(screen.getByText('Nina Newcomer')).toBeTruthy();
    // the tab badge counts them too
    expect(within(screen.getByRole('tablist')).getByRole('tab', { name: /people/i }).textContent).toMatch(/3/);
  });

  it('people show as online only when they actually are', async () => {
    renderShell();
    await screen.findByText('welcome to the board');
    openPeople();
    await screen.findByText(/IN THIS BOARD/);
    const row = (name) => screen.getByText(name).closest('li');
    expect(within(row('Bob Stone')).getByText('Offline')).toBeTruthy();
    sockets.current.trigger('workspace:online-users', { users: [{ _id: 'bob' }, { _id: 'me' }] });
    expect(await within(row('Bob Stone')).findByText('Online')).toBeTruthy();
  });

  it('copies the invite CODE (not a link) when you press Copy code, and the link only on request', async () => {
    const copied = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn(async (t) => { copied.push(t); }) } });
    renderShell();
    await screen.findByText('welcome to the board');
    openPeople();
    fireEvent.click(await screen.findByText('Invite someone'));
    expect(await screen.findByText('ABC123')).toBeTruthy(); // the code is shown
    fireEvent.click(screen.getByRole('button', { name: /copy code/i }));
    await waitFor(() => expect(copied).toEqual(['ABC123']));
    expect(await screen.findByText('Invite code copied')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /copy link instead/i }));
    await waitFor(() => expect(copied[1]).toMatch(/\/dashboard\?join=ABC123$/));
  });

  it('falls back to a temporary text box when the clipboard API is unavailable', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    let selected = '';
    document.execCommand = vi.fn(() => { selected = document.querySelector('textarea[readonly]')?.value; return true; });
    renderShell();
    await screen.findByText('welcome to the board');
    openPeople();
    fireEvent.click(await screen.findByText('Invite someone'));
    fireEvent.click(await screen.findByRole('button', { name: /copy code/i }));
    await waitFor(() => expect(selected).toBe('ABC123'));
  });

  it('owner turns off member editing: the change is sent, and a member sees the board go view-only at once', async () => {
    renderShell();
    await screen.findByText('welcome to the board');
    openPeople();
    fireEvent.click(await screen.findByRole('switch', { name: 'Members can edit the board' }));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/workspaces/ws1', { settings: { membersCanEditBoard: false } }));
    expect(screen.getByRole('toolbar', { name: 'Whiteboard tools' })).toBeTruthy(); // owners are never locked out
    cleanup();

    scenario.role = 'member';
    renderShell();
    await screen.findByText('welcome to the board');
    expect(screen.getByRole('toolbar', { name: 'Whiteboard tools' })).toBeTruthy();
    sockets.current.trigger('workspace:updated', { workspaceId: 'ws1', settings: { membersCanEditBoard: false, membersCanSpeak: true, membersCanUseCamera: true } });
    await waitFor(() => expect(screen.queryByRole('toolbar', { name: 'Whiteboard tools' })).toBeNull());
    expect(screen.getByText(/View only/)).toBeTruthy();
    sockets.current.trigger('workspace:updated', { workspaceId: 'ws1', settings: { membersCanEditBoard: true } });
    await waitFor(() => expect(screen.getByRole('toolbar', { name: 'Whiteboard tools' })).toBeTruthy());
  });

  it('members get their mic and camera greyed out when an owner turns them off', async () => {
    scenario.role = 'member';
    renderShell();
    await screen.findByText('welcome to the board');
    expect(screen.getByRole('button', { name: 'Microphone' }).disabled).toBe(false);
    sockets.current.trigger('workspace:updated', { workspaceId: 'ws1', settings: { membersCanSpeak: false } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Microphone' }).disabled).toBe(true));
    expect(screen.getByRole('button', { name: 'Camera' }).disabled).toBe(false);
  });

  it('owner mutes and removes someone who is in the huddle', async () => {
    api.get.mockImplementation(async (url) => (url === '/workspaces/ws1/huddle' ? { success: true, enabled: true, participants: [{ identity: 'bob', name: 'Bob Stone' }] } : api.__base(url)));
    renderShell();
    await screen.findByText('welcome to the board');
    openPeople();
    const group = await screen.findByRole('group', { name: 'Meeting controls for Bob Stone' });
    fireEvent.click(within(group).getByText('Mute'));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/workspaces/ws1/huddle/participants/bob/mute', { source: 'microphone' }));
    fireEvent.click(within(group).getByText('Stop camera'));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/workspaces/ws1/huddle/participants/bob/mute', { source: 'camera' }));
    fireEvent.click(within(group).getByText('Remove'));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/workspaces/ws1/huddle/participants/bob/remove'));
    fireEvent.click(screen.getByText('Mute everyone'));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/workspaces/ws1/huddle/mute-all'));
  });

  it('only owners and admins can clear the board (the button is in the help dialog)', async () => {
    renderShell();
    await screen.findByText('welcome to the board');
    fireEvent.click(screen.getByRole('button', { name: /whiteboard help/i }));
    expect(await screen.findByRole('button', { name: /clear canvas/i })).toBeTruthy(); // the owner has it
    expect(screen.getByText(/Drag an empty spot to move around the board/)).toBeTruthy();
    expect(screen.queryByText(/H Hand/)).toBeNull(); // the hand tool is gone
    cleanup();

    scenario.role = 'member';
    renderShell();
    await screen.findByText('welcome to the board');
    fireEvent.click(screen.getByRole('button', { name: /whiteboard help/i }));
    await screen.findByText(/Drag an empty spot/);
    expect(screen.queryByRole('button', { name: /clear canvas/i })).toBeNull();
  });

  it('Export makes a PDF named after the board', async () => {
    const downloads = [];
    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag) => {
      const el = origCreate(tag);
      if (tag === 'a') el.click = () => downloads.push(el.download);
      if (tag === 'canvas') el.toDataURL = () => 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
      return el;
    });
    URL.createObjectURL = vi.fn(() => 'blob:pdf');
    URL.revokeObjectURL = vi.fn();
    renderShell();
    await screen.findByText('welcome to the board');
    fireEvent.click(screen.getByRole('button', { name: /export/i }));
    await waitFor(() => expect(downloads).toEqual(['Project-Orion-board.pdf']));
    expect(await screen.findByText('Board exported as PDF')).toBeTruthy();
    vi.restoreAllMocks();
  });

  it('owners and admins can end the huddle for everyone; members only get Leave', async () => {
    const leave = vi.fn(async () => {});
    huddleStub.value = { state: 'connected', leave, participants: [{ identity: 'me', name: 'Alex', isLocal: true, micOn: true }] };
    renderShell();
    await screen.findByText('welcome to the board');
    fireEvent.click(screen.getByRole('button', { name: 'End meeting' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm: end meeting' }));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('/workspaces/ws1'));
    expect(await screen.findByText('dashboard')).toBeTruthy();
    cleanup();

    scenario.role = 'member';
    renderShell();
    await screen.findByText('welcome to the board');
    expect(screen.getByRole('button', { name: 'Leave meeting' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /end meeting/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Leave meeting' }));
    expect(await screen.findByText('dashboard')).toBeTruthy();
  });

  it('stays in the meeting after a failed deletion and lets the host retry', async () => {
    api.delete.mockRejectedValueOnce(new Error('Room deletion failed'));
    renderShell();
    await screen.findByText('welcome to the board');
    const confirm = () => {
      fireEvent.click(screen.getByRole('button', { name: 'End meeting' }));
      fireEvent.click(screen.getByRole('button', { name: 'Confirm: end meeting' }));
    };
    confirm();
    expect(await screen.findByText('Room deletion failed')).toBeTruthy();
    confirm();
    expect(await screen.findByText('dashboard')).toBeTruthy();
  });
  it('the sidebar lists meetings left-aligned and consistently (the old centered row was a class clash)', async () => {
    renderShell();
    await screen.findByText('welcome to the board');
    expect(screen.getByText('YOUR MEETINGS')).toBeTruthy();
    const other = screen.getByText('Side project').closest('button');
    const current = screen.getAllByText('Project Orion').map((e) => e.closest('button')).find((b) => b && /truncate/.test(b.className)); // the sidebar row (not the header switcher)
    expect(current).toBeTruthy();
    const links = screen.getByRole('navigation', { name: 'Main navigation' }).querySelectorAll('button');
    expect(links.length).toBeGreaterThanOrEqual(3);
    [current, other, ...links].forEach((row) => {
      expect(row.className).toMatch(/!justify-start/); // beats the shared button's justify-center
    });
    [current, other].forEach((row) => expect(row.className).toMatch(/text-left/));
  });

  it('the People tab scrolls, so the room controls at the bottom are reachable', async () => {
    renderShell();
    await screen.findByText('welcome to the board');
    openPeople();
    const controls = await screen.findByLabelText('Room controls');
    const scroller = controls.closest('.overflow-y-auto');
    expect(scroller).toBeTruthy();
    expect(scroller.className).toMatch(/min-h-0/);
    expect(scroller.className).toMatch(/flex-1/);
    expect(scroller.contains(screen.getByRole('switch', { name: 'Members can use camera and share screen' }))).toBe(true);
  });

  it('there is no empty Activity tab any more', async () => {
    renderShell();
    await screen.findByText('welcome to the board');
    const tabs = within(screen.getByRole('tablist')).getAllByRole('tab').map((t) => t.textContent.replace(/\d+/g, '').trim());
    expect(tabs).toEqual(['Chat', 'Co-pilot', 'People']);
    expect(screen.queryByText(/No activity yet/)).toBeNull();
  });

  it('the + in the sidebar opens the New meeting dialog (with templates), not a bare name box', async () => {
    renderShell();
    await screen.findByText('welcome to the board');
    fireEvent.click(screen.getByRole('button', { name: 'New meeting' }));
    expect(await screen.findByRole('dialog', { name: 'New meeting' })).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: 'Board template' })).toBeTruthy();
  });
});

