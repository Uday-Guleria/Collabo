import express from 'express';
import { protect, isWorkspaceMember } from '../middleware/auth.js';
import { listMessages, unreadCount, unreadCounts, markRead } from '../services/chatService.js';

// /api/workspaces/:workspaceId/chat
export const workspaceChatRoutes = express.Router({ mergeParams: true });
workspaceChatRoutes.use(protect, isWorkspaceMember);

// Sending happens over the socket ("chat:send"); REST is for history and read markers.
workspaceChatRoutes.get('/', async (req, res, next) => {
  try {
    const { before, after, limit } = req.query;
    const { messages, hasMore } = await listMessages(req.params.workspaceId, { before, after, limit });
    const unread = await unreadCount(req.params.workspaceId, req.user._id);
    res.status(200).json({ success: true, messages, hasMore, unread });
  } catch (err) {
    next(err);
  }
});

workspaceChatRoutes.post('/read', async (req, res, next) => {
  try {
    const ok = await markRead(req.params.workspaceId, req.user._id, req.body?.upTo);
    if (!ok) return res.status(400).json({ success: false, message: 'Unknown message' });
    res.status(200).json({ success: true, unread: await unreadCount(req.params.workspaceId, req.user._id) });
  } catch (err) {
    next(err);
  }
});

// /api/chat/unread: unread counts for every workspace you belong to (sidebar badges)
export const chatSummaryRoutes = express.Router();
chatSummaryRoutes.use(protect);
chatSummaryRoutes.get('/unread', async (req, res, next) => {
  try {
    res.status(200).json({ success: true, counts: await unreadCounts(req.user._id) });
  } catch (err) {
    next(err);
  }
});
