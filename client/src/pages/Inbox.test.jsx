// @vitest-environment jsdom
import { it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Inbox from './Inbox';

afterEach(cleanup);

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../services/api', () => ({ default: api }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { _id: 'me' } }) }));

it('preserves a draft across chat switches and sends it to the selected conversation', async () => {
  const chats = ['Ada', 'Kai'].map(name => ({ _id: name, members: [{ _id: 'me' }, { _id: name, name }] }));
  api.get.mockImplementation(async path => path === '/inbox' ? { connections: [], chats } : { entries: [] });
  api.post.mockResolvedValue({});
  render(<MemoryRouter><Inbox /></MemoryRouter>);
  const draft = await screen.findByLabelText('Message');
  fireEvent.change(draft, { target: { value: 'Can we meet?' } });
  fireEvent.click(screen.getByRole('button', { name: /Kai Direct message/ }));
  expect(screen.getByLabelText('Message').value).toBe('');
  fireEvent.click(screen.getByRole('button', { name: /Ada Direct message/ }));
  expect(screen.getByLabelText('Message').value).toBe('Can we meet?');
  fireEvent.keyDown(screen.getByLabelText('Message'), { key: 'Enter' });
  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/inbox/chats/Ada/messages', { text: 'Can we meet?' }));
});

it('creates a named group with one invited connection', async () => {
  const connection = { _id: 'link', accepted: true, sender: { _id: 'me' }, recipient: { _id: 'ada', name: 'Ada' } };
  api.get.mockResolvedValue({ connections: [connection], chats: [] });
  api.post.mockResolvedValue({ id: 'pair-project' });
  render(<MemoryRouter><Inbox /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: /New group/ }));
  fireEvent.change(screen.getByLabelText('Group name'), { target: { value: 'Pair project' } });
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Ada' }));
  fireEvent.click(screen.getByRole('button', { name: 'Create group' }));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/inbox/chats', {
    kind: 'group', members: ['ada'], name: 'Pair project'
  }));
});