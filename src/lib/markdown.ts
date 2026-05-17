import { marked } from 'marked';

/**
 * Markdown utilities used by the CMS.
 *
 * - `renderMarkdown(src)` produces the HTML stored alongside the source in
 *   the cms_* tables (body_html column). Front-end pages serve `body_html`
 *   directly so request-time rendering cost is zero.
 * - `makeSlug(title)` turns a free-form title into a URL-safe slug.
 *
 * Trust model: admin input is treated as trusted; we don't run an HTML
 * sanitiser. A compromised admin account is a bigger problem than XSS in
 * a single page.
 */

marked.setOptions({
  gfm: true,
  breaks: false,
});

export function renderMarkdown(src: string): string {
  // marked.parse returns string when not in async mode (default).
  return marked.parse(src) as string;
}

/**
 * URL-safe slug from a free-form title. Strips accents, lowercases, collapses
 * whitespace and non-alphanumerics to single dashes. Caps at 80 chars so a
 * pathological title can't blow past filename or URL limits.
 */
export function makeSlug(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}
