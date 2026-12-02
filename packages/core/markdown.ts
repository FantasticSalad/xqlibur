import {scan, MAX_LENGTH} from './lexer';
import {semanticTokens} from './semantic';

/** Fence languages treated as XQL: the language ID and its display alias. */
export function isXqlFence(language: string | undefined): boolean {
  const name = (language ?? '').trim().toLowerCase();
  return name === 'xql' || name === 'cortex-xql';
}

const escapes: Record<string, string> = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'};
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, c => escapes[c]!);
}

// The Markdown preview already colours these highlight.js classes for light, dark and
// high-contrast themes, so XQL blocks look like every other language's blocks.
const semanticClass: Record<string, string> = {keyword: 'hljs-keyword', function: 'hljs-built_in', number: 'hljs-number'};
const operatorWords = new Set(['and', 'or', 'not', 'in', 'contains', 'incidr']);
const literals = new Set(['true', 'false', 'null']);

/**
 * HTML for one XQL code block: text is escaped and only fixed class names are added.
 * Fields and dataset names stay uncoloured, since the preview's attribute colour is red
 * in light themes. Nothing is executed or fetched.
 */
export function highlightXqlHtml(code: string): string {
  if (code.length > MAX_LENGTH) return escapeHtml(code);
  const classes: {start: number; end: number; name: string}[] = [];
  for (const token of scan(code)) {
    if (token.kind === 'comment') classes.push({start: token.start, end: token.end, name: 'hljs-comment'});
    else if (token.kind === 'string') classes.push({start: token.start, end: token.end, name: 'hljs-string'});
  }
  const lexical = new Map(classes.map(c => [c.start, c]));
  for (const token of semanticTokens(code)) {
    if (lexical.has(token.start)) continue;
    const text = code.slice(token.start, token.end).toLowerCase();
    const name = token.type === 'operator' && operatorWords.has(text) ? 'hljs-keyword' : semanticClass[token.type];
    if (name) classes.push({start: token.start, end: token.end, name});
  }
  // Roles are not computed for literals; mark them lexically outside comments and strings.
  const covered = new Set(classes.map(c => c.start));
  for (const token of scan(code)) {
    if (token.kind === 'identifier' && !covered.has(token.start) && literals.has(token.text.toLowerCase()))
      classes.push({start: token.start, end: token.end, name: 'hljs-literal'});
    else if (token.kind === 'number' && !covered.has(token.start))
      classes.push({start: token.start, end: token.end, name: 'hljs-number'});
  }
  classes.sort((a, b) => a.start - b.start || b.end - a.end);
  let html = '', at = 0;
  for (const span of classes) {
    if (span.start < at) continue; // Never nest or overlap spans.
    html += escapeHtml(code.slice(at, span.start)) + '<span class="' + span.name + '">' + escapeHtml(code.slice(span.start, span.end)) + '</span>';
    at = span.end;
  }
  return html + escapeHtml(code.slice(at));
}

/** The subset of markdown-it that the plugin touches. */
export interface MarkdownItLike {
  options: {highlight?: ((code: string, language: string, attributes: string) => string) | null};
}

/** Colours fenced XQL blocks and leaves every other language to the existing highlighter. */
export function extendMarkdownIt<T extends MarkdownItLike>(md: T): T {
  const previous = md.options.highlight;
  md.options.highlight = (code, language, attributes) =>
    isXqlFence(language) ? highlightXqlHtml(code) : previous ? previous(code, language, attributes) : '';
  return md;
}
