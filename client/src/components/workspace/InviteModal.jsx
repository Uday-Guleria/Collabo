import React, { useState } from 'react';
import { X, Copy, Check, Users, Share2, Link as LinkIcon } from 'lucide-react';

export default function InviteModal({ isOpen, onClose, workspace }) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  if (!isOpen || !workspace) return null;

  const inviteLink = `${window.location.origin}/dashboard?join=${workspace.inviteCode}`;

  const handleCopyCode = () => {
    navigator.clipboard.writeText(workspace.inviteCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(inviteLink);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm select-none">
      <div className="w-full max-w-md bg-[#0d1117] border border-white/10 rounded-lg p-6 shadow-2xl relative">
        <button
          onClick={onClose}
          className="absolute right-4 top-4 text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/5 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-md bg-brand-500/20 text-brand-400 flex items-center justify-center shadow-md">
            <Share2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-lg text-white">Invite Teammates</h3>
            <p className="text-xs text-slate-400">Share this code or link to collaborate in real-time</p>
          </div>
        </div>

        <div className="space-y-4">
          {/* Invite Code Box */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">Workspace Invite Code</label>
            <div className="flex items-center justify-between p-3 rounded-md bg-slate-900 border border-white/10">
              <span className="font-mono text-base font-bold text-brand-300 tracking-widest pl-1">
                {workspace.inviteCode}
              </span>
              <button
                onClick={handleCopyCode}
                className="px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-500 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors shadow-sm"
              >
                {copiedCode ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-white" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Code</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Direct Share Link Box */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">Direct Share Link</label>
            <div className="flex items-center justify-between p-2.5 rounded-md bg-slate-900 border border-white/10">
              <span className="text-xs text-slate-400 truncate pr-2 max-w-[260px] font-mono">
                {inviteLink}
              </span>
              <button
                onClick={handleCopyLink}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/5 transition-colors"
                title="Copy Link"
              >
                {copiedLink ? <Check className="w-4 h-4 text-emerald-400" /> : <LinkIcon className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>

        <div className="mt-6 pt-4 border-t border-white/5 text-center">
          <p className="text-[11px] text-slate-400">
            Anyone with this code can join the infinite canvas, video huddle, and AI co-pilot session.
          </p>
        </div>
      </div>
    </div>
  );
}
