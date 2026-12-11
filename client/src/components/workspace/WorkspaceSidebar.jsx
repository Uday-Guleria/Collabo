import React, { useState } from 'react';
import {
  Users,
  UserPlus,
  Bot,
  Copy,
  Check,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Trash2,
  Sparkles,
  Shield,
  Layers,
  Circle
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export default function WorkspaceSidebar({
  workspace,
  members = [],
  onlineUserIds = new Set(),
  isOpen,
  onToggle,
  onOpenInvite,
  onOpenAI,
  isAIOpen,
  onDeleteWorkspace,
  onLeaveWorkspace
}) {
  const { user } = useAuth();
  const [copied, setCopied] = useState(false);

  const isOwner = workspace?.owner?._id === user?._id || workspace?.owner === user?._id;

  const handleCopyCode = () => {
    if (!workspace?.inviteCode) return;
    navigator.clipboard.writeText(workspace.inviteCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <>
      {/* Toggle button when closed */}
      {!isOpen && (
        <button
          onClick={onToggle}
          title="Open Workspace Menu"
          className="absolute top-16 left-3 z-30 p-2 rounded-md bg-[#0d1117]/90 hover:bg-[#131822] border border-white/10 text-slate-300 hover:text-white shadow-xl backdrop-blur-md transition-all"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      )}

      {/* Expanded Sidebar Drawer */}
      <aside
        className={`absolute top-0 bottom-0 left-0 z-30 w-72 bg-[#0d1117]/95 border-r border-white/10 shadow-2xl backdrop-blur-2xl flex flex-col transition-transform duration-200 select-none ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Workspace Brand & Header */}
        <div className="p-4 border-b border-white/10 flex items-center justify-between bg-[#131822]">
          <div className="flex items-center gap-2.5 truncate">
            <div
              className="w-8 h-8 rounded-md flex items-center justify-center font-bold text-white text-xs shadow-md shrink-0"
              style={{ backgroundColor: workspace?.color || '#6366f1' }}
            >
              {workspace?.name?.charAt(0) || 'W'}
            </div>
            <div className="truncate">
              <h2 className="text-xs font-bold text-white truncate">{workspace?.name}</h2>
              <span className="text-[10px] text-slate-400 capitalize">{workspace?.description || 'Active Workspace'}</span>
            </div>
          </div>

          <button
            onClick={onToggle}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>

        {/* Invite Code Quick Pill */}
        <div className="p-4 border-b border-white/5">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
            <span className="text-[10px] uppercase font-bold tracking-wider">Invite Code</span>
            <button
              onClick={onOpenInvite}
              className="text-[10px] text-brand-400 hover:text-brand-300 font-medium"
            >
              Share link
            </button>
          </div>
          <div className="flex items-center justify-between p-2 rounded-md bg-slate-900 border border-white/5">
            <span className="font-mono text-xs font-bold text-white tracking-widest pl-1">
              {workspace?.inviteCode || '------'}
            </span>
            <button
              onClick={handleCopyCode}
              className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
              title="Copy Code"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Action Controls */}
        <div className="p-3 border-b border-white/5 space-y-1">
          <button
            onClick={onOpenAI}
            className={`w-full p-2.5 rounded-md border text-xs font-semibold flex items-center gap-2.5 transition-all ${
              isAIOpen
                ? 'bg-purple-600/20 border-purple-500/50 text-purple-300 shadow-sm'
                : 'bg-slate-900/60 border-white/5 text-slate-300 hover:text-white hover:bg-white/5'
            }`}
          >
            <Bot className="w-4 h-4 text-purple-400" />
            <span>AI Collaboration Co-pilot</span>
            <span className="ml-auto text-[9px] bg-purple-500/20 text-purple-300 px-1.5 py-0.5 rounded font-mono">
              AI
            </span>
          </button>

          <button
            onClick={onOpenInvite}
            className="w-full p-2.5 rounded-md bg-slate-900/60 hover:bg-white/5 border border-white/5 text-xs font-medium text-slate-300 hover:text-white flex items-center gap-2.5 transition-colors"
          >
            <UserPlus className="w-4 h-4 text-accent-teal" />
            <span>Invite Collaborators</span>
          </button>
        </div>

        {/* Teammates List */}
        <div className="flex-1 overflow-y-auto p-4">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-3">
            <span>Members ({members.length})</span>
            <span className="text-emerald-400 font-mono text-[10px] flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse-dot" />
              {onlineUserIds.size} online
            </span>
          </div>

          <div className="space-y-2">
            {members.map((member) => {
              const u = member.user || {};
              const isOnline = onlineUserIds.has(u._id) || u._id === user?._id;

              return (
                <div
                  key={member._id || u._id}
                  className="flex items-center justify-between p-2 rounded-md hover:bg-white/5 transition-colors"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="relative">
                      <div
                        className="w-7 h-7 rounded-lg overflow-hidden flex items-center justify-center font-bold text-xs text-white"
                        style={{ backgroundColor: u.color || '#6366f1' }}
                      >
                        {u.avatar ? (
                          <img src={u.avatar} alt={u.name} className="w-full h-full object-cover" />
                        ) : (
                          u.name?.charAt(0) || 'U'
                        )}
                      </div>
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full border border-[#0d1117] ${
                          isOnline ? 'bg-emerald-400' : 'bg-slate-600'
                        }`}
                      />
                    </div>

                    <div>
                      <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                        <span className="truncate max-w-[110px]">{u.name}</span>
                        {u._id === user?._id && (
                          <span className="text-[9px] text-slate-400 font-normal">(you)</span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400 capitalize">{member.role || 'Member'}</div>
                    </div>
                  </div>

                  <span
                    className={`text-[9px] px-1.5 py-0.5 rounded font-mono ${
                      member.role === 'owner'
                        ? 'bg-brand-500/10 text-brand-400 border border-brand-500/20'
                        : 'text-slate-500'
                    }`}
                  >
                    {member.role === 'owner' ? 'Owner' : ''}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Actions: Leave / Delete */}
        <div className="p-3 border-t border-white/5 bg-[#131822]">
          {isOwner ? (
            <button
              onClick={onDeleteWorkspace}
              className="w-full p-2 rounded-md text-xs font-semibold text-rose-400 hover:text-white hover:bg-rose-600/20 transition-colors flex items-center justify-center gap-2"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Workspace
            </button>
          ) : (
            <button
              onClick={onLeaveWorkspace}
              className="w-full p-2 rounded-md text-xs font-semibold text-amber-400 hover:text-white hover:bg-amber-600/20 transition-colors flex items-center justify-center gap-2"
            >
              <LogOut className="w-3.5 h-3.5" />
              Leave Workspace
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
