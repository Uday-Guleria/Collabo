import React, { useState } from 'react';
import api from '../../services/api';
import Icon from '../ui/Icon';

const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#65765A]';

export default function CreateWorkspaceModal({ isOpen, onClose, onCreated }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState('#65765A');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;

    setError('');
    setLoading(true);

    try {
      const res = await api.post('/workspaces', {
        name: name.trim(),
        description: description.trim(),
        color
      });

      if (res.success) {
        onCreated(res.workspace);
        onClose();
        setName('');
        setDescription('');
      }
    } catch (err) {
      setError(err.message || 'Failed to create workspace');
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
          <h2 className="text-xl font-semibold tracking-tight text-[#F5F4EF]">Create board</h2>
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
            Workspace name
            <input
              name="name"
              required
              minLength={2}
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Something worth making"
              className="mt-2 min-h-11 w-full rounded-lg border border-[#454f46] bg-[#303a32] px-3.5 text-sm text-[#F5F4EF] placeholder-[#7d8276] focus:border-[#65765A] focus:outline-none"
            />
          </label>

          <label className="mt-4 block text-sm font-medium text-[#F5F4EF]">
            Description
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What are we working on?"
              className="mt-2 w-full rounded-lg border border-[#454f46] bg-[#303a32] p-3 text-sm text-[#F5F4EF] placeholder-[#7d8276] focus:border-[#65765A] focus:outline-none"
            />
          </label>

          <div className="mt-4 flex items-center justify-between text-sm">
            <span className="text-[#F5F4EF]">Theme color</span>
            <div className="flex items-center gap-2">
              {['#65765A', '#94a789', '#c6a15b', '#3b82f6', '#8b5cf6'].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`h-6 w-6 rounded-full transition-transform ${
                    color === c ? 'scale-125 ring-2 ring-white ring-offset-2 ring-offset-[#29322b]' : 'hover:scale-110'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || !name.trim()}
            className={`${button} mt-6 w-full border border-[#76866d] bg-[#65765A] text-white hover:bg-[#52644a] font-semibold disabled:opacity-50`}
          >
            {loading ? 'Creating...' : 'Create workspace'}
          </button>
        </form>
      </div>
    </div>
  );
}
