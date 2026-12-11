import express from 'express';
import mongoose from 'mongoose';
import Asset from '../models/Asset.js';
import { protect, isWorkspaceMember } from '../middleware/auth.js';

const router = express.Router({ mergeParams: true });
router.use(protect, isWorkspaceMember);

// Images are private to the workspace. The client fetches them with its login token.
router.get('/:assetId', async (req, res, next) => {
  try {
    const { workspaceId, assetId } = req.params;
    if (!mongoose.isValidObjectId(assetId)) return res.status(404).json({ success: false, message: 'Image not found' });
    const asset = await Asset.findOne({ _id: assetId, workspace: workspaceId });
    if (!asset) return res.status(404).json({ success: false, message: 'Image not found' });
    res.set({
      'Content-Type': asset.mime,
      'Content-Length': String(asset.size),
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; sandbox"
    });
    res.send(asset.data);
  } catch (err) {
    next(err);
  }
});

export default router;
