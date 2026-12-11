// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../services/api', () => ({ default: api }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { _id: 'me', name: 'Alex Rivera', email: 'a@x.dev' }, logout: vi.fn() }) }));
import Dashboard from './Dashboard';

const Where = () => <p data-testid="where">{useLocation().pathname}</p>;
const renderAt = (url) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/dashboard" element={<><Dashboard /><Where /></>} />
        <Route path="/workspace/:id" element={<Where />} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  api.get.mockReset().mockResolvedValue({ success: true, workspaces: [{ _id: 'w1', name: 'college', description: 'Study group', color: '#ad432d' }] });
  api.post.mockReset().mockResolvedValue({ success: true, workspace: { _id: 'w2', name: 'Launch ideas', inviteCode: 'QWERTY', color: '#7c906b' } });
});
afterEach(cleanup);

describe('Dashboard', () => {
  it('calls everything a meeting, lists them, and opens one', async () => {
    renderAt('/dashboard');
    expect((await screen.findAllByText('college')).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Create board|New board|Your boards|YOUR BOARDS/)).toBeNull();
    expect(screen.getAllByText(/meeting/i).length).toBeGreaterThan(0);
  });

  it('New meeting opens the template dialog; creating adds it to the list and offers the invite code', async () => {
    renderAt('/dashboard');
    await screen.findAllByText('college');
    fireEvent.click(screen.getAllByRole('button', { name: /new meeting/i })[0]);
    const dialog = await screen.findByRole('dialog', { name: 'New meeting' });
    fireEvent.change(within(dialog).getByLabelText(/Meeting name/), { target: { value: 'Launch ideas' } });
    fireEvent.click(within(dialog).getByRole('radio', { name: /Brainstorm/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create meeting' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/workspaces', expect.objectContaining({ name: 'Launch ideas', template: 'brainstorm' })));
    expect(await screen.findByLabelText('Invite code')).toBeTruthy();
    expect((await screen.findAllByText('Launch ideas')).length).toBeGreaterThan(0); // already in the list
    const ready = screen.getByRole('dialog', { name: 'Your meeting is ready' });
    fireEvent.click(within(ready).getByRole('button', { name: /Open meeting/ }));
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/workspace/w2'));
  });

  it('an invite link (/dashboard?join=CODE) opens the join dialog with the code filled in', async () => {
    renderAt('/dashboard?join=abc123');
    expect(await screen.findByDisplayValue('ABC123')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Join a meeting' })).toBeTruthy();
  });
});
