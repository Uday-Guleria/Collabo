import User from '../models/User.js';
import WorkspaceMember from '../models/WorkspaceMember.js';

// @desc    Search teammates by name or email
// @route   GET /api/users/search?q=query
export const searchUsers = async (req, res, next) => {
  try {
    const query = req.query.q;
    if (!query || query.trim().length < 2) {
      return res.status(200).json({ success: true, users: [] });
    }

    const safe = query.trim().slice(0, 50).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Only people who share a workspace with you (no directory of every account).
    const mine = await WorkspaceMember.find({ user: req.user._id }).distinct('workspace');
    const peers = await WorkspaceMember.find({ workspace: { $in: mine } }).distinct('user');
    const users = await User.find({
      _id: { $in: peers },
      $or: [
        { name: { $regex: safe, $options: 'i' } },
        { email: { $regex: safe, $options: 'i' } }
      ]
    })
      .select('name email avatar bio color')
      .limit(10);

    res.status(200).json({
      success: true,
      users
    });
  } catch (err) {
    next(err);
  }
};
