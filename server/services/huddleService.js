import { AccessToken, RoomServiceClient, TrackSource } from 'livekit-server-sdk';
import WorkspaceMember from '../models/WorkspaceMember.js';
import { config } from '../config/env.js';

// Video/audio huddles run on LiveKit. This server never touches media: it only decides who
// may join which room (by signing a short-lived token) and removes people who lose access.

export const roomName = (workspaceId) => `ws-${workspaceId}`;

export const isConfigured = () => {
  const { url, apiKey, apiSecret } = config.livekit;
  return !!(url && apiKey && apiSecret);
};

const httpUrl = (u) => u.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:');

const roomClient = () => {
  const { url, apiUrl, apiKey, apiSecret } = config.livekit;
  return new RoomServiceClient(httpUrl(apiUrl || url), apiKey, apiSecret);
};

export const isHost = (role) => role === 'owner' || role === 'admin';

// What a person may publish, from their role and the owner switches.
export function publishPermissions(role, settings) {
  const sources = [];
  if (isHost(role) || settings.membersCanSpeak) sources.push(TrackSource.MICROPHONE);
  if (isHost(role) || settings.membersCanUseCamera) sources.push(TrackSource.CAMERA, TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO);
  return { canPublish: sources.length > 0, canPublishSources: sources };
}

export async function createJoinToken(workspaceId, user, { role = 'member', settings } = {}) {
  const { apiKey, apiSecret, url } = config.livekit;
  const at = new AccessToken(apiKey, apiSecret, {
    identity: String(user._id), // one connection per person; a second tab replaces the first
    name: user.name,
    ttl: '1h',
    metadata: JSON.stringify({ color: user.color || null, avatar: user.avatar || null })
  });
  at.addGrant({
    room: roomName(workspaceId),
    roomJoin: true,
    ...publishPermissions(role, settings || { membersCanSpeak: true, membersCanUseCamera: true }),
    canSubscribe: true,
    canPublishData: false
  });
  return { token: await at.toJwt(), url };
}

// Who is in the huddle right now (empty when the room doesn't exist yet).
export async function listParticipants(workspaceId) {
  try {
    const list = await roomClient().listParticipants(roomName(workspaceId));
    return list.map((p) => ({ identity: p.identity, name: p.name }));
  } catch {
    return [];
  }
}

// Best effort: used when someone leaves or is removed from a workspace.
export async function removeParticipant(workspaceId, userId) {
  if (!isConfigured()) return;
  try {
    await roomClient().removeParticipant(roomName(workspaceId), String(userId));
  } catch {
    /* not in the room, or LiveKit unreachable: nothing to remove */
  }
}

export async function closeRoom(workspaceId) {
  if (!isConfigured()) return;
  try {
    await roomClient().deleteRoom(roomName(workspaceId));
  } catch {
    /* room didn't exist */
  }
}

// ---- Host (owner/admin) controls ------------------------------------------------------------

const SOURCES = { microphone: TrackSource.MICROPHONE, camera: TrackSource.CAMERA, screen_share: TrackSource.SCREEN_SHARE };

// Mute one kind of track of one participant. Returns how many tracks were muted.
export async function hostMute(workspaceId, identity, source) {
  const want = SOURCES[source];
  if (!want) return 0;
  const client = roomClient();
  const room = roomName(workspaceId);
  let participant;
  try {
    participant = await client.getParticipant(room, String(identity));
  } catch {
    return 0; // not in the call
  }
  let muted = 0;
  for (const track of participant.tracks || []) {
    if (track.source === want && !track.muted) {
      await client.mutePublishedTrack(room, String(identity), track.sid, true);
      muted++;
    }
  }
  return muted;
}

// Mute every microphone except the host's own.
export async function hostMuteAll(workspaceId, exceptIdentity) {
  const client = roomClient();
  let count = 0;
  for (const p of await listAll(workspaceId)) {
    if (p.identity === String(exceptIdentity)) continue;
    count += await hostMute(workspaceId, p.identity, 'microphone');
  }
  return count;
}

async function listAll(workspaceId) {
  try {
    return await roomClient().listParticipants(roomName(workspaceId));
  } catch {
    return [];
  }
}

// After the owner changes the switches, update people who are already in the call. LiveKit stops
// anything they are no longer allowed to publish.
export async function applySettingsToRoom(workspaceId, settings) {
  if (!isConfigured()) return;
  const inCall = await listAll(workspaceId);
  if (!inCall.length) return;
  const roles = new Map(
    (await WorkspaceMember.find({ workspace: workspaceId }).select('user role').lean()).map((m) => [String(m.user), m.role])
  );
  for (const p of inCall) {
    const role = roles.get(p.identity);
    if (isHost(role)) continue;
    try {
      await roomClient().updateParticipant(roomName(workspaceId), p.identity, undefined, {
        ...publishPermissions(role || 'member', settings),
        canSubscribe: true,
        canPublishData: false
      });
    } catch (err) {
      console.error('[huddle] could not update permissions:', err.message);
    }
  }
}
