import mongoose from 'mongoose';
import WorkspaceMember from '../models/WorkspaceMember.js';

export const isMember = async (userId, workspaceId) => {
  if (!mongoose.isValidObjectId(workspaceId) || !mongoose.isValidObjectId(userId)) return false;
  return !!(await WorkspaceMember.exists({ workspace: workspaceId, user: userId }));
};
