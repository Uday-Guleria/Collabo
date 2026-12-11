// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const api = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock('../../services/api', () => ({ default: api }));
import NewMeetingDialog from './NewMeetingDialog';

const created = { _id: 'w9', name: 'Sprint retro', inviteCode: 'ZX81QP', color: '#ad432d' };
const setup = (over = {}) => {
  const props = { isOpen: true, onClose: vi.fn(), onCreated: vi.fn(), onOpen: vi.fn(), ...over };
  const view = render(<NewMeetingDialog {...props} />);
  return { props, ...view };
};
const fillName = (v) => fireEvent.change(screen.getByLabelText(/Meeting name/), { target: { value: v } });

beforeEach(() => {
  api.post.mockReset().mockResolvedValue({ success: true, workspace: created });
  localStorage.setItem('collabo_token', 't');
});
afterEach(cleanup);

describe('NewMeetingDialog', () => {
  it('is useful from the first screen: a name, what it is for, and a starting point for the board', () => {
    setup();
    expect(screen.getByRole('dialog', { name: 'New meeting' })).toBeTruthy();
    const group = screen.getByRole('radiogroup', { name: 'Board template' });
    const options = Array.from(group.querySelectorAll('[role=radio]')).map((r) => r.textContent);
    expect(options.join('|')).toMatch(/Blank.*Brainstorm.*Retrospective.*Meeting agenda/);
    expect(screen.getByRole('radio', { name: /Blank/ }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByLabelText(/What is it for/)).toBeTruthy();
  });

  it('will not submit without a real name', () => {
    setup();
    const create = screen.getByRole('button', { name: 'Create meeting' });
    expect(create.disabled).toBe(true);
    fillName(' x ');
    expect(create.disabled).toBe(true);
    fillName('Standup');
    expect(create.disabled).toBe(false);
  });

  it('sends the name, description, colour and chosen template', async () => {
    const { props } = setup();
    fillName('  Sprint retro ');
    fireEvent.change(screen.getByLabelText(/What is it for/), { target: { value: 'Two weeks in review' } });
    fireEvent.click(screen.getByRole('radio', { name: /Retrospective/ }));
    expect(screen.getByRole('radio', { name: /Retrospective/ }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('radio', { name: /Blank/ }).getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByRole('radio', { name: 'Color #7c906b' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create meeting' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/workspaces', { name: 'Sprint retro', description: 'Two weeks in review', color: '#7c906b', template: 'retro' }));
    expect(props.onCreated).toHaveBeenCalledWith(created);
  });

  it('then moves on to inviting people: shows the code, copies the CODE first, and the link only on request', async () => {
    const copied = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn(async (t) => { copied.push(t); }) } });
    const { props } = setup();
    fillName('Sprint retro');
    fireEvent.click(screen.getByRole('button', { name: 'Create meeting' }));
    expect(await screen.findByRole('dialog', { name: 'Your meeting is ready' })).toBeTruthy();
    expect(screen.getByLabelText('Invite code').textContent).toBe('ZX81QP');
    expect(screen.getByText(/board, chat, video call and AI co-pilot/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Copy code/ }));
    await waitFor(() => expect(copied).toEqual(['ZX81QP']));
    expect(await screen.findByText('Invite code copied')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Copy link instead/ }));
    await waitFor(() => expect(copied[1]).toMatch(/\/dashboard\?join=ZX81QP$/));

    fireEvent.click(screen.getByRole('button', { name: /Open meeting/ }));
    expect(props.onOpen).toHaveBeenCalledWith(created);
    expect(props.onClose).toHaveBeenCalled();
  });

  it('shows the server’s reason when creating fails, and lets you fix it and retry', async () => {
    api.post.mockRejectedValueOnce(new Error('Give the meeting a name (2 to 60 characters)'));
    setup();
    fillName('Standup');
    fireEvent.click(screen.getByRole('button', { name: 'Create meeting' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Give the meeting a name/);
    expect(screen.getByRole('dialog', { name: 'New meeting' })).toBeTruthy(); // still on the form
    fireEvent.click(screen.getByRole('button', { name: 'Create meeting' }));
    expect(await screen.findByRole('dialog', { name: 'Your meeting is ready' })).toBeTruthy();
  });

  it('closes with Escape or the close button, and starts fresh when opened again', () => {
    const { props, rerender } = setup();
    fillName('Half typed');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(props.onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    expect(props.onClose).toHaveBeenCalledTimes(2);
    rerender(<NewMeetingDialog {...props} isOpen={false} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    rerender(<NewMeetingDialog {...props} isOpen />);
    expect(screen.getByLabelText(/Meeting name/).value).toBe('');
  });
});
