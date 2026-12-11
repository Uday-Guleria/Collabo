import React from 'react';
import Icon from '../ui/Icon';
import Avatar from '../ui/Avatar';

const smallButton =
  'inline-flex min-h-8 items-center justify-center rounded-md border border-[#454f46] px-2 text-xs font-medium text-[#F5F4EF] transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#65765A]';

function Switch({ checked, onChange, label, hint }) {
  return (
    <div className="flex items-start gap-3">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#65765A] ${checked ? 'bg-[#5b6d4c]' : 'bg-[#4a4e44]'}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
      </button>
      <div>
        <p className="text-sm text-[#F5F4EF]">{label}</p>
        {hint && <p className="text-xs leading-5 text-[#8f9285]">{hint}</p>}
      </div>
    </div>
  );
}

// Who is on the board: live online status, who is in the huddle, and (for owners and admins)
// the controls for the meeting and the board.
export default function PeoplePanel({ members, me, myRole, onlineIds, inHuddle, settings, onInvite, onSetting, onHostAction, onMuteAll }) {
  const isHost = myRole === 'owner' || myRole === 'admin';
  const othersInHuddle = [...inHuddle.keys()].filter((id) => id !== String(me?._id));
  const restrictions = [
    settings.membersCanEditBoard === false && 'Only owners and admins can edit the board.',
    settings.membersCanSpeak === false && 'Microphones are off for members.',
    settings.membersCanUseCamera === false && 'Cameras and screen sharing are off for members.'
  ].filter(Boolean);

  return (
    <div className="p-5">
      <h3 className="mb-5 text-xs font-semibold tracking-wider text-[#c1c8bf]">IN THIS BOARD · {members.length}</h3>

      <ul className="mb-4 space-y-4">
        {members.map((m, i) => {
          const id = String(m.user?._id);
          const online = onlineIds.has(id);
          const huddle = inHuddle.get(id);
          const isMe = id === String(me?._id);
          const canAct = isHost && huddle && !isMe && !(m.role === 'owner' && myRole !== 'owner');
          return (
            <li key={id || i}>
              <div className="flex items-center gap-3">
                <span className="relative">
                  <Avatar user={m.user} index={i} />
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[#29322b] ${online ? 'bg-[#94a789]' : 'bg-[#5d6157]'}`}
                    title={online ? 'Online' : 'Offline'}
                  >
                    <span className="sr-only">{online ? 'Online' : 'Offline'}</span>
                  </span>
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[#F5F4EF]">
                    {m.user?.name}
                    {isMe && <span className="font-normal text-[#8f9285]"> (you)</span>}
                  </p>
                  <p className="text-xs capitalize text-[#c1c8bf]">{m.role || 'member'}</p>
                </div>
                {huddle && (
                  <span className="ml-auto flex items-center gap-1 rounded-full bg-[#34402e] px-2 py-0.5 text-[11px] text-[#bccda9]" title="In the meeting">
                    <Icon name="video" className="h-3 w-3" />
                    In meeting
                    {huddle.micOn === false && <Icon name="micoff" className="h-3 w-3 text-[#f1a18a]" />}
                  </span>
                )}
              </div>
              {canAct && (
                <div className="ml-12 mt-2 flex flex-wrap gap-1.5" role="group" aria-label={`Meeting controls for ${m.user?.name}`}>
                  <button className={smallButton} onClick={() => onHostAction(id, 'mute', m.user?.name)}>Mute</button>
                  <button className={smallButton} onClick={() => onHostAction(id, 'camera', m.user?.name)}>Stop camera</button>
                  <button className={`${smallButton} text-[#f1a18a] hover:bg-[#4b3028]`} onClick={() => onHostAction(id, 'remove', m.user?.name)}>Remove</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {isHost && othersInHuddle.length > 0 && (
        <button className={`${smallButton} mb-4 w-full min-h-9`} onClick={onMuteAll}>
          Mute everyone
        </button>
      )}

      <button
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-[#454f46] px-3 text-sm font-medium transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#65765A]"
        onClick={onInvite}
      >
        <Icon name="plus" />
        Invite someone
      </button>

      {isHost ? (
        <section className="mt-6 space-y-4 border-t border-[#454f46] pt-5" aria-label="Room controls">
          <h3 className="text-xs font-semibold tracking-wider text-[#c1c8bf]">ROOM CONTROLS</h3>
          <p className="text-xs leading-5 text-[#8f9285]">Owners and admins can always do everything. These switches decide what other members can do.</p>
          <Switch label="Members can edit the board" hint="Off makes the board view-only for members." checked={settings.membersCanEditBoard !== false} onChange={(v) => onSetting('membersCanEditBoard', v)} />
          <Switch label="Members can use the microphone" checked={settings.membersCanSpeak !== false} onChange={(v) => onSetting('membersCanSpeak', v)} />
          <Switch label="Members can use camera and share screen" checked={settings.membersCanUseCamera !== false} onChange={(v) => onSetting('membersCanUseCamera', v)} />
        </section>
      ) : (
        restrictions.length > 0 && (
          <div className="mt-6 rounded-lg border border-[#454f46] bg-[#303a32] p-3 text-xs leading-5 text-[#c1c8bf]" role="note">
            <p className="mb-1 font-medium text-[#F5F4EF]">Set by an owner</p>
            {restrictions.map((r) => <p key={r}>{r}</p>)}
          </div>
        )
      )}
    </div>
  );
}
