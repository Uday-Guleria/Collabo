import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../services/api';

// The LiveKit client is large, so it loads on demand (and is warmed up in the background), not with the page.
let lkPromise = null;
const loadLivekit = () => (lkPromise ||= import('livekit-client').catch((err) => { lkPromise = null; throw err; }));

const STATUS_POLL_MS = 20000;
// LiveKit's free plan has a monthly cap of connected minutes, so a huddle nobody else is in doesn't linger.
const ALONE_LIMIT_MS = 10 * 60 * 1000;

const parseMeta = (raw) => {
  try {
    return JSON.parse(raw || '{}') || {};
  } catch {
    return {};
  }
};

const describe = (p, isLocal, Track) => {
  const meta = parseMeta(p.metadata);
  const cam = p.getTrackPublication(Track.Source.Camera);
  const screen = p.getTrackPublication(Track.Source.ScreenShare);
  return {
    identity: p.identity,
    name: p.name || 'Teammate',
    color: meta.color || undefined,
    avatar: meta.avatar || undefined,
    isLocal,
    isSpeaking: !!p.isSpeaking,
    micOn: !!p.isMicrophoneEnabled,
    camTrack: cam && cam.track && !cam.isMuted ? cam.track : null,
    screenTrack: screen && screen.track && !screen.isMuted ? screen.track : null
  };
};

// Why a device couldn't start: an owner's setting, or the browser's permission.
const blockedMessage = (err, kind) => {
  if (/permission|not allowed to publish|insufficient/i.test(err?.message || '') && err?.name !== 'NotAllowedError') {
    return kind === 'mic' ? 'An owner has turned off microphones for members.' : 'An owner has turned off camera and screen sharing for members.';
  }
  return kind === 'mic'
    ? 'Could not use your microphone. Allow it in your browser to speak.'
    : 'Could not start your camera. Check browser permissions.';
};

const reasonsFor = (DisconnectReason) => ({
  [DisconnectReason.PARTICIPANT_REMOVED]: 'You were removed from the meeting',
  [DisconnectReason.DUPLICATE_IDENTITY]: 'You joined the meeting from another tab or device',
  [DisconnectReason.ROOM_DELETED]: 'The meeting was ended'
});

// Video/audio huddle on LiveKit. The server only signs a token for this workspace's room;
// media flows through LiveKit, so rooms of 10+ people work (unlike a peer-to-peer mesh).
export default function useHuddle(workspaceId) {
  const roomRef = useRef(null);
  const audioHost = useRef(null);
  const lkRef = useRef(null);
  const joining = useRef(false); // a fast double click on the mic must not start two calls
  const aloneTimer = useRef(null);
  const [state, setState] = useState('idle'); // idle | connecting | connected | reconnecting
  const [error, setError] = useState('');
  const [participants, setParticipants] = useState([]);
  const [needsAudioClick, setNeedsAudioClick] = useState(false);
  const [status, setStatus] = useState({ enabled: true, waiting: [] });

  const refresh = useCallback(() => {
    const room = roomRef.current;
    if (!room) return;
    const { Track } = lkRef.current;
    setParticipants([
      describe(room.localParticipant, true, Track),
      ...[...room.remoteParticipants.values()].map((p) => describe(p, false, Track))
    ]);
    setNeedsAudioClick(!room.canPlaybackAudio);
  }, []);

  const teardown = useCallback(() => {
    audioHost.current?.remove();
    audioHost.current = null;
    roomRef.current = null;
    setParticipants([]);
    setNeedsAudioClick(false);
    setState('idle');
  }, []);

  const leave = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    roomRef.current = null; // stop handling its events
    try {
      await room.disconnect();
    } finally {
      teardown();
    }
  }, [teardown]);

  // join() = listen in. join({ mic: true }) / join({ cam: true }) also turns that device on, which is
  // what the mic and camera buttons do when you are not in the call yet.
  const joinInner = useCallback(async ({ mic = false, cam = false } = {}) => {
    if (roomRef.current || !workspaceId) return;
    setError('');
    setState('connecting');

    let creds;
    try {
      creds = await api.post(`/workspaces/${workspaceId}/huddle/token`);
    } catch (err) {
      setState('idle');
      setError(err.message || 'Could not start the huddle');
      return;
    }

    let lk;
    try {
      lk = await loadLivekit();
    } catch {
      setState('idle');
      setError('Could not load the video meeting. Check your connection and try again.');
      return;
    }
    lkRef.current = lk;
    const { Room, RoomEvent, Track, DisconnectReason } = lk;
    const REASONS = reasonsFor(DisconnectReason);

    const room = new Room({ adaptiveStream: true, dynacast: true });
    roomRef.current = room;

    // Remote audio has to be attached to the page to be heard.
    const host = document.createElement('div');
    host.style.display = 'none';
    document.body.appendChild(host);
    audioHost.current = host;

    room
      .on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind === Track.Kind.Audio) host.appendChild(track.attach());
        refresh();
      })
      .on(RoomEvent.TrackUnsubscribed, (track) => {
        track.detach().forEach((el) => el.remove());
        refresh();
      })
      .on(RoomEvent.ParticipantConnected, refresh)
      .on(RoomEvent.ParticipantDisconnected, refresh)
      .on(RoomEvent.TrackMuted, refresh)
      .on(RoomEvent.TrackUnmuted, refresh)
      .on(RoomEvent.LocalTrackPublished, refresh)
      .on(RoomEvent.LocalTrackUnpublished, refresh)
      .on(RoomEvent.ActiveSpeakersChanged, refresh)
      .on(RoomEvent.ParticipantMetadataChanged, refresh)
      .on(RoomEvent.AudioPlaybackStatusChanged, refresh)
      .on(RoomEvent.Reconnecting, () => setState('reconnecting'))
      .on(RoomEvent.Reconnected, () => {
        setState('connected');
        refresh();
      })
      .on(RoomEvent.MediaDevicesError, (e) => setError(e?.message || 'Could not use your microphone or camera'))
      .on(RoomEvent.Disconnected, (reason) => {
        if (roomRef.current !== room) return; // we left on purpose
        if (REASONS[reason]) setError(REASONS[reason]);
        else if (reason !== undefined && reason !== DisconnectReason.CLIENT_INITIATED) setError('The meeting connection was lost');
        teardown();
      });

    try {
      await room.connect(creds.url, creds.token);
    } catch (err) {
      if (roomRef.current === room) teardown();
      setError('Could not reach the huddle server. Check that LiveKit is running.');
      return;
    }

    setState('connected');
    refresh();
    room.startAudio().catch(() => {});

    // Turn on only what was asked for. If a device is blocked you are still in the call.
    if (mic) {
      try {
        await room.localParticipant.setMicrophoneEnabled(true);
      } catch (err) {
        setError(blockedMessage(err, 'mic'));
      }
    }
    if (cam) {
      try {
        await room.localParticipant.setCameraEnabled(true);
      } catch (err) {
        setError(blockedMessage(err, 'cam'));
      }
    }
    refresh();
  }, [workspaceId, refresh, teardown]);

  const join = useCallback(async (opts = {}) => {
    if (joining.current || roomRef.current) return; // already joining or in the call
    joining.current = true;
    try {
      await joinInner(opts);
    } finally {
      joining.current = false;
    }
  }, [joinInner]);

  const toggle = useCallback(
    async (kind) => {
      const lp = roomRef.current?.localParticipant;
      if (!lp) {
        // Not in the call yet: turning a device on starts it (no separate "join" step).
        if (kind === 'mic') return join({ mic: true });
        if (kind === 'cam') return join({ cam: true });
        return undefined;
      }
      setError('');
      try {
        if (kind === 'mic') await lp.setMicrophoneEnabled(!lp.isMicrophoneEnabled);
        if (kind === 'cam') await lp.setCameraEnabled(!lp.isCameraEnabled);
        if (kind === 'screen') await lp.setScreenShareEnabled(!lp.isScreenShareEnabled);
      } catch (err) {
        // Closing the screen-share picker is not an error worth showing.
        if (err?.name !== 'NotAllowedError' || kind !== 'screen') {
          setError(kind === 'screen' ? 'Could not share your screen.' : blockedMessage(err, kind));
        }
      }
      refresh();
    },
    [refresh, join]
  );

  const enableAudio = useCallback(async () => {
    await roomRef.current?.startAudio().catch(() => {});
    refresh();
  }, [refresh]);

  // Warm up the library shortly after the page is ready, so Join is instant.
  useEffect(() => {
    const id = setTimeout(() => loadLivekit().catch(() => {}), 1500);
    return () => clearTimeout(id);
  }, []);

  // Alone in the huddle for a while: leave, to save the free plan's call minutes.
  useEffect(() => {
    clearTimeout(aloneTimer.current);
    if (state === 'connected' && participants.length === 1) {
      aloneTimer.current = setTimeout(async () => {
        await leave();
        setError('You left the meeting because nobody else joined for 10 minutes.');
      }, ALONE_LIMIT_MS);
    }
    return () => clearTimeout(aloneTimer.current);
  }, [state, participants.length, leave]);

  // Leave when navigating away or switching workspace.
  useEffect(() => {
    setParticipants([]);
    return () => {
      const room = roomRef.current;
      if (room) {
        roomRef.current = null;
        room.disconnect();
        audioHost.current?.remove();
        audioHost.current = null;
      }
    };
  }, [workspaceId]);

  // Before joining: is anyone in there already?
  const refreshStatus = useCallback(async () => {
    if (!workspaceId) return;
    try {
      const res = await api.get(`/workspaces/${workspaceId}/huddle`);
      setStatus({ enabled: res.enabled !== false, waiting: res.participants || [] });
    } catch {
      /* status is a nicety; ignore */
    }
  }, [workspaceId]);

  // Who is in the call: polled while we're not in it (when we are, the room tells us).
  useEffect(() => {
    if (!workspaceId || state !== 'idle') return undefined;
    refreshStatus();
    const id = setInterval(refreshStatus, STATUS_POLL_MS);
    return () => clearInterval(id);
  }, [workspaceId, state, refreshStatus]);

  const me = participants.find((p) => p.isLocal);

  return {
    state,
    error,
    clearError: () => setError(''),
    participants,
    status,
    needsAudioClick,
    micOn: !!me?.micOn,
    camOn: !!me?.camTrack,
    screenOn: !!me?.screenTrack,
    canShareScreen: typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia,
    join,
    leave,
    refreshStatus,
    enableAudio,
    toggleMic: () => toggle('mic'),
    toggleCam: () => toggle('cam'),
    toggleScreen: () => toggle('screen')
  };
}
