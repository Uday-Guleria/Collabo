import React from 'react';

const PRESET_COLORS = ['#ede5d9', '#e5e9d5', '#e8dfef', '#f7e8a0', '#dceaf0', '#f2d7d3'];

export default function Avatar({ user, index = 0, small = false, className = '' }) {
  const name = user?.name || 'Collaborator';
  const initial = name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .substring(0, 2)
    .toUpperCase();

  const color = user?.color || PRESET_COLORS[index % PRESET_COLORS.length];

  if (user?.avatar && user.avatar.startsWith('http')) {
    return (
      <img
        src={user.avatar}
        alt={name}
        className={`inline-flex shrink-0 rounded-full object-cover border border-[#454f46] ${
          small ? 'h-7 w-7' : 'h-9 w-9'
        } ${className}`}
      />
    );
  }

  return (
    <span
      style={{ background: color }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-[#514b44] select-none ${
        small ? 'h-7 w-7 text-xs' : 'h-9 w-9 text-xs'
      } ${className}`}
    >
      {initial || 'U'}
    </span>
  );
}
