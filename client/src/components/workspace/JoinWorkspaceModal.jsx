import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import Icon from '../ui/Icon';

const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#65765A]';

export default function JoinWorkspaceModal({ isOpen, onClose, onJoined, initialCode = '' }) {
  const [inviteCode, setInviteCode] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Opened from an invite link: the code arrives pre-filled.
  useEffect(() => {
    if (isOpen && initialCode) setInviteCode(initialCode.toUpperCase());
  }, [isOpen, initialCode]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!inviteCode.trim()) return;

    setError('');
    setLoading(true);

    try {
      const res = await api.post('/workspaces/join', {
        inviteCode: inviteCode.trim().toUpperCase()
      });

      if (res.success) {
        onJoined(res.workspace);
        onClose();
        setInviteCode('');
      }
    } catch (err) {
      setError(err.message || 'Invalid or expired invite code (Try COLLABO1)');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-5 select-none"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-lg border border-[#454f46] bg-[#29322b] p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-xl font-semibold tracking-tight text-[#F5F4EF]">Join a meeting</h2>
          <button className={`${button} p-1 text-[#c1c8bf]`} aria-label="Close dialog" onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-[#4b3028] border border-[#d85b40]/30 text-[#f1a18a] text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <label className="text-sm font-medium text-[#F5F4EF] block">
            8-character invite code
            <input
              name="name"
              required
              minLength={4}
              maxLength={12}
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
              placeholder="COLLABO1"
              className="mt-2 min-h-11 w-full rounded-lg border border-[#454f46] bg-[#303a32] px-3.5 font-mono tracking-widest uppercase text-sm text-[#F5F4EF] placeholder-[#7d8276] focus:border-[#65765A] focus:outline-none"
            />
          </label>

          <p className="mt-2 text-xs text-[#c1c8bf]">
            Enter the 8-character code sent by your team (e.g. COLLABO1).
          </p>

          <button
            type="submit"
            disabled={loading || !inviteCode.trim()}
            className={`${button} mt-6 w-full border border-[#76866d] bg-[#65765A] text-white hover:bg-[#52644a] font-semibold disabled:opacity-50`}
          >
            {loading ? 'Joining...' : 'Join meeting'}
            <Icon name="arrow" className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
