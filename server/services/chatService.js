import mongoose from 'mongoose';
import Message, { MAX_MESSAGE_LENGTH } from '../models/Message.js';
import WorkspaceMember from '../models/WorkspaceMember.js';

const PAGE_DEFAULT = 30;
const PAGE_MAX = 50;
const CATCH_UP_MAX = 100;

const { ObjectId } = mongoose.Types;

const publicSender = (u) => ({ _id: String(u._id), name: u.name, color: u.color, avatar: u.avatar });

export const serialize = (msg, sender) => ({
  _id: String(msg._id),
  workspace: String(msg.workspace),
  sender: publicSender(sender || msg.sender),
  text: msg.text,
  clientId: msg.clientId || undefined,
  createdAt: msg.createdAt
});

export async function postMessage({ workspaceId, user, text, clientId }) {
  const clean = typeof text === 'string' ? text.trim() : '';
  if (!clean) return { error: 'Write something first' };
  if (clean.length > MAX_MESSAGE_LENGTH) return { error: `Messages can be up to ${MAX_MESSAGE_LENGTH} characters` };
  const cid = typeof clientId === 'string' && /^[\w-]{1,64}$/.test(clientId) ? clientId : undefined;

  if (cid) {
    const existing = await Message.findOne({ workspace: workspaceId, sender: user._id, clientId: cid });
    if (existing) return { message: serialize(existing, user), duplicate: true };
  }
  const msg = await Message.create({ workspace: workspaceId, sender: user._id, text: clean, clientId: cid });
  return { message: serialize(msg, user) };
}

// Newest page by default; `before` pages backwards; `after` catches up after a reconnect.
export async function listMessages(workspaceId, { before, after, limit } = {}) {
  const base = { workspace: workspaceId };

  if (after && ObjectId.isValid(after)) {
    const docs = await Message.find({ ...base, _id: { $gt: after } })
      .sort({ _id: 1 })
      .limit(CATCH_UP_MAX + 1)
      .populate('sender', 'name color avatar');
    return { messages: docs.slice(0, CATCH_UP_MAX).map((m) => serialize(m)), hasMore: docs.length > CATCH_UP_MAX };
  }

  const size = Math.min(Math.max(parseInt(limit, 10) || PAGE_DEFAULT, 1), PAGE_MAX);
  const query = before && ObjectId.isValid(before) ? { ...base, _id: { $lt: before } } : base;
  const docs = await Message.find(query)
    .sort({ _id: -1 })
    .limit(size + 1)
    .populate('sender', 'name color avatar');
  return {
    messages: docs.slice(0, size).reverse().map((m) => serialize(m)),
    hasMore: docs.length > size
  };
}

// Messages from other people newer than what the member has read (or than when they joined).
const unreadFor = async (member) => {
  const joined = ObjectId.createFromTime(Math.floor(new Date(member.joinedAt || Date.now()).getTime() / 1000));
  const read = member.chatReadUpTo && String(member.chatReadUpTo) > String(joined) ? member.chatReadUpTo : joined;
  return Message.countDocuments({
    workspace: member.workspace,
    _id: { $gt: read },
    sender: { $ne: member.user }
  });
};

export async function unreadCount(workspaceId, userId) {
  const member = await WorkspaceMember.findOne({ workspace: workspaceId, user: userId }).lean();
  return member ? unreadFor(member) : 0;
}

export async function unreadCounts(userId) {
  const members = await WorkspaceMember.find({ user: userId }).lean();
  const entries = await Promise.all(members.map(async (m) => [String(m.workspace), await unreadFor(m)]));
  return Object.fromEntries(entries);
}

// Move the read marker forward (never backwards) to a message that exists in this workspace.
export async function markRead(workspaceId, userId, upTo) {
  if (!ObjectId.isValid(upTo)) return false;
  if (!(await Message.exists({ _id: upTo, workspace: workspaceId }))) return false;
  await WorkspaceMember.updateOne(
    {
      workspace: workspaceId,
      user: userId,
      $or: [{ chatReadUpTo: null }, { chatReadUpTo: { $lt: new ObjectId(upTo) } }]
    },
    { $set: { chatReadUpTo: new ObjectId(upTo) } }
  );
  return true;
}

export async function otherMemberIds(workspaceId, exceptUserId) {
  const members = await WorkspaceMember.find({ workspace: workspaceId, user: { $ne: exceptUserId } })
    .select('user')
    .lean();
  return members.map((m) => String(m.user));
}
