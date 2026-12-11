// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import Markdown, { stripMarkdown } from './Markdown';

afterEach(cleanup);
const html = (text) => render(<Markdown text={text} />).container;

describe('Markdown', () => {
  it('renders headings, bold, inline code, lists and checklists', () => {
    const c = html('### Plan\n\nThis is **important** and `code`.\n\n- one\n- two\n\n1. first\n2. second\n\n- [ ] call vendor\n- [x] book room');
    expect(c.textContent).toContain('Plan');
    expect(c.querySelector('strong').textContent).toBe('important');
    expect(c.querySelector('code').textContent).toBe('code');
    expect(c.querySelectorAll('ul').length).toBe(2);
    expect(c.querySelector('ol').children).toHaveLength(2);
    expect(c.textContent).toContain('☐');
    expect(c.textContent).toContain('☑');
    expect(c.textContent).toContain('call vendor');
  });

  it('never turns model output into HTML or script', () => {
    const c = html('<img src=x onerror=alert(1)> <script>alert(2)</script>\n\n[click](javascript:alert(3)) and [ok](https://example.com)');
    expect(c.querySelector('img')).toBeNull();
    expect(c.querySelector('script')).toBeNull();
    const links = [...c.querySelectorAll('a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://example.com']);
    expect(links[0].getAttribute('rel')).toMatch(/noopener/);
    expect(c.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(c.textContent).toContain('[click](javascript:alert(3))'); // shown as text, not linked
  });

  it('renders code fences verbatim and links bare URLs', () => {
    const c = html('```\nconst a = **1**;\n```\n\nsee https://example.com/x');
    expect(c.querySelector('pre').textContent).toBe('const a = **1**;');
    expect(c.querySelector('a').getAttribute('href')).toBe('https://example.com/x');
  });

  it('stripMarkdown gives clean text for sticky notes', () => {
    expect(stripMarkdown('### Title\n\n**Bold** and `code` [link](https://x.com)\n\n- [ ] do it\n- item')).toBe('Title\nBold and code link\n• do it\n• item');
  });
});
