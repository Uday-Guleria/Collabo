// A small rule-based assistant used when no AI key is configured (or the AI is unavailable).
// It works from the real board text, but it is deliberately simple and says so.

const tasksFrom = (items) => items.map((text, i) => ({ id: `task-${i + 1}`, text, completed: false }));

export function builtinResponse({ prompt, mode, ctx }) {
  const p = prompt.toLowerCase();
  const notes = ctx.notes.map((n) => n.text);
  const topic = notes[0] || ctx.workspaceName;

  if (mode === 'notes') {
    const seeds = [
      `Goal: what does success look like for “${topic.slice(0, 60)}”?`,
      'Who is this for, and what do they need?',
      'Biggest risk or unknown',
      'Smallest first step we could take this week',
      'What would we do with half the time?',
      'How will we know it worked?'
    ];
    return { content: `I drafted ${seeds.length} prompts to get the team talking. Add them to the board and replace them with your own ideas.`, notes: seeds, actionableTasks: [] };
  }

  const header = `**${ctx.workspaceName}**: ${ctx.elementCount} elements on the board${notes.length ? `, ${notes.length} with text` : ''}.`;
  let content;
  let tasks = [];

  if (/summar|recap|overview|what.*(board|here)/.test(p)) {
    content = notes.length
      ? `### Board summary\n\n${header}\n\n${notes.slice(0, 10).map((t) => `- ${t}`).join('\n')}${notes.length > 10 ? `\n- …and ${notes.length - 10} more` : ''}`
      : `### Board summary\n\n${header}\n\nThere’s no text on the board yet. Add a few sticky notes and ask again.`;
  } else if (/next step|action|todo|task|plan|sprint/.test(p)) {
    const picks = notes.slice(0, 5);
    tasks = tasksFrom(picks.length ? picks.map((t) => `Follow up: ${t.slice(0, 80)}`) : ['Add the first few ideas to the board', 'Agree on one owner per idea']);
    content = `### Possible next steps\n\n${header}\n\n${tasks.map((t) => `- [ ] ${t.text}`).join('\n')}`;
  } else {
    content = `### Built-in assistant\n\n${header}\n\nI can summarize what’s on the board, list possible next steps, or draft starter sticky notes. For open-ended questions, add a \`GEMINI_API_KEY\` to the server so a real AI model can answer.`;
  }
  return { content, notes: null, actionableTasks: tasks };
}
