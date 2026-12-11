import mongoose from 'mongoose';

const aiMessageSchema = new mongoose.Schema(
  {
    conversation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AIConversation',
      required: true,
      index: true
    },
    workspace: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      index: true
    },
    role: {
      type: String,
      enum: ['user', 'assistant', 'system'],
      required: true
    },
    content: {
      type: String,
      required: true
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    actionableTasks: [
      {
        id: String,
        text: String,
        completed: { type: Boolean, default: false }
      }
    ]
  },
  {
    timestamps: true
  }
);

const AIMessage = mongoose.models.AIMessage || mongoose.model('AIMessage', aiMessageSchema);
export default AIMessage;
