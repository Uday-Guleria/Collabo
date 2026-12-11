import express from 'express';
import { getHuddleToken, getHuddleStatus, muteParticipant, removeFromHuddle, muteAll, endHuddle } from '../controllers/huddleController.js';
import { protect, isWorkspaceMember } from '../middleware/auth.js';

const router = express.Router({ mergeParams: true });

router.use(protect);
router.use(isWorkspaceMember);
router.get('/', getHuddleStatus);
router.post('/token', getHuddleToken);
router.post('/mute-all', muteAll);
router.post('/end', endHuddle);
router.post('/participants/:identity/mute', muteParticipant);
router.post('/participants/:identity/remove', removeFromHuddle);

export default router;
