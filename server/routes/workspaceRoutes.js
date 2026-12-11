import express from 'express';
import {
  createWorkspace,
  getUserWorkspaces,
  getWorkspaceById,
  joinByInviteCode,
  updateWorkspace,
  leaveWorkspace,
  deleteWorkspace
} from '../controllers/workspaceController.js';
import { protect, isWorkspaceMember } from '../middleware/auth.js';

const router = express.Router();

router.use(protect);

router.route('/')
  .post(createWorkspace)
  .get(getUserWorkspaces);

router.post('/join', joinByInviteCode);

router.route('/:id')
  .get(isWorkspaceMember, getWorkspaceById)
  .put(isWorkspaceMember, updateWorkspace)
  .delete(isWorkspaceMember, deleteWorkspace);

router.post('/:id/leave', isWorkspaceMember, leaveWorkspace);

export default router;
