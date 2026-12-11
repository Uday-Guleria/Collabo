import mongoose from 'mongoose';
import { verifyToken } from '../utils/jwt.js';
import User from '../models/User.js';
import WorkspaceMember from '../models/WorkspaceMember.js';

// Protect routes - require valid JWT
export const protect = async (req, res, next) => {
  let token;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Not authorized to access this route, token missing'
    });
  }

  try {
    const decoded = verifyToken(token);
    const user = await User.findById(decoded.id).select('-password');
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'The user belonging to this token no longer exists'
      });
    }
    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      message: 'Not authorized, invalid token'
    });
  }
};

// Check if authenticated user is a member of the requested workspace
export const isWorkspaceMember = async (req, res, next) => {
  try {
    const workspaceId = req.params.workspaceId || req.params.id || req.body.workspaceId;

    if (!workspaceId) {
      return res.status(400).json({
        success: false,
        message: 'Workspace ID is required for access verification'
      });
    }

    if (!mongoose.isValidObjectId(workspaceId)) {
      return res.status(404).json({ success: false, message: 'Workspace not found' });
    }

    const membership = await WorkspaceMember.findOne({
      workspace: workspaceId,
      user: req.user._id
    });

    if (!membership) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You are not a member of this workspace'
      });
    }

    req.membership = membership;
    next();
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: 'Error verifying workspace membership',
      error: err.message
    });
  }
};
