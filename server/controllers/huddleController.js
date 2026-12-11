import Workspace from '../models/Workspace.js';
import { removeMeetingRoom } from './workspaceController.js';
import WorkspaceMember from '../models/WorkspaceMember.js';
import { createJoinToken, listParticipants, isConfigured, isHost, hostMute, hostMuteAll, removeParticipant } from '../services/huddleService.js';
import { getSettings } from '../services/workspaceSettings.js';

const notConfigured = (res) =>
  res.status(503).json({
    success: false,
    message: 'Video meetings are not set up on this server (LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET are missing).'
  });

// @desc    Get a token to join this workspace's huddle
// @route   POST /api/workspaces/:workspaceId/huddle/token
export const getHuddleToken = async (req, res, next) => {
  try {
    if (!isConfigured()) return notConfigured(res);
    const settings = await getSettings(req.params.workspaceId);
    const { token, url } = await createJoinToken(req.params.workspaceId, req.user, { role: req.membership?.role, settings });
    res.status(200).json({ success: true, token, url });
  } catch (err) {
    next(err);
  }
};

// @desc    Who is in the huddle right now
// @route   GET /api/workspaces/:workspaceId/huddle
export const getHuddleStatus = async (req, res, next) => {
  try {
    if (!isConfigured()) return res.status(200).json({ success: true, enabled: false, participants: [] });
    const participants = await listParticipants(req.params.workspaceId);
    res.status(200).json({ success: true, enabled: true, participants });
  } catch (err) {
    next(err);
  }
};

const requireHost = (req, res) => {
  if (!isHost(req.membership?.role)) {
    res.status(403).json({ success: false, message: 'Only an owner or admin can do that' });
    return false;
  }
  return true;
};

// The person being acted on must be a member of this workspace, and an admin can't act on the owner.
const loadTarget = async (req, res) => {
  const target = await WorkspaceMember.findOne({ workspace: req.params.workspaceId, user: req.params.identity }).lean();
  if (!target) {
    res.status(404).json({ success: false, message: 'That person is not in this meeting' });
    return null;
  }
  if (String(target.user) === String(req.user._id)) {
    res.status(400).json({ success: false, message: 'Use the controls for yourself instead' });
    return null;
  }
  if (target.role === 'owner' && req.membership.role !== 'owner') {
    res.status(403).json({ success: false, message: 'Only the owner can do that to the owner' });
    return null;
  }
  return target;
};

// @route POST /api/workspaces/:workspaceId/huddle/participants/:identity/mute   { source }
export const muteParticipant = async (req, res, next) => {
  try {
    if (!requireHost(req, res)) return;
    if (!isConfigured()) return notConfigured(res);
    const source = ['microphone', 'camera', 'screen_share'].includes(req.body?.source) ? req.body.source : 'microphone';
    if (!(await loadTarget(req, res))) return;
    const muted = await hostMute(req.params.workspaceId, req.params.identity, source);
    res.status(200).json({ success: true, muted });
  } catch (err) {
    next(err);
  }
};

// @route POST /api/workspaces/:workspaceId/huddle/participants/:identity/remove
export const removeFromHuddle = async (req, res, next) => {
  try {
    if (!requireHost(req, res)) return;
    if (!isConfigured()) return notConfigured(res);
    if (!(await loadTarget(req, res))) return;
    await removeParticipant(req.params.workspaceId, req.params.identity);
    res.status(200).json({ success: true });
  } catch (err) {
    next(err);
  }
};

// @route POST /api/workspaces/:workspaceId/huddle/mute-all
export const muteAll = async (req, res, next) => {
  try {
    if (!requireHost(req, res)) return;
    if (!isConfigured()) return notConfigured(res);
    const muted = await hostMuteAll(req.params.workspaceId, req.user._id);
    res.status(200).json({ success: true, muted });
  } catch (err) {
    next(err);
  }
};

// @desc    End the huddle for everyone (everyone in it is disconnected; anyone can start a new one)
// @route   POST /api/workspaces/:workspaceId/huddle/end
export const endHuddle = async (req, res, next) => {
  try {
    if (!requireHost(req, res)) return;
    const workspace = await Workspace.findById(req.params.workspaceId);
    if (!workspace) return res.status(404).json({ message: 'Meeting not found' });
    await removeMeetingRoom(workspace, req.app.get('io'));
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};

