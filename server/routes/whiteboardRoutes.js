import express from 'express';
import { getWhiteboard } from '../controllers/whiteboardController.js';
import { protect, isWorkspaceMember } from '../middleware/auth.js';

const router = express.Router({ mergeParams: true });

router.use(protect);
router.use(isWorkspaceMember);
router.get('/', getWhiteboard);

export default router;
