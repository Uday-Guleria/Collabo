import mongoose from 'mongoose';
import crypto from 'crypto';

const workspaceSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Workspace name is required'],
      trim: true,
      maxlength: 60
    },
    description: {
      type: String,
      default: '',
      maxlength: 500
    },
    inviteCode: {
      type: String,
      unique: true,
      index: true
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    icon: {
      type: String,
      default: 'sparkles'
    },
    color: {
      type: String,
      default: '#6366f1'
    },
    settings: {
      allowGuestEdit: { type: Boolean, default: true },
      isPublic: { type: Boolean, default: false },
      // Owner controls: when off, only owners and admins can do it
      membersCanEditBoard: { type: Boolean, default: true },
      membersCanSpeak: { type: Boolean, default: true },
      membersCanUseCamera: { type: Boolean, default: true } // camera and screen share
    }
  },
  {
    timestamps: true
  }
);

// Auto-generate invite code on create
workspaceSchema.pre('save', function (next) {
  if (!this.inviteCode) {
    this.inviteCode = crypto.randomBytes(4).toString('hex').toUpperCase();
  }
  next();
});

const Workspace = mongoose.models.Workspace || mongoose.model('Workspace', workspaceSchema);
export default Workspace;
