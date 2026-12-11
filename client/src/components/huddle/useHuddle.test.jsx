// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

// --- a scripted livekit-client -------------------------------------------------------
const lk = vi.hoisted(() => {
  const EVENTS = Object.fromEntries(
    ['TrackSubscribed', 'TrackUnsubscribed', 'ParticipantConnected', 'ParticipantDisconnected', 'TrackMuted', 'TrackUnmuted',
      'LocalTrackPublished', 'LocalTrackUnpublished', 'ActiveSpeakersChanged', 'ParticipantMetadataChanged',
      'AudioPlaybackStatusChanged', 'Reconnecting', 'Reconnected', 'MediaDevicesError', 'Disconnected'].map((k) => [k, k])
  );
  const part = (identity, name, extra = {}) => ({
    identity, name, metadata: '', isSpeaking: false, isMicrophoneEnabled: false, isCameraEnabled: false, isScreenShareEnabled: false,
    getTrackPublication: () => undefined, ...extra
  });
  const state = { rooms: [], connectError: null, micError: null };
  class FakeRoom {
    constructor() {
      this.handlers = {};
      this.remoteParticipants = new Map();
      this.canPlaybackAudio = true;
      this.disconnected = false;
      this.localParticipant = part('me', 'Me', {
        setMicrophoneEnabled: vi.fn(async (on) => {
          if (state.micError) throw state.micError;
          this.localParticipant.isMicrophoneEnabled = on;
        }),
        setCameraEnabled: vi.fn(async (on) => { this.localParticipant.isCameraEnabled = on; }),
        setScreenShareEnabled: vi.fn(async (on) => { this.localParticipant.isScreenShareEnabled = on; })
      });
      state.rooms.push(this);
    }
    on(ev, fn) { (this.handlers[ev] ||= []).push(fn); return this; }
    emit(ev, ...a) { (this.handlers[ev] || []).forEach((f) => f(...a)); }
    async connect(url, token) {
      if (state.connectError) throw state.connectError;
      this.url = url; this.token = token;
    }
    async disconnect() { this.disconnected = true; }
    async startAudio() {}
  }
  return { EVENTS, part, state, FakeRoom };
});

vi.mock('livekit-client', () => ({
  Room: lk.FakeRoom,
  RoomEvent: lk.EVENTS,
  Track: { Source: { Camera: 'camera', ScreenShare: 'screen_share' }, Kind: { Audio: 'audio', Video: 'video' } },
  DisconnectReason: { CLIENT_INITIATED: 1, DUPLICATE_IDENTITY: 2, PARTICIPANT_REMOVED: 4, ROOM_DELETED: 5 }
}));

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../services/api', () => ({ default: api }));

import useHuddle from './useHuddle';

const room = () => lk.state.rooms[lk.state.rooms.length - 1];
const joined = async (opts) => {
  const hook = renderHook(() => useHuddle('ws1'));
  await act(async () => { await hook.result.current.join(opts); });
  return hook;
};

beforeEach(() => {
  lk.state.rooms.length = 0;
  lk.state.connectError = null;
  lk.state.micError = null;
  api.get.mockReset().mockResolvedValue({ enabled: true, participants: [] });
  api.post.mockReset().mockResolvedValue({ token: 'tok', url: 'ws://lk' });
});

describe('useHuddle', () => {
  it('asks the server for a token and connects; "listen in" starts with mic and camera both off', async () => {
    const { result } = await joined();
    expect(api.post).toHaveBeenCalledWith('/workspaces/ws1/huddle/token');
    expect(result.current.state).toBe('connected');
    expect(room().localParticipant.setMicrophoneEnabled).not.toHaveBeenCalled();
    expect(room().localParticipant.setCameraEnabled).not.toHaveBeenCalled();
    expect(result.current.micOn).toBe(false);
    expect(result.current.camOn).toBe(false);
  });

  it('join({ mic: true }) turns only the microphone on', async () => {
    const { result } = await joined({ mic: true });
    expect(api.post).toHaveBeenCalledWith('/workspaces/ws1/huddle/token');
    expect(room().url).toBe('ws://lk');
    expect(room().token).toBe('tok');
    expect(result.current.state).toBe('connected');
    expect(room().localParticipant.setMicrophoneEnabled).toHaveBeenCalledWith(true);
    expect(result.current.micOn).toBe(true);
    expect(result.current.camOn).toBe(false);
    expect(result.current.participants.map((p) => p.name)).toEqual(['Me']);
  });

  it('shows the server’s message when huddles are not configured and never creates a room', async () => {
    api.post.mockRejectedValue(new Error('Video huddles are not set up on this server'));
    const { result } = await joined();
    expect(result.current.state).toBe('idle');
    expect(result.current.error).toMatch(/not set up/);
    expect(lk.state.rooms).toHaveLength(0);
  });

  it('reports an unreachable LiveKit server and returns to idle', async () => {
    lk.state.connectError = new Error('boom');
    const { result } = await joined();
    expect(result.current.state).toBe('idle');
    expect(result.current.error).toMatch(/Could not reach the huddle server/);
  });

  it('stays connected when the microphone is blocked by the browser', async () => {
    lk.state.micError = Object.assign(new Error('denied'), { name: 'NotAllowedError' });
    const { result } = await joined({ mic: true });
    expect(result.current.state).toBe('connected');
    expect(result.current.micOn).toBe(false);
    expect(result.current.error).toMatch(/Allow it in your browser/);
  });

  it('says so when an owner has turned the microphone off for members', async () => {
    lk.state.micError = new Error('insufficient permissions to publish');
    const { result } = await joined({ mic: true });
    expect(result.current.state).toBe('connected');
    expect(result.current.error).toMatch(/owner has turned off microphones/);
  });

  it('there is no join step: turning the mic or camera on starts the call', async () => {
    const mic = renderHook(() => useHuddle('ws1'));
    await act(async () => { await mic.result.current.toggleMic(); });
    expect(mic.result.current.state).toBe('connected');
    expect(room().localParticipant.setMicrophoneEnabled).toHaveBeenCalledWith(true);
    expect(room().localParticipant.setCameraEnabled).not.toHaveBeenCalled();
    mic.unmount();

    const cam = renderHook(() => useHuddle('ws1'));
    await act(async () => { await cam.result.current.toggleCam(); });
    expect(cam.result.current.state).toBe('connected');
    expect(room().localParticipant.setCameraEnabled).toHaveBeenCalledWith(true);
    expect(room().localParticipant.setMicrophoneEnabled).not.toHaveBeenCalled();
  });

  it('screen share needs you to be in the call already, and a fast double click starts only one call', async () => {
    const hook = renderHook(() => useHuddle('ws1'));
    await act(async () => { await hook.result.current.toggleScreen(); });
    expect(lk.state.rooms).toHaveLength(0);

    await act(async () => { await Promise.all([hook.result.current.toggleMic(), hook.result.current.toggleMic()]); });
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(lk.state.rooms).toHaveLength(1);
  });

  it('lists teammates as they join and leave, with speaking state and metadata', async () => {
    const { result } = await joined();
    const bob = lk.part('bob-id', 'Bob Stone', { metadata: JSON.stringify({ color: '#abc' }), isSpeaking: true, isMicrophoneEnabled: true });
    act(() => { room().remoteParticipants.set('bob-id', bob); room().emit('ParticipantConnected', bob); });
    expect(result.current.participants.map((p) => p.name)).toEqual(['Me', 'Bob Stone']);
    expect(result.current.participants[1]).toMatchObject({ isSpeaking: true, micOn: true, color: '#abc', isLocal: false });
    act(() => { room().remoteParticipants.delete('bob-id'); room().emit('ParticipantDisconnected', bob); });
    expect(result.current.participants.map((p) => p.name)).toEqual(['Me']);
  });

  it('attaches remote audio to the page and detaches it again', async () => {
    await joined();
    const el = document.createElement('audio');
    const track = { kind: 'audio', attach: vi.fn(() => el), detach: vi.fn(() => [el]) };
    act(() => room().emit('TrackSubscribed', track));
    expect(document.body.contains(el)).toBe(true);
    act(() => room().emit('TrackUnsubscribed', track));
    expect(document.body.contains(el)).toBe(false);
  });

  it('mic, camera and screen toggles drive the LiveKit participant', async () => {
    const { result } = await joined({ mic: true });
    const lp = room().localParticipant;
    await act(async () => { await result.current.toggleMic(); });
    expect(lp.setMicrophoneEnabled).toHaveBeenLastCalledWith(false);
    await act(async () => { await result.current.toggleCam(); });
    expect(lp.setCameraEnabled).toHaveBeenLastCalledWith(true);
    await act(async () => { await result.current.toggleScreen(); });
    expect(lp.setScreenShareEnabled).toHaveBeenLastCalledWith(true);
  });

  it('cancelling the screen-share picker is not treated as an error', async () => {
    const { result } = await joined();
    room().localParticipant.setScreenShareEnabled.mockRejectedValueOnce(Object.assign(new Error('x'), { name: 'NotAllowedError' }));
    await act(async () => { await result.current.toggleScreen(); });
    expect(result.current.error).toBe('');
  });

  it('leave disconnects and goes idle; unmounting also disconnects', async () => {
    const { result, unmount } = await joined();
    const first = room();
    await act(async () => { await result.current.leave(); });
    expect(first.disconnected).toBe(true);
    expect(result.current.state).toBe('idle');
    expect(result.current.participants).toEqual([]);

    await act(async () => { await result.current.join(); });
    const second = room();
    unmount();
    expect(second.disconnected).toBe(true);
  });

  it('explains why you were dropped (removed from workspace, or joined elsewhere)', async () => {
    const { result } = await joined();
    act(() => room().emit('Disconnected', 4));
    expect(result.current.state).toBe('idle');
    expect(result.current.error).toMatch(/removed from the meeting/);

    await act(async () => { await result.current.join(); });
    act(() => room().emit('Disconnected', 2));
    expect(result.current.error).toMatch(/another tab/);
  });

  it('leaves by itself after 10 minutes alone (protects the free call-minutes cap), but not while others are there', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { result } = await joined();
      const bob = lk.part('bob-id', 'Bob');
      act(() => { room().remoteParticipants.set('bob-id', bob); room().emit('ParticipantConnected', bob); });
      await act(async () => { await vi.advanceTimersByTimeAsync(11 * 60 * 1000); });
      expect(result.current.state).toBe('connected'); // not alone, so it stays

      act(() => { room().remoteParticipants.delete('bob-id'); room().emit('ParticipantDisconnected', bob); });
      await act(async () => { await vi.advanceTimersByTimeAsync(9 * 60 * 1000); });
      expect(result.current.state).toBe('connected');
      await act(async () => { await vi.advanceTimersByTimeAsync(2 * 60 * 1000); });
      expect(result.current.state).toBe('idle');
      expect(result.current.error).toMatch(/nobody else joined/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('tells you when the huddle was ended for everyone', async () => {
    const { result } = await joined();
    act(() => room().emit('Disconnected', 5));
    expect(result.current.state).toBe('idle');
    expect(result.current.error).toMatch(/meeting was ended/);
  });

  it('shows who is already in the huddle before you join', async () => {
    api.get.mockResolvedValue({ enabled: true, participants: [{ identity: 'x', name: 'Sarah Lee' }] });
    const { result } = renderHook(() => useHuddle('ws1'));
    await waitFor(() => expect(result.current.status.waiting).toHaveLength(1));
    expect(result.current.status.waiting[0].name).toBe('Sarah Lee');
  });
});
