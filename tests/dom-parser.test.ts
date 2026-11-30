import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { cleanMarkdown, domToMarkdown, extractCodeBlocks } from '../src/content/dom-parser';

describe('ChatGPT DOM to Markdown Parser', () => {
  it('parses headings and paragraphs into clean markdown', () => {
    const dom = new JSDOM(`
      <div>
        <h1>Core Architecture</h1>
        <p>This is the <strong>primary</strong> specification document.</p>
        <h2>Subsystem Details</h2>
        <p>It contains <em>essential</em> instructions.</p>
      </div>
    `);

    const md = cleanMarkdown(domToMarkdown(dom.window.document.body));
    expect(md).toContain('# Core Architecture');
    expect(md).toContain('**primary**');
    expect(md).toContain('## Subsystem Details');
    expect(md).toContain('*essential*');
  });

  it('parses code blocks and detects programming language correctly', () => {
    const dom = new JSDOM(`
      <div>
        <p>Here is the TypeScript interface:</p>
        <pre><code class="language-typescript">export interface User {
  id: string;
  name: string;
}</code></pre>
      </div>
    `);

    const md = cleanMarkdown(domToMarkdown(dom.window.document.body));
    expect(md).toContain('```typescript\nexport interface User {\n  id: string;\n  name: string;\n}\n```');

    const blocks = extractCodeBlocks(dom.window.document.body as unknown as HTMLElement);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].language).toBe('typescript');
    expect(blocks[0].code).toContain('export interface User');
  });

  it('ignores ChatGPT copy buttons and SVG icons in output', () => {
    const dom = new JSDOM(`
      <div>
        <pre>
          <div class="text-xs">python</div>
          <button aria-label="Copy code" class="copy-code-button">
            <svg><path d="M..."></path></svg>
            Copy code
          </button>
          <code>print("Hello World")</code>
        </pre>
      </div>
    `);

    const md = cleanMarkdown(domToMarkdown(dom.window.document.body));
    expect(md).not.toContain('Copy code');
    expect(md).toContain('```python\nprint("Hello World")\n```');
  });

  it('converts HTML tables into formatted markdown tables', () => {
    const dom = new JSDOM(`
      <div>
        <table>
          <thead>
            <tr><th>Feature</th><th>Status</th><th>Notes</th></tr>
          </thead>
          <tbody>
            <tr><td>Active Tab Filter</td><td>Done</td><td>Strict isolation</td></tr>
            <tr><td>Virtualization</td><td>Done</td><td>Auto-scroller active</td></tr>
          </tbody>
        </table>
      </div>
    `);

    const md = cleanMarkdown(domToMarkdown(dom.window.document.body));
    expect(md).toContain('| Feature | Status | Notes |');
    expect(md).toContain('| --- | --- | --- |');
    expect(md).toContain('| Active Tab Filter | Done | Strict isolation |');
    expect(md).toContain('| Virtualization | Done | Auto-scroller active |');
  });

  it('parses ordered and unordered lists', () => {
    const dom = new JSDOM(`
      <div>
        <ul>
          <li>Item Alpha</li>
          <li>Item Beta</li>
        </ul>
        <ol>
          <li>Step One</li>
          <li>Step Two</li>
        </ol>
      </div>
    `);

    const md = cleanMarkdown(domToMarkdown(dom.window.document.body));
    expect(md).toContain('- Item Alpha');
    expect(md).toContain('- Item Beta');
    expect(md).toContain('1. Step One');
    expect(md).toContain('2. Step Two');
  });

  it('extracts chat content images (uploaded and AI generated) while skipping avatar icons', () => {
    const dom = new JSDOM(`
      <div>
        <p>Here is the generated design and the user screenshot:</p>
        <img alt="User" src="https://chatgpt.com/avatar.png" class="avatar" />
        <img alt="Screenshot of 3D Bridge wireframe" src="https://files.oaiusercontent.com/file-user-upload.png" />
        <img alt="A photorealistic 3D bridge with neon lighting at sunset" src="https://files.oaiusercontent.com/file-generated.png" />
      </div>
    `);

    const md = cleanMarkdown(domToMarkdown(dom.window.document.body));
    expect(md).not.toContain('avatar.png');
    expect(md).toContain('![Screenshot of 3D Bridge wireframe](https://files.oaiusercontent.com/file-user-upload.png)');
    expect(md).toContain('![A photorealistic 3D bridge with neon lighting at sunset](https://files.oaiusercontent.com/file-generated.png)');
  });
});
