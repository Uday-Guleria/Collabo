import express from 'express';
import mongoose from 'mongoose';
import { protect } from '../middleware/auth.js';
import User from '../models/User.js';
import Workspace from '../models/Workspace.js';
import WorkspaceMember from '../models/WorkspaceMember.js';
import Whiteboard from '../models/Whiteboard.js';
import { Connection, Conversation, Entry } from '../models/Conversation.js';

const router = express.Router();
router.use(protect);
const route = fn => (req, res, next) => fn(req, res).catch(next);
const key = (a, b) => [String(a), String(b)].sort().join(':');
const clean = value => typeof value === 'string' ? value.trim() : '';
const fail = (res, status, message) => res.status(status).json({ message });

router.get('/', route(async (req, res) => {
  const id = req.user._id;
  const [connections, chats] = await Promise.all([
    Connection.find({ $or: [{ sender: id }, { recipient: id }] }).populate('sender recipient', 'name email'),
    Conversation.find({ members: id }).populate('members', 'name').lean()
  ]);
  // One indexed lookup per conversation retrieves only its most recent entry.
  const previews = await Conversation.aggregate([
    { $match: { members: id } },
    { $lookup: { from: Entry.collection.name, localField: '_id', foreignField: 'conversation',
      pipeline: [{ $sort: { _id: -1 } }, { $limit: 1 }, { $project: { text: { $substrCP: [{ $ifNull: ['$text', ''] }, 0, 120] }, 'meeting.title': 1, createdAt: 1 } }], as: 'recent' } },
    { $project: { latest: { $first: '$recent' } } }
  ]);
  const latest = new Map(previews.map(row => [String(row._id), row.latest]));
  for (const chat of chats) chat.latest = latest.get(String(chat._id));
  const activity = chat => chat.latest?.createdAt || chat.createdAt;
  chats.sort((a, b) => activity(b) - activity(a));
  res.json({ connections, chats });
}));

router.post('/connections', route(async (req, res) => {
  const recipient = await User.findOne({ email: clean(req.body.email).toLowerCase() });
  if (!recipient) return fail(res, 404, 'No account matches that email.');
  if (recipient.id === req.user.id) return fail(res, 400, 'Enter another person’s email.');
  const pair = key(recipient.id, req.user.id);
  const result = await Connection.updateOne({ pair }, { $setOnInsert: { sender: req.user._id, recipient: recipient._id } }, { upsert: true });
  if (!result.upsertedCount) return fail(res, 409, 'You already have a connection or pending request with this person.');
  res.status(201).json({ success: true });
}));

router.post('/connections/:id', route(async (req, res) => {
  const filter = { _id: req.params.id, recipient: req.user._id, accepted: false };
  const action = req.body.action;
  if (!['accept', 'decline'].includes(action)) return fail(res, 400, 'Choose accept or decline.');
  const request = action === 'accept' ? await Connection.findOneAndUpdate(filter, { accepted: true }) : await Connection.findOneAndDelete(filter);
  if (!request) return fail(res, 404, 'Pending request not found.');
  res.json({ success: true });
}));

router.post('/chats', route(async (req, res) => {
  const { members } = req.body;
  if (!Array.isArray(members) || !members.length || members.some(id => !mongoose.isObjectIdOrHexString(id))) return fail(res, 400, 'Choose connections for this chat.');
  const ids = [...new Set(members)];
  const pairs = ids.map(id => key(id, req.user.id));
  if (await Connection.countDocuments({ pair: { $in: pairs }, accepted: true }) !== ids.length) return fail(res, 403, 'Choose accepted connections.');
  const data = { members: [req.user._id, ...ids] };
  let chat;
  if (ids.length === 1 && req.body.kind !== 'group') {
    chat = await Conversation.findOneAndUpdate({ directKey: pairs[0] }, { $setOnInsert: data }, { upsert: true, new: true });
  } else {
    const name = clean(req.body.name);
    if (!name || name.length > 60) return fail(res, 400, 'Give the group a name of up to 60 characters.');
    chat = await Conversation.create({ ...data, name });
  }
  res.json({ id: chat.id });
}));

router.use('/chats/:id', async (req, res, next) => {
  try {
    req.chat = await Conversation.findOne({ _id: req.params.id, members: req.user._id });
    if (!req.chat) return fail(res, 404, 'Chat not found.');
    next();
  } catch (error) { next(error); }
});

router.get('/chats/:id', route(async (req, res) => {
  const filter = { conversation: req.chat._id };
  if (req.query.before) filter._id = { $lt: req.query.before };
  const entries = await Entry.find(filter).sort({ _id: -1 }).limit(51).populate('sender', 'name');
  res.json({ more: entries.length > 50, entries: entries.slice(0, 50).reverse() });
}));

router.post('/chats/:id/messages', route(async (req, res) => {
  const text = clean(req.body.text);
  if (!text || text.length > 4000) return fail(res, 400, 'Enter a message of up to 4,000 characters.');
  await Entry.create({ conversation: req.chat._id, sender: req.user._id, text });
  res.status(201).json({ success: true });
}));

router.post('/chats/:id/meetings', route(async (req, res) => {
  const scheduled = req.body.startsAt !== undefined;
  const startsAt = scheduled ? new Date(req.body.startsAt) : new Date();
  const title = scheduled ? clean(req.body.title) : req.chat.name || 'Chat meeting';
  const duration = scheduled ? req.body.duration : undefined;
  if (!title || title.length > 60 || (scheduled && (!Number.isFinite(startsAt.getTime()) || startsAt <= new Date() || !Number.isSafeInteger(duration) || duration < 1))) {
    return fail(res, 400, 'Enter a title, future start time and duration in whole minutes.');
  }
  const workspace = await Workspace.create({ name: title, owner: req.user._id });
  try {
    await WorkspaceMember.insertMany(req.chat.members.map(user => ({
      workspace: workspace._id, user, role: user.equals(req.user._id) ? 'owner' : 'member'
    })));
    await Whiteboard.create({ workspace: workspace._id, lastModifiedBy: req.user._id });
    await Entry.create({ conversation: req.chat._id, sender: req.user._id, meeting: { workspace: workspace._id, title, startsAt, duration } });
  } catch (error) {
    await Promise.all([WorkspaceMember.deleteMany({ workspace: workspace._id }), Whiteboard.deleteOne({ workspace: workspace._id }), Workspace.deleteOne({ _id: workspace._id })]);
    throw error;
  }
  res.status(201).json({ workspace: workspace._id });
}));
export default router;


