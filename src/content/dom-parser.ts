import { CodeBlock } from '../types';

/**
 * Converts a DOM node into Markdown while preserving code blocks,
 * syntax languages, lists, tables, links, bold/italic, and quotes.
 */
export function domToMarkdown(node: Node): string {
  // Node.TEXT_NODE === 3
  if (node.nodeType === 3) {
    return node.textContent || '';
  }

  // Node.ELEMENT_NODE === 1
  if (node.nodeType !== 1) {
    return '';
  }

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  // Skip ONLY buttons, SVGs, icons, and copy-code action buttons
  if (
    tag === 'button' ||
    tag === 'svg' ||
    tag === 'path' ||
    el.id?.startsWith('context-bridge') ||
    el.classList.contains('copy-code-button') ||
    (tag === 'button' && el.getAttribute('aria-label')?.toLowerCase().includes('copy'))
  ) {
    return '';
  }

  // Handle Code Blocks (<pre>)
  if (tag === 'pre') {
    const codeEl = el.querySelector('code');
    let language = '';
    
    // Find language indicator
    // ChatGPT usually puts language in class "language-xxx" or in a sibling header div
    if (codeEl) {
      const langMatch = codeEl.className.match(/language-([a-zA-Z0-9_-]+)/);
      if (langMatch) {
        language = langMatch[1];
      }
    }
    
    if (!language) {
      // Check pre container text or data attributes
      const headerDiv = el.querySelector('div[class*="text-xs"], div[class*="bg-"]');
      if (headerDiv && headerDiv.textContent) {
        const text = headerDiv.textContent.trim().toLowerCase();
        if (text && !text.includes('copy') && text.length < 20) {
          language = text;
        }
      }
    }

    const codeContent = codeEl ? codeEl.textContent || '' : el.textContent || '';
    return `\n\`\`\`${language}\n${codeContent.replace(/\r\n/g, '\n').trimEnd()}\n\`\`\`\n\n`;
  }

  // Handle Inline Code (<code> not inside <pre>)
  if (tag === 'code' && el.parentElement?.tagName.toLowerCase() !== 'pre') {
    const text = el.textContent || '';
    // If text contains backtick, use double backtick
    if (text.includes('`')) {
      return `\`\` ${text} \`\``;
    }
    return `\`${text}\``;
  }

  // Headers
  if (/^h[1-6]$/.test(tag)) {
    const level = parseInt(tag[1], 10);
    const hashes = '#'.repeat(level);
    const content = Array.from(el.childNodes).map(domToMarkdown).join('').trim();
    return `\n\n${hashes} ${content}\n\n`;
  }

  // Paragraphs
  if (tag === 'p') {
    const content = Array.from(el.childNodes).map(domToMarkdown).join('');
    return `\n\n${content}\n\n`;
  }

  // Blockquotes
  if (tag === 'blockquote') {
    const content = Array.from(el.childNodes).map(domToMarkdown).join('').trim();
    const quoted = content
      .split('\n')
      .map((line) => `> ${line}`)
      .join('\n');
    return `\n\n${quoted}\n\n`;
  }

  // Lists
  if (tag === 'ul') {
    const items = Array.from(el.children)
      .filter((c) => c.tagName.toLowerCase() === 'li')
      .map((li) => {
        const text = Array.from(li.childNodes).map(domToMarkdown).join('').trim();
        return `- ${text.replace(/\n\s*\n/g, '\n  ')}`;
      })
      .join('\n');
    return `\n\n${items}\n\n`;
  }

  if (tag === 'ol') {
    let index = 1;
    const items = Array.from(el.children)
      .filter((c) => c.tagName.toLowerCase() === 'li')
      .map((li) => {
        const text = Array.from(li.childNodes).map(domToMarkdown).join('').trim();
        const line = `${index}. ${text.replace(/\n\s*\n/g, '\n   ')}`;
        index++;
        return line;
      })
      .join('\n');
    return `\n\n${items}\n\n`;
  }

  // Bold & Italics
  if (tag === 'strong' || tag === 'b') {
    return `**${Array.from(el.childNodes).map(domToMarkdown).join('')}**`;
  }
  if (tag === 'em' || tag === 'i') {
    return `*${Array.from(el.childNodes).map(domToMarkdown).join('')}*`;
  }

  // Images (User uploads & DALL-E / AI generated images)
  if (tag === 'img') {
    const src = el.getAttribute('src') || '';
    const alt = (el.getAttribute('alt') || 'Attached Image').trim();

    // Skip avatar profile icons
    const isAvatar =
      alt.toLowerCase() === 'user' ||
      alt.toLowerCase() === 'chatgpt' ||
      el.classList.contains('avatar') ||
      Boolean(el.closest('[class*="avatar"]')) ||
      Boolean(el.closest('nav')) ||
      (el.clientWidth > 0 && el.clientWidth <= 36 && el.clientHeight <= 36);

    if (isAvatar || !src) {
      return '';
    }

    return `\n\n![${alt}](${src})\n\n`;
  }

  // Links
  if (tag === 'a') {
    const href = el.getAttribute('href') || '';
    const text = Array.from(el.childNodes).map(domToMarkdown).join('').trim();
    if (!href || href === '#' || href.startsWith('javascript:')) {
      return text;
    }
    return `[${text || href}](${href})`;
  }

  // Tables
  if (tag === 'table') {
    return `\n\n${tableToMarkdown(el as HTMLTableElement)}\n\n`;
  }

  // Horizontal Rule
  if (tag === 'hr') {
    return '\n\n---\n\n';
  }

  // Line breaks
  if (tag === 'br') {
    return '\n';
  }

  // Default: recurse children
  return Array.from(el.childNodes).map(domToMarkdown).join('');
}

function tableToMarkdown(table: HTMLTableElement): string {
  const rows = Array.from(table.querySelectorAll('tr'));
  if (rows.length === 0) return '';

  const markdownRows: string[][] = [];

  rows.forEach((tr) => {
    const cells = Array.from(tr.querySelectorAll('th, td'));
    if (cells.length > 0) {
      markdownRows.push(
        cells.map((cell) =>
          Array.from(cell.childNodes)
            .map(domToMarkdown)
            .join('')
            .replace(/\|/g, '\\|')
            .replace(/\n/g, ' ')
            .trim()
        )
      );
    }
  });

  if (markdownRows.length === 0) return '';

  const columnCount = Math.max(...markdownRows.map((r) => r.length));
  // Pad rows
  const normalized = markdownRows.map((r) => {
    while (r.length < columnCount) r.push('');
    return r;
  });

  const header = `| ${normalized[0].join(' | ')} |`;
  const separator = `| ${normalized[0].map(() => '---').join(' | ')} |`;
  const body = normalized
    .slice(1)
    .map((r) => `| ${r.join(' | ')} |`)
    .join('\n');

  return `${header}\n${separator}${body ? '\n' + body : ''}`;
}

/**
 * Extracts all code blocks from an HTML element
 */
export function extractCodeBlocks(el: HTMLElement): CodeBlock[] {
  const blocks: CodeBlock[] = [];
  const pres = el.querySelectorAll('pre');

  pres.forEach((pre) => {
    const codeEl = pre.querySelector('code');
    let language = 'text';

    if (codeEl) {
      const langMatch = codeEl.className.match(/language-([a-zA-Z0-9_-]+)/);
      if (langMatch) {
        language = langMatch[1];
      }
    }

    if (language === 'text') {
      const headerDiv = pre.querySelector('div[class*="text-xs"], div[class*="bg-"]');
      if (headerDiv && headerDiv.textContent) {
        const text = headerDiv.textContent.trim().toLowerCase();
        if (text && !text.includes('copy') && text.length < 20) {
          language = text;
        }
      }
    }

    const code = codeEl ? codeEl.textContent || '' : pre.textContent || '';
    if (code.trim()) {
      blocks.push({
        language,
        code: code.trim(),
      });
    }
  });

  return blocks;
}

/**
 * Clean and normalize markdown whitespace
 */
export function cleanMarkdown(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
