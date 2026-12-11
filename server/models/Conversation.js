import mongoose from 'mongoose';

const { Schema } = mongoose;
const person = { type: Schema.Types.ObjectId, ref: 'User', required: true };
const connection = new Schema({
  pair: { type: String, required: true, unique: true },
  sender: person,
  recipient: person,
  accepted: { type: Boolean, default: false }
}, { timestamps: true });
connection.index({ sender: 1 });
connection.index({ recipient: 1 });

const conversation = new Schema({
  directKey: { type: String, unique: true, sparse: true },
  name: String,
  members: [person]
}, { timestamps: true });
conversation.index({ members: 1 });

const entry = new Schema({
  conversation: { type: Schema.Types.ObjectId, required: true },
  sender: person,
  text: String,
  meeting: {
    type: new Schema({ workspace: Schema.Types.ObjectId, title: String, startsAt: Date, duration: Number }, { _id: false })
  }
}, { timestamps: true });
entry.index({ conversation: 1, _id: -1 });

export const Connection = mongoose.model('Connection', connection);
export const Conversation = mongoose.model('Conversation', conversation);
export const Entry = mongoose.model('ConversationEntry', entry);
