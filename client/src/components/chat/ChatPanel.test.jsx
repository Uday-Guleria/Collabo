// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ChatPanel from './ChatPanel';

const ME = { _id: 'me', name: 'Me' };
const BOB = { _id: 'bob', name: 'Bob Stone' };
const at = (iso) => new Date(iso).toISOString();
const msg = (id, sender, text, iso = '2026-11-25T10:00:00Z', extra = {}) => ({ _id: id, sender, text, createdAt: at(iso), ...extra });

const makeChat = (over = {}) => ({
  messages: [],
  hasMore: false,
  loading: false,
  loadingOlder: false,
  unread: 0,
  typingNames: [],
  send: vi.fn(() => true),
  retry: vi.fn(),
  loadOlder: vi.fn(),
  notifyTyping: vi.fn(),
  stopTyping: vi.fn(),
  ...over
});

beforeEach(() => {
  Element.prototype.scrollTo = vi.fn();
});
afterEach(cleanup);

describe('ChatPanel', () => {
  it('shows an empty state, then messages with names, and "You" for my own', () => {
    const { rerender } = render(<ChatPanel chat={makeChat()} me={ME} connected />);
    expect(screen.getByText('No messages yet')).toBeTruthy();
    rerender(<ChatPanel chat={makeChat({ messages: [msg('1', BOB, 'hello team'), msg('2', ME, 'hi Bob', '2026-11-25T10:20:00Z')] })} me={ME} connected />);
    expect(screen.getByText('hello team')).toBeTruthy();
    expect(screen.getByText('Bob Stone')).toBeTruthy();
    expect(screen.getByText('You')).toBeTruthy();
  });

  it('groups consecutive messages from one person under a single name', () => {
    const chat = makeChat({ messages: [msg('1', BOB, 'one'), msg('2', BOB, 'two', '2026-11-25T10:01:00Z'), msg('3', BOB, 'later', '2026-11-25T11:30:00Z')] });
    render(<ChatPanel chat={chat} me={ME} connected />);
    expect(screen.getAllByText('Bob Stone')).toHaveLength(2); // 'one'+'two' together, 'later' starts a new group
  });

  it('renders message text as text, never as HTML, and only links http(s) URLs', () => {
    const chat = makeChat({
      messages: [msg('1', BOB, '<img src=x onerror=alert(1)> see https://example.com/page and javascript:alert(1)')]
    });
    const { container } = render(<ChatPanel chat={chat} me={ME} connected />);
    expect(container.querySelector('img')).toBeNull();
    const links = container.querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe('https://example.com/page');
    expect(links[0].getAttribute('rel')).toMatch(/noopener/);
    expect(links[0].getAttribute('target')).toBe('_blank');
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
  });

  it('Enter sends, Shift+Enter does not, and the box clears after sending', () => {
    const chat = makeChat();
    render(<ChatPanel chat={chat} me={ME} connected />);
    const box = screen.getByLabelText('Message the team');
    fireEvent.change(box, { target: { value: 'first line' } });
    expect(chat.notifyTyping).toHaveBeenCalled();
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true });
    expect(chat.send).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(chat.send).toHaveBeenCalledWith('first line');
    expect(box.value).toBe('');
    expect(chat.stopTyping).toHaveBeenCalled();
  });

  it('keeps the send button disabled for blank drafts', () => {
    render(<ChatPanel chat={makeChat()} me={ME} connected />);
    const btn = screen.getByLabelText('Send message');
    expect(btn.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Message the team'), { target: { value: '   ' } });
    expect(btn.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Message the team'), { target: { value: 'ok' } });
    expect(btn.disabled).toBe(false);
  });

  it('shows who is typing, and an offline note when disconnected', () => {
    const { rerender } = render(<ChatPanel chat={makeChat({ typingNames: ['Bob Stone'] })} me={ME} connected />);
    expect(screen.getByText('Bob is typing…')).toBeTruthy();
    rerender(<ChatPanel chat={makeChat({ typingNames: ['Bob Stone', 'Sarah Lee'] })} me={ME} connected />);
    expect(screen.getByText('Bob and Sarah are typing…')).toBeTruthy();
    rerender(<ChatPanel chat={makeChat()} me={ME} connected={false} />);
    expect(screen.getByText(/Offline/)).toBeTruthy();
  });

  it('offers retry on a failed message and "load earlier" when there is more history', () => {
    const chat = makeChat({
      hasMore: true,
      messages: [msg('p1', ME, 'did not send', '2026-11-25T10:00:00Z', { failed: true, error: 'Could not send', clientId: 'cid-1' })]
    });
    render(<ChatPanel chat={chat} me={ME} connected />);
    fireEvent.click(screen.getByText('Retry'));
    expect(chat.retry).toHaveBeenCalledWith('cid-1');
    fireEvent.click(screen.getByText('Load earlier messages'));
    expect(chat.loadOlder).toHaveBeenCalled();
  });

  it('exposes the list as a live log for screen readers', () => {
    render(<ChatPanel chat={makeChat()} me={ME} connected />);
    expect(screen.getByRole('log').getAttribute('aria-live')).toBe('polite');
  });
});
