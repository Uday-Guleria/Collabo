import React, { useEffect, useRef, useState } from 'react';
import Icon from '../ui/Icon';
import Avatar from '../ui/Avatar';

const button =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#65765A] disabled:opacity-50';

function TrackVideo({ track, mirror, contain }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !track) return undefined;
    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [track]);
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted
      className={`h-full w-full ${contain ? 'object-contain bg-black' : 'object-cover'}`}
      style={mirror ? { transform: 'scaleX(-1)' } : undefined}
    />
  );
}

// One person's camera (or avatar when the camera is off), or their shared screen.
export function VideoTile({ participant: p, screen = false, className = '' }) {
  const track = screen ? p.screenTrack : p.camTrack;
  const label = screen ? `${p.isLocal ? 'Your' : `${p.name.split(' ')[0]}’s`} screen` : p.isLocal ? 'You' : p.name;
  return (
    <div
      className={`relative aspect-video overflow-hidden rounded-md border bg-[#30332c] ${
        p.isSpeaking && !screen ? 'border-[#94a789] ring-2 ring-[#94a789]/60' : 'border-[#454f46]'
      } ${className}`}
    >
      {track ? (
        <TrackVideo track={track} mirror={p.isLocal && !screen} contain={screen} />
      ) : (
        <div className="grid h-full w-full place-items-center">
          <Avatar user={{ name: p.name, avatar: p.avatar, color: p.color }} />
        </div>
      )}
      <span className="absolute bottom-1.5 left-1.5 flex max-w-[90%] items-center gap-1 truncate rounded bg-black/60 px-1.5 py-0.5 text-[11px] font-medium text-white">
        {!p.micOn && !screen && <span className="text-[#f1a18a]" aria-label="Muted"><Icon name="micoff" className="h-3 w-3" /></span>}
        {label}
      </span>
    </div>
  );
}

// Floating thumbnails over the board: only people with a camera or screen on.
export function HuddleStrip({ participants }) {
  const tiles = [];
  for (const p of participants) {
    if (p.screenTrack) tiles.push({ key: `${p.identity}-s`, p, screen: true });
    if (p.camTrack) tiles.push({ key: p.identity, p, screen: false });
  }
  if (!tiles.length) return null;
  const shown = tiles.slice(0, 4);
  return (
    <div className="pointer-events-none absolute right-4 top-4 z-10 flex w-44 flex-col gap-2">
      {shown.map((t) => (
        <VideoTile key={t.key} participant={t.p} screen={t.screen} className="pointer-events-auto shadow-lg" />
      ))}
      {tiles.length > shown.length && (
        <span className="self-end rounded bg-black/60 px-2 py-0.5 text-xs text-white">+{tiles.length - shown.length} more</span>
      )}
    </div>
  );
}

// Everyone, for the expanded dialog.
export function HuddleGrid({ participants }) {
  const screens = participants.filter((p) => p.screenTrack);
  return (
    <div className="space-y-4">
      {screens.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          {screens.map((p) => (
            <VideoTile key={`${p.identity}-s`} participant={p} screen />
          ))}
        </div>
      )}
      <div className="participant-grid">
        {participants.map((p) => (
          <VideoTile key={p.identity} participant={p} />
        ))}
      </div>
    </div>
  );
}

// A round-cornered toggle like Google Meet's: neutral when on, red when off, greyed when an owner
// has turned it off for members.
function DeviceButton({ on, label, icon, offIcon, onClick, locked, lockedText }) {
  const title = locked ? lockedText : `${on ? 'Turn off' : 'Turn on'} ${label.toLowerCase()}`;
  return (
    <button
      className={`${button} min-w-11 ${locked ? 'cursor-not-allowed bg-[#303a32] text-[#6f7266]' : on ? 'bg-[#3b3f36] text-[#F5F4EF] hover:bg-[#464b40]' : 'bg-[#7a2e22] text-white hover:bg-[#8e362a]'}`}
      aria-label={label}
      aria-pressed={on}
      title={title}
      disabled={locked}
      onClick={onClick}
    >
      <Icon name={on ? icon : offIcon} />
    </button>
  );
}

// The footer bar. There is no "join" step: the mic and camera buttons are always here, and turning
// one on puts you in the huddle. "Listen in" joins with both off.
export function HuddleBar({ huddle, onExpand, onEnd, onLeave, ending = false, canEnd = false, policy = {} }) {
  const { canMic = true, canCam = true, canScreen = true } = policy;
  const [confirmEnd, setConfirmEnd] = useState(false);
  const { state, participants, status } = huddle;
  const connected = state === 'connected' || state === 'reconnecting';
  const connecting = state === 'connecting';
  const waitingNames = status.waiting.map((w) => w.name?.split(' ')[0]).filter(Boolean);

  const subtitle = !connected
    ? !status.enabled
      ? 'Video meetings aren’t set up on this server'
      : connecting
        ? 'Connecting…'
        : waitingNames.length
          ? `${waitingNames.slice(0, 3).join(', ')}${waitingNames.length > 3 ? ` +${waitingNames.length - 3}` : ''} ${waitingNames.length === 1 ? 'is' : 'are'} in the meeting`
          : 'Turn on your mic or camera to join the meeting'
    : state === 'reconnecting'
      ? 'Reconnecting…'
      : `${participants.length} here`;

  const off = !status.enabled;
  const lockedMic = off || !canMic;
  const lockedCam = off || !canCam;

  return (
    <footer className="flex min-h-[64px] shrink-0 items-center justify-between gap-3 border-t border-[#454f46] bg-[#29322b] px-4 select-none md:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-md border border-[#4b5940] bg-[#34402e] text-[#bccda9]">
          <Icon name="video" />
          {connected && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-[#29322b] bg-[#94a789]" />}
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#F5F4EF]">{connected ? 'You’re in the meeting' : 'Meeting'}</p>
          <p className="mt-0.5 truncate text-xs text-[#c1c8bf]" role="status">{subtitle}</p>
        </div>
      </div>

      {connected && (
        <div className="hidden items-center gap-2 xl:flex">
          {participants.slice(0, 4).map((p) => (
            <div
              key={p.identity}
              className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 ${p.isSpeaking ? 'border-[#697e56] bg-[#30392b]' : 'border-[#454f46]'}`}
            >
              <Avatar user={{ name: p.name, avatar: p.avatar, color: p.color }} small />
              <span className="text-xs text-[#F5F4EF]">{p.isLocal ? 'You' : p.name.split(' ')[0]}</span>
              {!p.micOn && <span className="text-[#f1a18a]" aria-label="Muted"><Icon name="micoff" className="h-3.5 w-3.5" /></span>}
              {p.isSpeaking && (
                <span className="ml-1 flex h-3 items-center gap-0.5" aria-label="Speaking">
                  {[6, 12, 8, 5].map((h, j) => (
                    <span key={j} className="w-0.5 bg-[#7d8d68]" style={{ height: h }} />
                  ))}
                </span>
              )}
            </div>
          ))}
          {participants.length > 4 && <span className="text-xs text-[#c1c8bf]">+{participants.length - 4}</span>}
        </div>
      )}

      <div className="flex items-center gap-1.5">
        {huddle.needsAudioClick && (
          <button className={`${button} bg-[#4b3028] text-[#f1a18a]`} onClick={huddle.enableAudio}>
            Turn on sound
          </button>
        )}
        <DeviceButton
          label="Microphone"
          icon="mic"
          offIcon="micoff"
          on={huddle.micOn}
          locked={lockedMic}
          lockedText={off ? 'Meetings aren’t set up' : 'An owner has turned off microphones for members'}
          onClick={huddle.toggleMic}
        />
        <DeviceButton
          label="Camera"
          icon="video"
          offIcon="videooff"
          on={huddle.camOn}
          locked={lockedCam}
          lockedText={off ? 'Meetings aren’t set up' : 'An owner has turned off cameras for members'}
          onClick={huddle.toggleCam}
        />
        {connected && huddle.canShareScreen && (
          <button
            className={`${button} hidden lg:inline-flex ${!canScreen ? 'cursor-not-allowed bg-[#303a32] text-[#6f7266]' : huddle.screenOn ? 'bg-[#34402e] text-[#bccda9]' : 'bg-[#3b3f36] text-[#F5F4EF] hover:bg-[#464b40]'}`}
            aria-label="Share screen"
            aria-pressed={huddle.screenOn}
            title={canScreen ? (huddle.screenOn ? 'Stop sharing' : 'Share your screen') : 'An owner has turned off screen sharing for members'}
            disabled={!canScreen}
            onClick={huddle.toggleScreen}
          >
            <Icon name="screen" />
          </button>
        )}
        {!connected && !connecting && !off && waitingNames.length > 0 && (
          <button className={`${button} border border-[#454f46] text-[#c1c8bf]`} onClick={() => huddle.join()} title="Join with your mic and camera off">
            Listen in
          </button>
        )}
        <>
          {connected && (
            <button className={`${button} hidden lg:inline-flex`} aria-label="Show everyone" onClick={onExpand}>
              <Icon name="grid" className="h-4 w-4" />
            </button>
          )}
            <button className={`${button} ml-1 bg-[#7a2e22] text-white hover:bg-[#8e362a]`} aria-label="Leave meeting" onClick={onLeave || huddle.leave}>
              <Icon name="phone" />
              <span className="hidden md:inline">Leave meeting</span>
            </button>
            {canEnd && confirmEnd && <button className={button} onClick={() => setConfirmEnd(false)}>Cancel</button>}
            {canEnd && (
              <button
                className={`${button} border ${confirmEnd ? 'border-[#c4503c] bg-[#7a2e22] text-white' : 'border-[#795044] text-[#f1a18a] hover:bg-[#4b3028]'}`}
                aria-label={confirmEnd ? 'Confirm: end meeting' : 'End meeting'}
                disabled={ending}
                title="Permanently deletes this meeting room and its board, chat and files for everyone."
                onClick={() => {
                  if (!confirmEnd) return setConfirmEnd(true);
                  setConfirmEnd(false);
                  onEnd?.();
                }}
                onKeyDown={e => { if (e.key === 'Escape') setConfirmEnd(false); }}
              >
                <span className="hidden md:inline">{ending ? 'Deleting room…' : confirmEnd ? 'Confirm delete room' : 'End meeting'}</span>
                <span className="md:hidden">{ending ? 'Deleting…' : confirmEnd ? 'Delete?' : 'End'}</span>
              </button>
            )}
        </>
      </div>
    </footer>
  );
}

