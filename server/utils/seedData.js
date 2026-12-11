import User from '../models/User.js';
import Workspace from '../models/Workspace.js';
import WorkspaceMember from '../models/WorkspaceMember.js';
import Whiteboard from '../models/Whiteboard.js';
import AIConversation from '../models/AIConversation.js';
import AIMessage from '../models/AIMessage.js';

export const seedInitialData = async () => {
  try {
    const userCount = await User.countDocuments();
    if (userCount > 0) return; // Already seeded

    console.log('🌱 Seeding initial demo workspace & users...');

    // Create Demo Users
    const alex = await User.create({
      name: 'Alex Rivera',
      email: 'alex@collabo.dev',
      password: 'password123',
      bio: 'Full-stack developer & design system fanatic.',
      avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
      color: '#6366f1'
    });

    const sarah = await User.create({
      name: 'Sarah Chen',
      email: 'sarah@collabo.dev',
      password: 'password123',
      bio: 'Lead product architect & WebRTC explorer.',
      avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80',
      color: '#14b8a6'
    });

    const david = await User.create({
      name: 'David Kim',
      email: 'david@collabo.dev',
      password: 'password123',
      bio: 'Distributed systems & AI tooling engineer.',
      avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80',
      color: '#f59e0b'
    });

    // Create Featured Demo Workspace
    const workspace = await Workspace.create({
      name: 'Project Orion — Realtime Workspace',
      description: 'Next-gen collaborative whiteboard, live video huddles and AI brainstorm co-pilot.',
      owner: alex._id,
      color: '#6366f1',
      icon: 'sparkles',
      inviteCode: 'COLLABO1'
    });

    // Add members
    await WorkspaceMember.create({ workspace: workspace._id, user: alex._id, role: 'owner' });
    await WorkspaceMember.create({ workspace: workspace._id, user: sarah._id, role: 'admin' });
    await WorkspaceMember.create({ workspace: workspace._id, user: david._id, role: 'member' });

    // Prepopulate whiteboard with nice starter elements (sticky notes, shapes, connectors)
    const initialElements = [
      {
        id: 'el-title',
        type: 'text',
        x: 100,
        y: 80,
        text: '🚀 Project Orion: Real-Time Architecture',
        fontSize: 26,
        color: '#f8fafc',
        width: 480,
        height: 40
      },
      {
        id: 'el-note-1',
        type: 'sticky',
        x: 100,
        y: 150,
        width: 220,
        height: 180,
        color: '#fef08a',
        textColor: '#1e293b',
        text: '📌 Frontend Layer\n• Vite + React 18\n• Tailwind CSS\n• Custom 60fps Infinite Canvas Engine\n• WebRTC Media Mesh'
      },
      {
        id: 'el-note-2',
        type: 'sticky',
        x: 360,
        y: 150,
        width: 220,
        height: 180,
        color: '#bae6fd',
        textColor: '#1e293b',
        text: '⚡ Realtime Signaling\n• Socket.IO Rooms\n• Sub-millisecond cursor sync\n• Delta element sync\n• WebRTC SDP exchange'
      },
      {
        id: 'el-note-3',
        type: 'sticky',
        x: 620,
        y: 150,
        width: 220,
        height: 180,
        color: '#bbf7d0',
        textColor: '#1e293b',
        text: '🤖 AI Collaboration Co-pilot\n• Workspace context awareness\n• Auto-generates sprint tasks\n• Meeting summaries\n• Modular Gemini/Context Engine'
      },
      {
        id: 'el-rect-1',
        type: 'rectangle',
        x: 100,
        y: 370,
        width: 240,
        height: 120,
        strokeColor: '#6366f1',
        fillColor: 'rgba(99, 102, 241, 0.15)',
        strokeWidth: 3
      },
      {
        id: 'el-rect-text',
        type: 'text',
        x: 120,
        y: 415,
        text: 'Peer A (Browser Client)',
        fontSize: 16,
        color: '#818cf8',
        width: 200,
        height: 30
      },
      {
        id: 'el-arrow-1',
        type: 'arrow',
        x: 350,
        y: 430,
        endX: 470,
        endY: 430,
        color: '#14b8a6',
        strokeWidth: 3
      },
      {
        id: 'el-circle-1',
        type: 'circle',
        x: 480,
        y: 370,
        width: 140,
        height: 120,
        strokeColor: '#14b8a6',
        fillColor: 'rgba(20, 184, 166, 0.15)',
        strokeWidth: 3
      },
      {
        id: 'el-circle-text',
        type: 'text',
        x: 505,
        y: 415,
        text: 'P2P SRTP\nMedia Mesh',
        fontSize: 14,
        color: '#2dd4bf',
        width: 100,
        height: 40
      },
      {
        id: 'el-arrow-2',
        type: 'arrow',
        x: 630,
        y: 430,
        endX: 740,
        endY: 430,
        color: '#14b8a6',
        strokeWidth: 3
      },
      {
        id: 'el-rect-2',
        type: 'rectangle',
        x: 750,
        y: 370,
        width: 240,
        height: 120,
        strokeColor: '#6366f1',
        fillColor: 'rgba(99, 102, 241, 0.15)',
        strokeWidth: 3
      },
      {
        id: 'el-rect-text-2',
        type: 'text',
        x: 770,
        y: 415,
        text: 'Peer B (Browser Client)',
        fontSize: 16,
        color: '#818cf8',
        width: 200,
        height: 30
      }
    ];

    await Whiteboard.create({
      workspace: workspace._id,
      elements: initialElements,
      lastModifiedBy: alex._id,
      version: 1
    });

    // Create AI conversation & starter messages
    const aiConv = await AIConversation.create({
      workspace: workspace._id,
      user: alex._id,
      title: 'Project Orion AI Co-pilot'
    });

    await AIMessage.create({
      conversation: aiConv._id,
      workspace: workspace._id,
      role: 'assistant',
      content: `### 👋 Welcome to Project Orion!

I am your Collabo AI workspace co-pilot. I am aware of your active workspace notes and whiteboard elements.

Here is what we can do together:
1. **Brainstorm features** — ask me to brainstorm architecture or sprint items.
2. **Summarize notes** — generate bulleted decisions and action items.
3. **Turn ideas into tasks** — interactive checklists are automatically generated.

Feel free to ask a question or click any prompt chip below!`,
      actionableTasks: [
        { id: 'task-1', text: 'Explore whiteboard pan & zoom controls', completed: true },
        { id: 'task-2', text: 'Start or join a WebRTC video huddle', completed: false },
        { id: 'task-3', text: 'Invite teammates using invite code COLLABO1', completed: false }
      ]
    });

    console.log('✅ Demo workspace & seed data created successfully!');
  } catch (err) {
    console.error('Error seeding data:', err.message);
  }
};
