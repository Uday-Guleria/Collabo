import AIMessage from '../models/AIMessage.js';
import { Entry } from '../models/Conversation.js';
import Workspace from '../models/Workspace.js';
import WorkspaceMember from '../models/WorkspaceMember.js';
import Whiteboard from '../models/Whiteboard.js';
import Message from '../models/Message.js';
import Asset from '../models/Asset.js';
import { disposeBoard } from '../services/boardService.js';
import { removeFromBoard } from '../sockets/boardSocket.js';
import AIConversation from '../models/AIConversation.js';
import { removeParticipant, closeRoom, applySettingsToRoom } from '../services/huddleService.js';
import { invalidateSettings, effectiveSettings } from '../services/workspaceSettings.js';
import { buildTemplate, isTemplate } from '../services/boardTemplates.js';

// @desc    Create a new workspace
// @route   POST /api/workspaces
export const createWorkspace = async (req, res, next) => {
  try {
    const { color, icon } = req.body;
    const name = typeof req.body.name === 'string' ? req.body.name.trim().replace(/\s+/g, ' ') : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';
    const template = isTemplate(req.body.template) ? req.body.template : 'blank';

    if (name.length < 2 || name.length > 60) {
      return res.status(400).json({ success: false, message: 'Give the meeting a name (2 to 60 characters)' });
    }
    if (description.length > 500) return res.status(400).json({ success: false, message: 'The description can be up to 500 characters' });
    if (color !== undefined && !/^#[0-9a-fA-F]{6}$/.test(color)) return res.status(400).json({ success: false, message: 'Color must look like #aabbcc' });
    if (icon !== undefined && (typeof icon !== 'string' || icon.length > 20)) return res.status(400).json({ success: false, message: 'Invalid icon' });

    const workspace = await Workspace.create({
      name,
      description,
      color: color || '#6366f1',
      icon: icon || 'sparkles',
      owner: req.user._id
    });

    // Add creator as owner member
    await WorkspaceMember.create({
      workspace: workspace._id,
      user: req.user._id,
      role: 'owner'
    });

    // The board starts from the chosen template (or empty)
    await Whiteboard.create({
      workspace: workspace._id,
      elements: buildTemplate(template, name),
      lastModifiedBy: req.user._id
    });

    // Initialize an AI conversation for this workspace
    await AIConversation.create({
      workspace: workspace._id,
      user: req.user._id,
      title: `${workspace.name} Co-pilot`
    });

    res.status(201).json({
      success: true,
      workspace
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get all workspaces for the logged in user
// @route   GET /api/workspaces
export const getUserWorkspaces = async (req, res, next) => {
  try {
    const memberships = await WorkspaceMember.find({ user: req.user._id })
      .populate({
        path: 'workspace',
        populate: {
          path: 'owner',
          select: 'name email avatar'
        }
      })
      .sort({ createdAt: -1 });

    const workspaces = await Promise.all(
      memberships
        .filter((m) => m.workspace !== null)
        .map(async (m) => {
          const memberCount = await WorkspaceMember.countDocuments({ workspace: m.workspace._id });
          return {
            ...m.workspace.toObject(),
            userRole: m.role,
            joinedAt: m.joinedAt,
            memberCount
          };
        })
    );

    res.status(200).json({
      success: true,
      count: workspaces.length,
      workspaces
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get single workspace by ID with members
// @route   GET /api/workspaces/:id
export const getWorkspaceById = async (req, res, next) => {
  try {
    const workspace = await Workspace.findById(req.params.id).populate('owner', 'name email avatar');

    if (!workspace) {
      return res.status(404).json({ success: false, message: 'Workspace not found' });
    }

    const members = await WorkspaceMember.find({ workspace: workspace._id })
      .populate('user', 'name email avatar bio color')
      .sort({ role: 1, joinedAt: 1 });

    res.status(200).json({ success: true, workspace, members });
  } catch (err) {
    next(err);
  }
};

// @desc    Join workspace by invite code
// @route   POST /api/workspaces/join
export const joinByInviteCode = async (req, res, next) => {
  try {
    const { inviteCode } = req.body;

    if (!inviteCode) {
      return res.status(400).json({ success: false, message: 'Invite code is required' });
    }

    const cleanCode = inviteCode.trim().toUpperCase();
    const workspace = await Workspace.findOne({ inviteCode: cleanCode });

    if (!workspace) {
      return res.status(404).json({ success: false, message: 'Invalid workspace invite code' });
    }

    // Check if already a member
    let membership = await WorkspaceMember.findOne({
      workspace: workspace._id,
      user: req.user._id
    });

    let isNew = false;
    if (!membership) {
      membership = await WorkspaceMember.create({
        workspace: workspace._id,
        user: req.user._id,
        role: 'member'
      });
      isNew = true;
    }
    // Everyone who has the board open sees the new person (and the count) right away.
    if (isNew) req.app.get('io')?.to(`workspace:${workspace._id}`).emit('workspace:members-changed', { workspaceId: String(workspace._id), reason: 'joined' });

    res.status(200).json({
      success: true,
      message: 'Successfully joined workspace',
      workspace,
      membership
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Update workspace details
// @route   PUT /api/workspaces/:id
export const updateWorkspace = async (req, res, next) => {
  try {
    const { name, description, color, icon, settings } = req.body;

    const workspace = await Workspace.findById(req.params.id);
    if (!workspace) {
      return res.status(404).json({ success: false, message: 'Workspace not found' });
    }

    // Ensure user is owner or admin
    const membership = await WorkspaceMember.findOne({
      workspace: workspace._id,
      user: req.user._id
    });

    if (!membership || (membership.role !== 'owner' && membership.role !== 'admin')) {
      return res.status(403).json({ success: false, message: 'Not authorized to update workspace' });
    }

    const bad = (message) => res.status(400).json({ success: false, message });
    if (name !== undefined && (typeof name !== 'string' || !name.trim() || name.trim().length > 80)) return bad('Name must be 1 to 80 characters');
    if (description !== undefined && (typeof description !== 'string' || description.length > 500)) return bad('Description can be up to 500 characters');
    if (color !== undefined && !/^#[0-9a-fA-F]{6}$/.test(color)) return bad('Color must look like #aabbcc');
    if (icon !== undefined && (typeof icon !== 'string' || icon.length > 8)) return bad('Icon is too long');
    if (settings !== undefined && (typeof settings !== 'object' || settings === null)) return bad('Invalid settings');

    if (name) workspace.name = name.trim();
    if (description !== undefined) workspace.description = description;
    if (color) workspace.color = color;
    if (icon) workspace.icon = icon;
    if (settings) {
      // Only known switches, and only true/false.
      for (const key of ['allowGuestEdit', 'isPublic', 'membersCanEditBoard', 'membersCanSpeak', 'membersCanUseCamera']) {
        if (typeof settings[key] === 'boolean') workspace.settings = { ...workspace.settings?.toObject?.() ?? workspace.settings, [key]: settings[key] };
      }
    }

    await workspace.save();

    invalidateSettings(workspace._id);
    const live = effectiveSettings(workspace.settings);
    req.app.get('io')?.to(`workspace:${workspace._id}`).emit('workspace:updated', {
      workspaceId: String(workspace._id),
      name: workspace.name,
      settings: live
    });
    applySettingsToRoom(workspace._id, live).catch((err) => console.error('[huddle] permission sync failed:', err.message));

    res.status(200).json({
      success: true,
      workspace
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Leave workspace
// @route   POST /api/workspaces/:id/leave
export const leaveWorkspace = async (req, res, next) => {
  try {
    const workspace = await Workspace.findById(req.params.id);
    if (!workspace) {
      return res.status(404).json({ success: false, message: 'Workspace not found' });
    }

    if (workspace.owner.toString() === req.user._id.toString()) {
      return res.status(400).json({
        success: false,
        message: 'Owner cannot leave workspace. Please transfer ownership or delete the workspace.'
      });
    }

    await WorkspaceMember.findOneAndDelete({
      workspace: workspace._id,
      user: req.user._id
    });
    const io = req.app.get('io');
    if (io) await removeFromBoard(io, req.user._id, workspace._id);
    await removeParticipant(workspace._id, req.user._id);
    io?.to(`workspace:${workspace._id}`).emit('workspace:members-changed', { workspaceId: String(workspace._id), reason: 'left' });

    res.status(200).json({
      success: true,
      message: 'Successfully left the workspace'
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Delete workspace (owner only)
// @route   DELETE /api/workspaces/:id
export const deleteWorkspace = async (req, res, next) => {
  try {
    const workspace = await Workspace.findById(req.params.id);
    if (!workspace) {
      return res.status(404).json({ success: false, message: 'Workspace not found' });
    }

    if (!workspace.owner.equals(req.user._id) && req.membership.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Only the meeting owner or an admin can end it' });
    }

    await removeMeetingRoom(workspace, req.app.get('io'));
    res.status(200).json({
      success: true,
      message: 'Workspace and all associated resources deleted'
    });
  } catch (err) {
    next(err);
  }
};

export async function removeMeetingRoom(workspace, io) {
  const filter = { workspace: workspace._id };
  await disposeBoard(workspace._id);
  await Promise.all([
    Whiteboard.deleteMany(filter),
    Message.deleteMany(filter),
    Asset.deleteMany(filter),
    AIMessage.deleteMany(filter),
    Entry.deleteMany({ 'meeting.workspace': workspace._id }),
    AIConversation.deleteMany(filter)
  ]);
  await Workspace.findByIdAndDelete(workspace._id);
  await WorkspaceMember.deleteMany(filter);
  // Media cleanup is best effort. A slow video provider must not hold up room removal.
  void closeRoom(workspace._id);
  if (io) {
    io.to(`workspace:${workspace._id}`).emit('workspace:removed', { workspaceId: String(workspace._id) });
    io.in(`board:${workspace._id}`).socketsLeave(`board:${workspace._id}`);
    io.in(`workspace:${workspace._id}`).socketsLeave(`workspace:${workspace._id}`);
  }

}



