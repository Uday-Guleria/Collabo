// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import WhiteboardCanvas from './WhiteboardCanvas';

const rect = { id: 'r1', type: 'rectangle', x: 200, y: 200, width: 100, height: 80, color: '#ece9e3', strokeColor: '#ece9e3', strokeWidth: 3 };
const sticky = { id: 's1', type: 'sticky', x: 400, y: 100, width: 220, height: 180, color: '#f7e8a0', text: 'idea' };

const makeBoard = (elements = [rect, sticky]) => ({
  elements, status: 'live', error: '', previews: {}, cursors: {}, canUndo: false, canRedo: false,
  snapshot: () => elements, commit: vi.fn(() => true), live: vi.fn(), record: vi.fn(), undo: vi.fn(), redo: vi.fn(),
  preview: vi.fn(), endPreview: vi.fn(), moveCursor: vi.fn(), leaveCursor: vi.fn()
});

const canvasOf = () => screen.getByRole('img', { name: /whiteboard/i });
const press = (x, y) => fireEvent.pointerDown(canvasOf(), { clientX: x, clientY: y, button: 0, pointerId: 1 });
const move = (x, y) => fireEvent.pointerMove(canvasOf(), { clientX: x, clientY: y, pointerId: 1 });
const release = () => fireEvent.pointerUp(canvasOf(), { pointerId: 1 });
const click = (x, y) => { press(x, y); release(); };

beforeEach(() => {
  window.PointerEvent = class extends MouseEvent {};
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 10 }) : () => {}), set: () => true });
  HTMLCanvasElement.prototype.setPointerCapture = () => {};
  Element.prototype.setPointerCapture = () => {};
});
afterEach(cleanup);

describe('whiteboard controls', () => {
  it('has a simple left toolbar: select, draw, eraser, three shapes, sticky note, text (no separate hand tool)', () => {
    render(<WhiteboardCanvas board={makeBoard()} workspaceId="ws1" />);
    const bar = screen.getByRole('toolbar', { name: 'Whiteboard tools' });
    expect(bar.getAttribute('aria-orientation')).toBe('vertical');
    const names = within(bar).getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual(['Select / move', 'Draw', 'Eraser', 'Rectangle', 'Ellipse', 'Arrow', 'Sticky note', 'Text']);
    expect(bar.className).toMatch(/left-3/); // docked to the edge, not floating over the middle
    expect(screen.queryByRole('group', { name: 'Tool options' })).toBeNull(); // no options until a tool needs them
  });

  it('colour and thickness options appear only for the tool being used, and disappear with Select', () => {
    render(<WhiteboardCanvas board={makeBoard()} workspaceId="ws1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Draw' }));
    const opts = screen.getByRole('group', { name: 'Tool options' });
    expect(within(opts).getAllByRole('button', { name: /Color/ })).toHaveLength(6);
    expect(within(opts).getByRole('button', { name: 'Thickness M' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Text' }));
    expect(within(screen.getByRole('group', { name: 'Tool options' })).queryByRole('button', { name: /Thickness/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Select / move' }));
    expect(screen.queryByRole('group', { name: 'Tool options' })).toBeNull();
  });

  it('clicking an object shows a bar right above it with colours, and a colour change is one edit', () => {
    const board = makeBoard();
    render(<WhiteboardCanvas board={board} workspaceId="ws1" />);
    expect(screen.queryByRole('toolbar', { name: 'Selected item' })).toBeNull();
    click(250, 240); // inside the rectangle
    const bar = screen.getByRole('toolbar', { name: 'Selected item' });
    fireEvent.click(within(bar).getByRole('button', { name: 'Color #e0b04a' }));
    expect(board.commit).toHaveBeenLastCalledWith([{ t: 'upd', id: 'r1', patch: { color: '#e0b04a', strokeColor: '#e0b04a', fillColor: '#e0b04a33' } }]);
    fireEvent.click(within(bar).getByRole('button', { name: 'Delete' }));
    expect(board.commit).toHaveBeenLastCalledWith([{ t: 'del', id: 'r1' }]);
  });

  it('sticky notes offer their own pastel colours and an edit button', () => {
    const board = makeBoard();
    render(<WhiteboardCanvas board={board} workspaceId="ws1" />);
    click(500, 180);
    const bar = screen.getByRole('toolbar', { name: 'Selected item' });
    expect(within(bar).getAllByRole('button', { name: /Color/ })).toHaveLength(5);
    fireEvent.click(within(bar).getByRole('button', { name: 'Color #dceaf0' }));
    expect(board.commit).toHaveBeenLastCalledWith([{ t: 'upd', id: 's1', patch: { color: '#dceaf0' } }]);
    fireEvent.click(within(bar).getByRole('button', { name: 'Edit text' }));
    expect(screen.getByRole('dialog', { name: 'Edit sticky note' })).toBeTruthy();
  });

  it('dragging empty space pans the board (no hand tool needed) instead of editing anything', () => {
    const board = makeBoard();
    render(<WhiteboardCanvas board={board} workspaceId="ws1" />);
    press(50, 50); move(120, 90); release();
    expect(board.commit).not.toHaveBeenCalled();
    expect(board.live).not.toHaveBeenCalled();
    expect(screen.getByText(/^100%$/)).toBeTruthy(); // zoom unchanged: it panned
  });

  it('a plain click with a shape tool drops a normal-sized shape, selects it, and goes back to Select', () => {
    const board = makeBoard([]);
    render(<WhiteboardCanvas board={board} workspaceId="ws1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Rectangle' }));
    click(400, 300);
    const [[op]] = board.commit.mock.calls.at(-1);
    expect(op).toMatchObject({ t: 'add', el: { type: 'rectangle', width: 160, height: 110 } });
    expect(screen.getByRole('button', { name: 'Select / move' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('group', { name: 'Tool options' })).toBeNull();
  });

  it('dragging with a shape tool sizes it; the pen keeps drawing until you pick something else', () => {
    const board = makeBoard([]);
    render(<WhiteboardCanvas board={board} workspaceId="ws1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Ellipse' }));
    press(100, 100); move(220, 180); release();
    expect(board.commit.mock.calls.at(-1)[0][0].el).toMatchObject({ type: 'circle', width: 120, height: 80 });

    fireEvent.click(screen.getByRole('button', { name: 'Draw' }));
    press(300, 300); move(320, 320); move(340, 330); release();
    expect(board.commit.mock.calls.at(-1)[0][0].el.type).toBe('draw');
    expect(screen.getByRole('button', { name: 'Draw' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('the bar hides while you drag an object, so it never gets in the way', () => {
    render(<WhiteboardCanvas board={makeBoard()} workspaceId="ws1" />);
    click(250, 240);
    expect(screen.getByRole('toolbar', { name: 'Selected item' })).toBeTruthy();
    press(250, 240); move(300, 300);
    expect(screen.queryByRole('toolbar', { name: 'Selected item' })).toBeNull();
    release();
    expect(screen.getByRole('toolbar', { name: 'Selected item' })).toBeTruthy();
  });

  it('view-only mode: no tools, no selection bar, no editing; the board can still be panned and looked at', () => {
    const board = makeBoard();
    render(<WhiteboardCanvas board={board} workspaceId="ws1" readOnly />);
    expect(screen.queryByRole('toolbar', { name: 'Whiteboard tools' })).toBeNull();
    expect(screen.getByText(/View only/)).toBeTruthy();
    click(250, 240);
    expect(screen.queryByRole('toolbar', { name: 'Selected item' })).toBeNull();
    fireEvent.doubleClick(canvasOf(), { clientX: 500, clientY: 180 });
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.keyDown(window, { key: 'Delete' });
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(board.commit).not.toHaveBeenCalled();
    expect(board.undo).not.toHaveBeenCalled();
  });

  it('keyboard shortcuts switch tools (V P E R O A N T) and Escape returns to Select', () => {
    render(<WhiteboardCanvas board={makeBoard()} workspaceId="ws1" />);
    const pressed = (name) => screen.getByRole('button', { name }).getAttribute('aria-pressed') === 'true';
    fireEvent.keyDown(window, { key: 'p' });
    expect(pressed('Draw')).toBe(true);
    fireEvent.keyDown(window, { key: 'n' });
    expect(pressed('Sticky note')).toBe(true);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(pressed('Select / move')).toBe(true);
  });

  it('exports a PDF of the whole board (and says so when there is nothing to export)', async () => {
    const ref = React.createRef();
    const clicks = [];
    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag) => {
      const el = origCreate(tag);
      if (tag === 'a') el.click = () => clicks.push(el.download);
      if (tag === 'canvas') el.toDataURL = () => 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
      return el;
    });
    URL.createObjectURL = vi.fn(() => 'blob:pdf');
    URL.revokeObjectURL = vi.fn();
    render(<WhiteboardCanvas ref={ref} board={makeBoard()} workspaceId="ws1" />);
    expect(await ref.current.exportPDF('Project Orion')).toBe(true);
    expect(clicks).toEqual(['Project-Orion-board.pdf']);
    const blob = URL.createObjectURL.mock.calls[0][0];
    expect(blob.type).toBe('application/pdf');
    cleanup();
    const empty = React.createRef();
    render(<WhiteboardCanvas ref={empty} board={makeBoard([])} workspaceId="ws1" />);
    expect(await empty.current.exportPDF('x')).toBe(false);
    vi.restoreAllMocks();
  });
});
