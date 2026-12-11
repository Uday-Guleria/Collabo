import express from 'express';
import { getMessages, getStatus, sendMessage, generateImage, clearChat } from '../controllers/aiController.js';
import { protect, isWorkspaceMember } from '../middleware/auth.js';

const router = express.Router({ mergeParams: true });

router.use(protect);
router.use(isWorkspaceMember);

router.get('/status', getStatus);
router.get('/messages', getMessages);
router.post('/chat', sendMessage);
router.post('/image', generateImage);
router.post('/clear', clearChat);

export default router;
