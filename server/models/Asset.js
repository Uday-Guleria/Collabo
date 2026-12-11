import mongoose from 'mongoose';

// Images that live on a board (AI-generated today). Stored in MongoDB so the app needs no
// separate file storage; served only to members of the workspace.
const assetSchema = new mongoose.Schema(
  {
    workspace: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    mime: { type: String, enum: ['image/png', 'image/jpeg', 'image/webp'], required: true },
    data: { type: Buffer, required: true },
    size: { type: Number, required: true },
    width: Number,
    height: Number,
    alt: { type: String, maxlength: 200 },
    source: { type: String, default: 'ai-image' }
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
assetSchema.index({ workspace: 1, createdAt: -1 });

export default mongoose.models.Asset || mongoose.model('Asset', assetSchema);
