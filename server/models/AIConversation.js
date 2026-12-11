import mongoose from 'mongoose';

const aiConversationSchema = new mongoose.Schema(
  {
    workspace: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      index: true
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    title: {
      type: String,
      default: 'AI Collaboration Chat'
    }
  },
  {
    timestamps: true
  }
);

const AIConversation = mongoose.models.AIConversation || mongoose.model('AIConversation', aiConversationSchema);
export default AIConversation;
