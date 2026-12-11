import mongoose from 'mongoose';

export const MAX_MESSAGE_LENGTH = 2000;

const messageSchema = new mongoose.Schema(
  {
    workspace: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    text: { type: String, required: true, trim: true, maxlength: MAX_MESSAGE_LENGTH },
    // Chosen by the sending client so a retry after a dropped connection can't post twice.
    clientId: { type: String, maxlength: 64 }
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

messageSchema.index({ workspace: 1, _id: -1 }); // history, newest first
messageSchema.index({ workspace: 1, sender: 1, clientId: 1 }); // duplicate-send lookup

export default mongoose.models.Message || mongoose.model('Message', messageSchema);
