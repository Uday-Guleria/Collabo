// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { HuddleBar } from './HuddleUI';

const huddle = (over = {}) => ({
  state: 'idle', participants: [], status: { enabled: true, waiting: [] }, needsAudioClick: false,
  micOn: false, camOn: false, screenOn: false, canShareScreen: true,
  join: vi.fn(), leave: vi.fn(), enableAudio: vi.fn(), toggleMic: vi.fn(), toggleCam: vi.fn(), toggleScreen: vi.fn(), ...over
});
afterEach(cleanup);

describe('HuddleBar (Meet style)', () => {
  it('before anyone is in: no Join button; mic and camera are red and clicking either starts the call', () => {
    const h = huddle();
    render(<HuddleBar huddle={h} onExpand={() => {}} />);
    expect(screen.queryByRole('button', { name: /join/i })).toBeNull();
    const mic = screen.getByRole('button', { name: 'Microphone' });
    const cam = screen.getByRole('button', { name: 'Camera' });
    [mic, cam].forEach((b) => { expect(b.className).toMatch(/bg-\[#7a2e22\]/); expect(b.getAttribute('aria-pressed')).toBe('false'); });
    fireEvent.click(mic);
    fireEvent.click(cam);
    expect(h.toggleMic).toHaveBeenCalledTimes(1);
    expect(h.toggleCam).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Turn on your mic or camera/)).toBeTruthy();
    expect(screen.queryByText('Listen in')).toBeNull();
  });

  it('when others are already talking it says who, and offers to listen in with everything off', () => {
    const h = huddle({ status: { enabled: true, waiting: [{ identity: 'a', name: 'Sarah Lee' }, { identity: 'b', name: 'Bob Stone' }] } });
    render(<HuddleBar huddle={h} onExpand={() => {}} />);
    expect(screen.getByText('Sarah, Bob are in the meeting')).toBeTruthy();
    fireEvent.click(screen.getByText('Listen in'));
    expect(h.join).toHaveBeenCalledWith();
  });

  it('turned on = neutral; turned off = red, for the camera as well as the mic', () => {
    render(<HuddleBar huddle={huddle({ state: 'connected', participants: [{ identity: 'me', name: 'Me', isLocal: true, micOn: true }], micOn: true, camOn: false })} onExpand={() => {}} />);
    expect(screen.getByRole('button', { name: 'Microphone' }).className).not.toMatch(/bg-\[#7a2e22\]/);
    expect(screen.getByRole('button', { name: 'Camera' }).className).toMatch(/bg-\[#7a2e22\]/);
    expect(screen.getByRole('button', { name: 'Leave meeting' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Share screen' })).toBeTruthy();
  });

  it('greys out what an owner has turned off for members, with the reason', () => {
    const h = huddle();
    render(<HuddleBar huddle={h} policy={{ canMic: false, canCam: false, canScreen: false }} onExpand={() => {}} />);
    const mic = screen.getByRole('button', { name: 'Microphone' });
    expect(mic.disabled).toBe(true);
    expect(mic.title).toMatch(/owner has turned off microphones/);
    expect(screen.getByRole('button', { name: 'Camera' }).disabled).toBe(true);
    fireEvent.click(mic);
    expect(h.toggleMic).not.toHaveBeenCalled();
  });

  it('is disabled with an explanation when huddles are not set up on the server', () => {
    render(<HuddleBar huddle={huddle({ status: { enabled: false, waiting: [] } })} onExpand={() => {}} />);
    expect(screen.getByText(/aren’t set up on this server/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Microphone' }).disabled).toBe(true);
  });

  it('has Leave for everyone, and End for everyone only for hosts, with a confirm step', () => {
    const connected = { state: 'connected', participants: [{ identity: 'me', name: 'Me', isLocal: true, micOn: true }], micOn: true };
    const onEnd = vi.fn();
    const h = huddle(connected);
    const { unmount } = render(<HuddleBar huddle={h} canEnd onEnd={onEnd} onExpand={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Leave meeting' }));
    expect(h.leave).toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'End meeting' }));
    expect(onEnd).not.toHaveBeenCalled(); // first click only asks
    fireEvent.click(screen.getByRole('button', { name: 'Confirm: end meeting' }));
    expect(onEnd).toHaveBeenCalledTimes(1);
    unmount();

    render(<HuddleBar huddle={huddle(connected)} onEnd={onEnd} onExpand={() => {}} />); // a plain member
    expect(screen.getByRole('button', { name: 'Leave meeting' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /end meeting/i })).toBeNull();
  });

  it('room controls work before joining audio or video', () => {
    render(<HuddleBar huddle={huddle()} canEnd onEnd={() => {}} onExpand={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Leave meeting' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /end meeting/i })).toBeTruthy();
  });
});

