import React, { useState, useEffect, useRef } from 'react';
import api from '../../services/api';
import {
  Bot,
  Sparkles,
  Send,
  Trash2,
  X,
  CheckSquare,
  Square,
  PlusCircle,
  Lightbulb,
  FileText,
  ListTodo,
  Layers,
  ChevronRight
} from 'lucide-react';

const QUICK_PROMPTS = [
  { icon: Lightbulb, label: 'Brainstorm Ideas', prompt: 'Brainstorm 3 high-impact features and architectural improvements for this workspace.' },
  { icon: FileText, label: 'Summarize Workspace', prompt: 'Summarize the current whiteboard elements, architecture, and discussion points.' },
  { icon: ListTodo, label: 'Generate Tasks', prompt: 'Break down our current workspace ideas into an actionable sprint checklist with priorities.' },
  { icon: Sparkles, label: 'Explain WebRTC', prompt: 'Explain the real-time WebRTC peer mesh and Socket.IO signaling flow used in Collabo.' }
];

export default function AIAssistantDrawer({
  isOpen,
  onClose,
  workspaceId,
  workspaceName,
  elementCount = 0,
  onAddStickyToBoard
}) {
  const [messages, setMessages] = useState([]);
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef(null);

  // Fetch conversation messages
  const fetchMessages = async () => {
    try {
      const res = await api.get(`/workspaces/${workspaceId}/ai/messages`);
      if (res.success) {
        setMessages(res.messages || []);
      }
    } catch (err) {
      console.error('Failed to load AI messages:', err);
    }
  };

  useEffect(() => {
    if (isOpen && workspaceId) {
      fetchMessages();
    }
  }, [isOpen, workspaceId]);

  // Scroll to bottom on message update
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const handleSendMessage = async (textToSend) => {
    const query = textToSend || prompt;
    if (!query.trim() || loading) return;

    setPrompt('');
    setLoading(true);

    // Optimistically append user message
    const tempUserMsg = {
      _id: `temp-${Date.now()}`,
      role: 'user',
      content: query.trim()
    };
    setMessages((prev) => [...prev, tempUserMsg]);

    try {
      const res = await api.post(`/workspaces/${workspaceId}/ai/chat`, {
        prompt: query.trim()
      });

      if (res.success && res.assistantMessage) {
        setMessages((prev) => [
          ...prev.filter((m) => m._id !== tempUserMsg._id),
          res.userMessage,
          res.assistantMessage
        ]);
      }
    } catch (err) {
      console.error('AI chat failed:', err);
      setMessages((prev) => [
        ...prev,
        {
          _id: `err-${Date.now()}`,
          role: 'assistant',
          content: '⚠️ Failed to get AI response: ' + (err.message || 'Network error')
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleClearHistory = async () => {
    if (!window.confirm('Clear AI conversation history?')) return;
    try {
      await api.post(`/workspaces/${workspaceId}/ai/clear`);
      setMessages([]);
    } catch (err) {
      console.error('Failed to clear chat:', err);
    }
  };

  // Toggle checklist item
  const handleToggleTask = (msgIndex, taskId) => {
    setMessages((prev) =>
      prev.map((msg, i) => {
        if (i === msgIndex && msg.actionableTasks) {
          return {
            ...msg,
            actionableTasks: msg.actionableTasks.map((t) =>
              t.id === taskId ? { ...t, completed: !t.completed } : t
            )
          };
        }
        return msg;
      })
    );
  };

  if (!isOpen) return null;

  return (
    <aside className="fixed inset-y-0 right-0 z-40 w-full sm:w-[420px] bg-[#0d1117]/95 border-l border-white/10 shadow-2xl backdrop-blur-2xl flex flex-col animate-in slide-in-from-right duration-200">
      {/* Top Header */}
      <div className="h-14 px-5 border-b border-white/10 flex items-center justify-between shrink-0 bg-[#131822]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-md bg-gradient-to-tr from-purple-600 to-brand-500 flex items-center justify-center text-white shadow-md">
            <Bot className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
              Collabo Co-pilot
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-purple-500/20 text-purple-300 font-normal">
                AI Assistant
              </span>
            </h3>
            <p className="text-[10px] text-slate-400">Context: {elementCount} board elements</p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            title="Clear Chat History"
            onClick={handleClearHistory}
            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            title="Close Assistant"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 && !loading && (
          <div className="text-center py-8 px-4">
            <div className="w-12 h-12 rounded-lg bg-purple-500/10 text-purple-400 flex items-center justify-center mx-auto mb-3">
              <Sparkles className="w-6 h-6" />
            </div>
            <h4 className="font-bold text-sm text-white mb-1">Collaborative AI Assistant</h4>
            <p className="text-xs text-slate-400 mb-6 leading-relaxed">
              Ask questions, brainstorm features, or summarize notes. I am aware of this workspace's elements and members.
            </p>

            <div className="space-y-2 text-left">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                Quick Prompts:
              </span>
              {QUICK_PROMPTS.map((qp, i) => {
                const Icon = qp.icon;
                return (
                  <button
                    key={i}
                    onClick={() => handleSendMessage(qp.prompt)}
                    className="w-full p-2.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-white/5 hover:border-purple-500/30 text-left text-xs text-slate-300 hover:text-white transition-all flex items-center gap-2.5 group"
                  >
                    <Icon className="w-4 h-4 text-purple-400 shrink-0 group-hover:scale-110 transition-transform" />
                    <span className="font-medium truncate">{qp.label}</span>
                    <ChevronRight className="w-3.5 h-3.5 ml-auto text-slate-500 group-hover:text-purple-400" />
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {messages.map((msg, i) => (
          <div
            key={msg._id || i}
            className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[90%] rounded-lg px-4 py-3 text-xs leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-brand-600 text-white shadow-glow-brand rounded-br-sm'
                  : 'bg-[#161b26] border border-white/10 text-slate-200 rounded-bl-sm shadow-md'
              }`}
            >
              {/* Formatted Markdown rendering */}
              <div className="whitespace-pre-wrap font-sans space-y-1.5 selection:bg-purple-500">
                {msg.content}
              </div>

              {/* Actionable Interactive Tasks Checklist */}
              {msg.actionableTasks && msg.actionableTasks.length > 0 && (
                <div className="mt-3 pt-3 border-t border-white/10 space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-purple-300 flex items-center justify-between">
                    <span>Generated Tasks ({msg.actionableTasks.length})</span>
                    {onAddStickyToBoard && (
                      <button
                        onClick={() => {
                          const noteText = msg.actionableTasks
                            .map((t) => `• ${t.text}`)
                            .join('\n');
                          onAddStickyToBoard(noteText);
                        }}
                        className="text-[10px] text-purple-400 hover:text-purple-300 flex items-center gap-1"
                        title="Add as Sticky Note on Whiteboard"
                      >
                        <PlusCircle className="w-3 h-3" />
                        Add to Board
                      </button>
                    )}
                  </div>

                  <div className="space-y-1">
                    {msg.actionableTasks.map((task) => (
                      <div
                        key={task.id}
                        onClick={() => handleToggleTask(i, task.id)}
                        className="flex items-center gap-2 p-1 rounded hover:bg-white/5 cursor-pointer text-[11px]"
                      >
                        {task.completed ? (
                          <CheckSquare className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        ) : (
                          <Square className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        )}
                        <span className={task.completed ? 'line-through text-slate-500' : 'text-slate-200'}>
                          {task.text}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex items-center gap-2 text-xs text-purple-400 bg-[#161b26] border border-white/10 px-4 py-3 rounded-lg w-fit">
            <div className="w-4 h-4 border-2 border-purple-400/20 border-t-purple-400 rounded-full animate-spin" />
            <span>Collabo AI is thinking...</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Quick Chips Bar when active */}
      {messages.length > 0 && (
        <div className="px-3 py-1.5 border-t border-white/5 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0 bg-[#090b10]">
          {QUICK_PROMPTS.map((qp, i) => (
            <button
              key={i}
              onClick={() => handleSendMessage(qp.prompt)}
              className="px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-[10px] text-slate-300 hover:text-white whitespace-nowrap border border-white/5"
            >
              {qp.label}
            </button>
          ))}
        </div>
      )}

      {/* Input box */}
      <div className="p-3 border-t border-white/10 bg-[#131822] shrink-0">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendMessage();
          }}
          className="relative flex items-center"
        >
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Ask AI co-pilot about this workspace..."
            className="w-full pl-3.5 pr-10 py-2.5 bg-slate-900 border border-white/10 rounded-md text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500"
          />
          <button
            type="submit"
            disabled={!prompt.trim() || loading}
            className="absolute right-2 p-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white disabled:opacity-40 transition-colors shadow-sm"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>
    </aside>
  );
}
