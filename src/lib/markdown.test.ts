import { describe, it, expect } from 'vitest';
import { makeSlug, renderMarkdown } from './markdown';

describe('makeSlug', () => {
  it('lowercases and dashes spaces', () => {
    expect(makeSlug('Hello World')).toBe('hello-world');
  });

  it('strips punctuation', () => {
    expect(makeSlug('Hello, World!')).toBe('hello-world');
  });

  it('collapses runs of separators', () => {
    expect(makeSlug('foo   bar___baz')).toBe('foo-bar-baz');
  });

  it('trims leading/trailing dashes', () => {
    expect(makeSlug('  --hello--  ')).toBe('hello');
  });

  it('caps at 80 chars', () => {
    const long = 'a'.repeat(200);
    expect(makeSlug(long).length).toBe(80);
  });

  it('returns empty string for purely non-alphanumeric input', () => {
    expect(makeSlug('!!!---???')).toBe('');
  });
});

describe('renderMarkdown', () => {
  it('renders a heading', () => {
    expect(renderMarkdown('# Title')).toContain('<h1>Title</h1>');
  });

  it('renders fenced code blocks', () => {
    const out = renderMarkdown('```\nconsole.log(1)\n```');
    expect(out).toContain('<pre>');
    expect(out).toContain('console.log(1)');
  });

  it('does not insert a <br> on a single newline (breaks: false)', () => {
    const out = renderMarkdown('line one\nline two');
    expect(out).not.toContain('<br>');
  });
});
