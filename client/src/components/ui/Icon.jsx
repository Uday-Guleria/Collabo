import React from 'react';

export const paths = {
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  chevron: 'm9 5 7 7-7 7',
  plus: 'M12 5v14M5 12h14',
  search: 'M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  people: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M16 3a4 4 0 0 1 0 8M22 21v-2a4 4 0 0 0-3-3M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  link: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-3 3M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l3-3',
  check: 'm5 12 4 4L19 6',
  close: 'm6 6 12 12M6 18 18 6',
  cursor: 'm5 3 14 10-7 1-3 7z',
  hand: 'M8 12V5a2 2 0 0 1 4 0v6-8a2 2 0 0 1 4 0v9-6a2 2 0 0 1 4 0v9c0 5-3 7-7 7-3 0-5-2-7-5l-3-5a2 2 0 0 1 3-2l2 2',
  pen: 'm15 4 5 5M4 20l4-1L21 6l-4-4L4 15z',
  square: 'M4 4h16v16H4z',
  circle: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  line: 'M4 20 20 4m-8 0h8v8',
  text: 'M4 5V3h16v2M12 3v18M8 21h8',
  note: 'M4 3h16v12l-5 6H4zM14 21v-7h6',
  eraser: 'm3 14 10-11 8 8-10 10H9zM7 10l8 8M11 21h11',
  undo: 'M3 10h11a6 6 0 0 1 0 12M3 10l5-5M3 10l5 5',
  redo: 'M21 10H10a6 6 0 0 0 0 12M21 10l-5-5M21 10l-5 5',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8',
  video: 'M3 5h12v14H3zM15 10l6-4v12l-6-4',
  screen: 'M3 3h18v14H3zM8 21h8M12 17v4m-4-12 4-4 4 4M12 5v8',
  phone: 'M5 15c4-4 10-4 14 0l3-4C16 5 8 5 2 11z',
  send: 'm3 3 18 9-18 9 4-9zM7 12h14',
  panel: 'M3 4h18v16H3zM15 4v16',
  chat: 'M4 4h16v12H9l-5 4z',
  settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M9 3h6l1 4 4 1v7l-4 1-1 5H9l-1-5-4-1V8l4-1z',
  help: 'M9 9a3 3 0 1 1 5 2c-2 1-2 2-2 3M12 17v1M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  micoff: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8M3 3l18 18',
  videooff: 'M3 5h12v14H3zM15 10l6-4v12l-6-4M3 3l18 18',
  bolt: 'm13 2-9 12h7l-1 8 10-12h-8z'
};

export default function Icon({ name, className = '' }) {
  const d = paths[name] || paths.bolt;
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`h-5 w-5 shrink-0 ${className}`}
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}
