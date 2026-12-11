import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Icon from '../components/ui/Icon';
import Avatar from '../components/ui/Avatar';

const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#65765A]';

export default function Profile() {
  const { user, updateProfile, logout } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState(user?.name || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [color, setColor] = useState(user?.color || '#d85b40');
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setSaved(false);

    try {
      await updateProfile({ name, bio, color });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#202722] text-[#F5F4EF] font-sans selection:bg-[#714330] flex flex-col">
      {/* Header */}
      <header className="flex min-h-[74px] items-center justify-between border-b border-[#454f46] bg-[#29322b] px-6">
        <button
          onClick={() => navigate('/dashboard')}
          className="flex items-center gap-2.5 text-[25px] font-extrabold tracking-[-1.2px]"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#65765A] text-white">
            <Icon name="bolt" />
          </span>
          <span>collabo</span>
          <span className="text-[#d6ab98]">.</span>
        </button>

        <button
          onClick={() => navigate('/dashboard')}
          className={`${button} border border-[#454f46] bg-[#303a32] text-xs`}
        >
          <Icon name="arrow" className="h-4 w-4 rotate-180" />
          Back to Overview
        </button>
      </header>

      {/* Main Container */}
      <main className="max-w-3xl w-full mx-auto p-6 md:p-12 flex-1">
        <p className="text-sm text-[#c1c8bf]">Your identity across boards.</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#F5F4EF]">Account settings</h1>

        {saved && (
          <div className="mt-4 p-3 rounded-lg bg-[#34402e] border border-[#4b5940] text-[#bccda9] text-xs flex items-center gap-2">
            <Icon name="check" className="h-4 w-4" />
            <span>Profile changes saved successfully!</span>
          </div>
        )}

        <div className="mt-8 rounded-lg border border-[#454f46] bg-[#29322b] p-6 md:p-8">
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="flex items-center gap-4 pb-6 border-b border-[#454f46]">
              <div
                style={{ background: color }}
                className="h-16 w-16 rounded-full inline-flex items-center justify-center text-xl font-bold text-[#514b44] shadow-sm"
              >
                {name
                  ?.split(' ')
                  .map((n) => n[0])
                  .join('')
                  .substring(0, 2)
                  .toUpperCase() || 'U'}
              </div>
              <div>
                <h3 className="font-semibold text-lg text-[#F5F4EF]">{name || 'Your Name'}</h3>
                <p className="text-xs text-[#c1c8bf]">{user?.email}</p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#c1c8bf] mb-1.5 uppercase tracking-wider">
                Full name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="min-h-11 w-full rounded-lg border border-[#454f46] bg-[#303a32] px-3.5 text-sm text-[#F5F4EF] placeholder-[#7d8276] focus:border-[#65765A] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#c1c8bf] mb-1.5 uppercase tracking-wider">
                Email address (read-only)
              </label>
              <input
                type="text"
                disabled
                value={user?.email || ''}
                className="min-h-11 w-full rounded-lg border border-[#454f46] bg-[#252e28] px-3.5 text-sm text-[#7d8276] cursor-not-allowed"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#c1c8bf] mb-1.5 uppercase tracking-wider">
                Bio
              </label>
              <textarea
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="A little about your role and focus..."
                className="w-full rounded-lg border border-[#454f46] bg-[#303a32] p-3.5 text-sm text-[#F5F4EF] placeholder-[#7d8276] focus:border-[#65765A] focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <div>
                <span className="block text-xs font-semibold text-[#c1c8bf] uppercase tracking-wider">
                  Signature cursor color
                </span>
                <span className="text-xs text-[#7d8276]">Teammates see this color on the live canvas</span>
              </div>
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="h-10 w-14 rounded bg-transparent border-none cursor-pointer"
              />
            </div>

            <div className="pt-4 border-t border-[#454f46] flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  logout();
                  navigate('/');
                }}
                className={`${button} text-[#f1a18a] hover:bg-[#4b3028]`}
              >
                Sign out
              </button>

              <button
                type="submit"
                disabled={loading}
                className={`${button} border border-[#76866d] bg-[#65765A] text-white hover:bg-[#52644a] font-semibold`}
              >
                {loading ? 'Saving...' : 'Save settings'}
              </button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
