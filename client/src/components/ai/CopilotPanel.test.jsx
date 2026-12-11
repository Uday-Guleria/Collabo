// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import CopilotPanel from './CopilotPanel';

const make = (over = {}) => ({
  messages: [],
  status: { text: { provider: 'gemini', model: 'gemini-3.7-flash' }, image: { enabled: true, provider: 'pollinations' } },
  busy: null,
  error: '',
  clearError: vi.fn(),
  ask: vi.fn().mockResolvedValue({}),
  makeImage: vi.fn().mockResolvedValue({}),
  clear: vi.fn().mockResolvedValue(true),
  ...over
});
const props = (copilot, extra = {}) => ({ copilot, workspaceId: 'ws1', boardCount: 12, memberCount: 3, canClear: false, onAddNotes: vi.fn(), onPlaceImage: vi.fn(), ...extra });

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(['x']) });
  URL.createObjectURL = vi.fn(() => 'blob:fake');
  localStorage.setItem('collabo_token', 't');
});
afterEach(cleanup);

describe('CopilotPanel', () => {
  it('says which AI is answering and what it can see', () => {
    render(<CopilotPanel {...props(make())} />);
    expect(screen.getByText(/gemini-3.7-flash/)).toBeTruthy();
    expect(screen.getByText(/12 elements · 3 people/)).toBeTruthy();
    cleanup();
    render(<CopilotPanel {...props(make({ status: { text: { provider: 'builtin' }, image: { enabled: false } } }))} />);
    expect(screen.getByText(/Built-in assistant/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Image' })).toBeNull(); // image mode hidden when off
  });

  it('starter prompts and Enter both send an ask; Shift+Enter does not', () => {
    const cp = make();
    render(<CopilotPanel {...props(cp)} />);
    fireEvent.click(screen.getByText('Summarize this board'));
    expect(cp.ask).toHaveBeenCalledWith('Summarize this board', 'ask');
    const box = screen.getByLabelText('Ask co-pilot');
    fireEvent.change(box, { target: { value: 'what next?' } });
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true });
    expect(cp.ask).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(cp.ask).toHaveBeenLastCalledWith('what next?', 'ask');
  });

  it('sticky-notes mode asks for notes; image mode asks for an image of the chosen shape', () => {
    const cp = make();
    render(<CopilotPanel {...props(cp)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sticky notes' }));
    fireEvent.change(screen.getByLabelText('Ask co-pilot'), { target: { value: 'launch ideas' } });
    fireEvent.click(screen.getByLabelText('Send to co-pilot'));
    expect(cp.ask).toHaveBeenCalledWith('launch ideas', 'notes');

    fireEvent.click(screen.getByRole('button', { name: 'Image' }));
    fireEvent.click(screen.getByRole('button', { name: 'Wide' }));
    fireEvent.change(screen.getByLabelText('Ask co-pilot'), { target: { value: 'a red fox' } });
    fireEvent.click(screen.getByLabelText('Send to co-pilot'));
    expect(cp.makeImage).toHaveBeenCalledWith('a red fox', 'landscape');
  });

  it('renders answers as markdown and offers to put next steps / notes on the board', () => {
    const cp = make({
      messages: [
        { _id: '1', role: 'user', content: 'plan' },
        { _id: '2', role: 'assistant', content: '### Plan\n- [ ] Call vendor\n- [ ] Draft doc', actionableTasks: [{ text: 'Call vendor' }, { text: 'Draft doc' }], metadata: { kind: 'text', provider: 'gemini' } },
        { _id: '3', role: 'assistant', content: 'drafted', metadata: { kind: 'notes', notes: ['Idea A', 'Idea B', 'Idea C'] } }
      ]
    });
    const p = props(cp);
    render(<CopilotPanel {...p} />);
    fireEvent.click(screen.getByText('Add 2 next steps to board'));
    expect(p.onAddNotes).toHaveBeenLastCalledWith(['Call vendor', 'Draft doc'], 'NEXT STEP');
    fireEvent.click(screen.getByText('Add 3 notes to board'));
    expect(p.onAddNotes).toHaveBeenLastCalledWith(['Idea A', 'Idea B', 'Idea C'], 'CO-PILOT');
    fireEvent.click(screen.getAllByText('Add as one note')[0]);
    expect(p.onAddNotes.mock.calls.at(-1)[0][0]).toMatch(/Plan/);
  });

  it('shows a generated image and places it on the board', async () => {
    const cp = make({ messages: [{ _id: '9', role: 'assistant', content: 'a red fox', metadata: { kind: 'image', assetId: 'asset1', width: 1024, height: 768 } }] });
    const p = props(cp);
    render(<CopilotPanel {...p} />);
    expect(await screen.findByAltText('a red fox')).toBeTruthy(); // the prompt doubles as alt text
    expect(globalThis.fetch).toHaveBeenCalledWith('/api/workspaces/ws1/assets/asset1', { headers: { Authorization: 'Bearer t' } });
    fireEvent.click(screen.getByText('Place on board'));
    expect(p.onPlaceImage).toHaveBeenCalledWith({ assetId: 'asset1', width: 1024, height: 768, alt: 'a red fox' });
    expect(screen.getByText('Place another copy')).toBeTruthy();
  });

  it('shows progress, errors, and the reason when the built-in assistant stood in', () => {
    const { rerender } = render(<CopilotPanel {...props(make({ busy: 'image' }))} />);
    expect(screen.getByRole('status').textContent).toMatch(/Generating the image/);
    const cp = make({ error: 'AI quota reached', messages: [{ _id: '1', role: 'assistant', content: 'x', metadata: { kind: 'text', degraded: true, reason: 'Answered by the built-in assistant because AI quota reached.' } }] });
    rerender(<CopilotPanel {...props(cp)} />);
    expect(screen.getByRole('alert').textContent).toMatch(/AI quota reached/);
    expect(screen.getByText(/Answered by the built-in assistant/)).toBeTruthy();
    fireEvent.click(screen.getByText('Dismiss'));
    expect(cp.clearError).toHaveBeenCalled();
  });

  it('blocks sending while busy and shows Clear only to owners/admins, with a confirm step', async () => {
    const busy = make({ busy: 'ask' });
    const { rerender } = render(<CopilotPanel {...props(busy)} />);
    fireEvent.change(screen.getByLabelText('Ask co-pilot'), { target: { value: 'hi' } });
    expect(screen.getByLabelText('Send to co-pilot').disabled).toBe(true);

    const cp = make({ messages: [{ _id: '1', role: 'user', content: 'hi' }] });
    rerender(<CopilotPanel {...props(cp, { canClear: false })} />);
    expect(screen.queryByText('Clear history')).toBeNull();
    rerender(<CopilotPanel {...props(cp, { canClear: true })} />);
    fireEvent.click(screen.getByText('Clear history'));
    expect(cp.clear).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Click again to clear for everyone'));
    await waitFor(() => expect(cp.clear).toHaveBeenCalled());
  });
});
