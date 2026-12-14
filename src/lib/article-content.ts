import { marked } from 'marked';

/**
 * Strip dangerous HTML tags, event handlers, and javascript: URIs
 * using pure-JS regexes for Cloudflare Workers compatibility.
 */
function sanitizeHtml(html: string): string {
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
    .replace(/<(script|iframe|object|embed|form)\b[^>]*\/?>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1=$2#$2');
}

/**
 * Render article Markdown (or mixed Markdown + HTML) into sanitized HTML.
 * Returns an empty string when input is null, undefined, or whitespace.
 */
export function renderArticleContent(rawContent: string | null | undefined): string {
  if (!rawContent || !rawContent.trim()) {
    return '';
  }

  const parsed = marked.parse(rawContent, {
    gfm: true,
    breaks: true,
    async: false,
  }) as string;

  return sanitizeHtml(parsed);
}

/**
 * Convert article Markdown/HTML to clean plain text for JSON-LD and word counting.
 */
export function stripToPlainText(rawContent: string | null | undefined): string {
  if (!rawContent || !rawContent.trim()) {
    return '';
  }

  const html = renderArticleContent(rawContent);
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Estimate reading time in minutes (200 WPM, minimum 1 minute).
 */
export function estimateReadingTime(rawContent: string | null | undefined): number {
  const plainText = stripToPlainText(rawContent);
  if (!plainText) return 1;
  const wordCount = plainText.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(wordCount / 200));
}
