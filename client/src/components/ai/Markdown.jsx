import React from 'react';

// A small, safe Markdown renderer for AI answers: headings, bold/italic/code, lists, checklists,
// quotes, code blocks and http(s) links. Everything is built as React elements (no raw HTML),
// so model output can never inject markup or scripts.
const INLINE = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|(?<![\w*])\*[^*\s][^*]*\*(?![\w*])|https?:\/\/[^\s<)]+)/g;

function inline(text, keyPrefix) {
  return text.split(INLINE).map((part, i) => {
    const key = `${keyPrefix}-${i}`;
    if (!part) return null;
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return <code key={key} className="rounded bg-black/30 px-1 py-0.5 font-mono text-[0.85em]">{part.slice(1, -1)}</code>;
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={key}>{inline(part.slice(2, -2), key)}</strong>;
    const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
    if (link) return <a key={key} href={link[2]} target="_blank" rel="noopener noreferrer" className="underline decoration-[#94a789] underline-offset-2 hover:text-[#d6ab98]">{link[1]}</a>;
    if (/^https?:\/\//.test(part)) return <a key={key} href={part} target="_blank" rel="noopener noreferrer" className="underline decoration-[#94a789] underline-offset-2 hover:text-[#d6ab98]">{part}</a>;
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return <em key={key}>{part.slice(1, -1)}</em>;
    return <React.Fragment key={key}>{part}</React.Fragment>;
  });
}

export default function Markdown({ text }) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    if (line.trim().startsWith('```')) {
      const code = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) code.push(lines[i++]);
      i++;
      blocks.push(<pre key={blocks.length} className="overflow-x-auto rounded-md bg-black/30 p-2 font-mono text-xs"><code>{code.join('\n')}</code></pre>);
      continue;
    }

    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      blocks.push(<p key={blocks.length} className="mt-1 font-semibold text-[#F5F4EF]">{inline(heading[2], `h${blocks.length}`)}</p>);
      i++;
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const quote = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) quote.push(lines[i++].replace(/^\s*>\s?/, ''));
      blocks.push(<blockquote key={blocks.length} className="border-l-2 border-[#4b5940] pl-3 text-[#c1c8bf]">{inline(quote.join(' '), `q${blocks.length}`)}</blockquote>);
      continue;
    }

    if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line);
      const items = [];
      while (i < lines.length && /^\s*([-*+]|\d+[.)])\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*+]|\d+[.)])\s+/, ''));
      const List = ordered ? 'ol' : 'ul';
      blocks.push(
        <List key={blocks.length} className={`space-y-1 pl-5 ${ordered ? 'list-decimal' : 'list-disc'}`}>
          {items.map((item, j) => {
            const task = item.match(/^\[( |x|X)\]\s+(.*)$/);
            return task ? (
              <li key={j} className="-ml-5 list-none">
                <span aria-hidden="true" className="mr-2 text-[#bccda9]">{task[1] === ' ' ? '☐' : '☑'}</span>
                <span className="sr-only">{task[1] === ' ' ? 'To do: ' : 'Done: '}</span>
                {inline(task[2], `t${blocks.length}-${j}`)}
              </li>
            ) : (
              <li key={j}>{inline(item, `l${blocks.length}-${j}`)}</li>
            );
          })}
        </List>
      );
      continue;
    }

    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|\s*>|\s*([-*+]|\d+[.)])\s+|\s*```)/.test(lines[i])) para.push(lines[i++]);
    blocks.push(
      <p key={blocks.length}>
        {para.map((l, j) => (
          <React.Fragment key={j}>
            {j > 0 && <br />}
            {inline(l, `p${blocks.length}-${j}`)}
          </React.Fragment>
        ))}
      </p>
    );
  }
  return <div className="space-y-2 text-sm leading-6 text-[#dedbd3]">{blocks}</div>;
}

// Plain text for putting an answer on a sticky note.
export const stripMarkdown = (text) =>
  String(text || '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/^#{1,4}\s+/gm, '')
    .replace(/^\s*[-*+]\s*\[( |x)\]\s*/gim, '• ')
    .replace(/^\s*[-*+]\s+/gm, '• ')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g, '$1')
    .replace(/\n{2,}/g, '\n')
    .trim();
