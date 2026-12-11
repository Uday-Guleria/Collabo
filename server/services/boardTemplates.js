import { sanitizeElement } from '../../shared/boardOps.js';

// Starter boards for a new meeting. Each one is a handful of headings and sticky notes laid out in
// columns, so the first thing people see is a structure to fill in, not an empty canvas.
const COLORS = { yellow: '#f7e8a0', blue: '#dceaf0', green: '#e5e9db', pink: '#f2d7d3', purple: '#eadff1' };
const INK = '#302e2b';
const CREAM = '#ece9e3';

let n = 0;
const heading = (key, x, y, text, size = 24) => ({ id: `tpl-${key}-${++n}`, type: 'text', x, y, text, fontSize: size, color: CREAM });
const sticky = (key, x, y, text, color) => ({ id: `tpl-${key}-${++n}`, type: 'sticky', x, y, width: 220, height: 150, color, textColor: INK, text });

// A column: a heading, then sticky notes stacked under it.
const column = (key, x, title, color, notes) => [
  heading(key, x, 120, title, 22),
  ...notes.map((text, i) => sticky(key, x, 170 + i * 170, text, color))
];

export const TEMPLATES = {
  blank: {
    label: 'Blank',
    description: 'An empty board',
    build: () => []
  },
  brainstorm: {
    label: 'Brainstorm',
    description: 'Problem, ideas, next steps',
    build: (name) => [
      heading('brainstorm', 80, 50, name, 30),
      ...column('brainstorm', 80, 'The problem', COLORS.pink, ['What are we trying to solve, and for whom?']),
      ...column('brainstorm', 360, 'Ideas', COLORS.yellow, ['Add an idea. No bad ones yet.', 'Another idea…', 'And another…']),
      ...column('brainstorm', 640, 'Next steps', COLORS.green, ['Who does what by when?'])
    ]
  },
  retro: {
    label: 'Retrospective',
    description: 'Went well, to improve, actions',
    build: (name) => [
      heading('retro', 80, 50, `${name}: retrospective`, 30),
      ...column('retro', 80, 'Went well', COLORS.green, ['What should we keep doing?', 'A win worth celebrating']),
      ...column('retro', 360, 'Could be better', COLORS.pink, ['What slowed us down?', 'What surprised us?']),
      ...column('retro', 640, 'Actions', COLORS.yellow, ['One change we will try next time (and who owns it)'])
    ]
  },
  agenda: {
    label: 'Meeting agenda',
    description: 'Agenda, notes, action items',
    build: (name) => [
      heading('agenda', 80, 50, name, 30),
      ...column('agenda', 80, 'Agenda', COLORS.blue, ['Welcome and goals (5 min)', 'Updates (10 min)', 'Discussion (20 min)', 'Decisions and next steps (10 min)']),
      ...column('agenda', 360, 'Notes', COLORS.yellow, ['Capture notes here']),
      ...column('agenda', 640, 'Action items', COLORS.green, ['Who: what, by when'])
    ]
  }
};

export const isTemplate = (key) => Object.prototype.hasOwnProperty.call(TEMPLATES, key);

export function buildTemplate(key, meetingName) {
  n = 0;
  const template = TEMPLATES[isTemplate(key) ? key : 'blank'];
  const title = String(meetingName || 'Our meeting').slice(0, 60);
  // Same rules as anything a person draws: nothing invalid ever reaches a board.
  return template.build(title).map(sanitizeElement).filter(Boolean);
}
