/**
 * HTML sanitizer with layered defence:
 *   - Node.js / browser: DOMPurify (comprehensive DOM-based sanitization)
 *   - Cloudflare Workers (no DOM): regex-based fallback with SVG/script handling
 *
 * AI-generated content flows through renderMarkdown() → body_html → D1 → pages.
 * renderMarkdown (marked) only produces safe HTML from markdown, but we add an
 * extra sanitization pass as defence-in-depth against prompt injection.
 */

let _dompurify: ((dirty: string) => string) | null = null;

function getDompurify(): ((dirty: string) => string) | null {
  if (_dompurify !== null) return _dompurify;
  try {
    const { default: createDOMPurify } = require('dompurify');
    const { JSDOM } = require('jsdom');
    const window = new JSDOM('').window;
    const purify = createDOMPurify(window);
    _dompurify = (dirty: string) => purify.sanitize(dirty, {
      ALLOWED_TAGS: [
        'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
        'p', 'br', 'hr',
        'ul', 'ol', 'li',
        'blockquote', 'pre', 'code',
        'strong', 'em', 'del', 'a', 'img',
        'table', 'thead', 'tbody', 'tr', 'th', 'td',
        'div', 'span',
      ],
      ALLOWED_ATTR: ['href', 'src', 'alt', 'title', 'target', 'rel', 'class'],
      ALLOW_DATA_ATTR: false,
    });
    return _dompurify;
  } catch {
    _dompurify = undefined as unknown as null;
    return null;
  }
}

const ANY_TAG = /<\/?[a-zA-Z][^>]*>/g;
const EVENT_HANDLERS = /\s+on\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const JAVASCRIPT_URL = /(?:href|src|action|formaction|data)\s*=\s*(?:"javascript:[^"]*"|'javascript:[^']*'|javascript:[^\s>]+)/gi;
const SVG_TAG = /<\/?svg\b[^>]*>/gi;
const SCRIPT_TAG = /<script\b[^>]*>[\s\S]*?<\/script\s*>/gi;
const NOSCRIPT_TAG = /<noscript\b[^>]*>[\s\S]*?<\/noscript\s*>/gi;

export function sanitizeHtml(input: string): string {
  if (!input) return '';

  const dompurify = getDompurify();
  if (dompurify) {
    return dompurify(input);
  }

  let result = input;

  result = result.replace(SCRIPT_TAG, '');
  result = result.replace(NOSCRIPT_TAG, '');
  result = result.replace(SVG_TAG, '');
  result = result.replace(EVENT_HANDLERS, '');
  result = result.replace(JAVASCRIPT_URL, (match) => {
    const attr = match.slice(0, match.indexOf('='));
    return `${attr}="#"`;
  });

  return result;
}

export function stripHtml(input: string): string {
  if (!input) return '';
  let result = input;
  result = result.replace(SCRIPT_TAG, '');
  result = result.replace(NOSCRIPT_TAG, '');
  result = result.replace(SVG_TAG, '');
  return result.replace(ANY_TAG, '');
}