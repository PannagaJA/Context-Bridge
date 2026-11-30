import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { insertTextIntoChatGPT } from '../src/content/inserter';

describe('ChatGPT Prompt Inserter Engine', () => {
  it('successfully inserts context text into ProseMirror contenteditable div', () => {
    const dom = new JSDOM(`
      <div>
        <form>
          <div id="prompt-textarea" contenteditable="true">
            <p><br></p>
          </div>
          <button data-testid="send-button" disabled>Send</button>
        </form>
      </div>
    `);

    // Attach to global window/document for inserter function
    const originalDocument = globalThis.document;
    const originalWindow = globalThis.window;
    globalThis.document = dom.window.document;
    globalThis.window = dom.window as unknown as Window & typeof globalThis;

    const samplePrompt = '### 🌉 RESUMING CONTEXT CAPSULE: "Test Session"\n\n#### 1. Objective\nBuild app.';
    const success = insertTextIntoChatGPT(samplePrompt);

    expect(success).toBe(true);

    const input = dom.window.document.querySelector('#prompt-textarea')!;
    expect(input.textContent).toContain('RESUMING CONTEXT CAPSULE');
    expect(input.textContent).toContain('Test Session');

    // Restore globals
    globalThis.document = originalDocument;
    globalThis.window = originalWindow;
  });

  it('successfully inserts context text into standard textarea', () => {
    const dom = new JSDOM(`
      <div>
        <textarea id="prompt-textarea" placeholder="Message ChatGPT"></textarea>
      </div>
    `);

    const originalDocument = globalThis.document;
    const originalWindow = globalThis.window;
    globalThis.document = dom.window.document;
    globalThis.window = dom.window as unknown as Window & typeof globalThis;

    const samplePrompt = 'Resume project from turn 10.';
    const success = insertTextIntoChatGPT(samplePrompt);

    expect(success).toBe(true);

    const textarea = dom.window.document.querySelector<HTMLTextAreaElement>('#prompt-textarea')!;
    expect(textarea.value).toBe(samplePrompt);

    globalThis.document = originalDocument;
    globalThis.window = originalWindow;
  });
});
