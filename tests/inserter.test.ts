import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { insertTextIntoChatGPT, findVisibleAttachButton, findChatGPTInputElement } from '../src/content/inserter';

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

  it('accurately identifies the "+" attach button inside the prompt pill and ignores header buttons', () => {
    const dom = new JSDOM(`
      <html>
        <body>
          <header>
            <button aria-label="Open sidebar">☰</button>
            <button>Claim offer</button>
            <button aria-label="Profile">Avatar</button>
          </header>
          <main>
            <h1>What's on the agenda today?</h1>
            <div class="rounded-3xl border border-gray-700 p-2 flex items-center">
              <button id="real-attach-btn" aria-label="Attach files">+</button>
              <div id="prompt-textarea" contenteditable="true" data-placeholder="Ask ChatGPT">
                <p><br></p>
              </div>
              <button>Think</button>
              <button aria-label="Dictate">Mic</button>
              <button aria-label="Start voice mode">Voice</button>
            </div>
          </main>
        </body>
      </html>
    `);

    const attachBtn = findVisibleAttachButton(dom.window.document);
    expect(attachBtn).not.toBeNull();
    expect(attachBtn?.id).toBe('real-attach-btn');
    expect(attachBtn?.closest('header')).toBeNull();

    const inputEl = findChatGPTInputElement(dom.window.document);
    expect(inputEl).not.toBeNull();
    expect(inputEl?.id).toBe('prompt-textarea');
  });

  it('accurately finds attach button in conversational view with bottom pill', () => {
    const dom = new JSDOM(`
      <html>
        <body>
          <header>
            <button>Claim offer</button>
          </header>
          <main>
            <div class="conversation">
              <div data-message-author-role="user">Hello</div>
              <div data-message-author-role="assistant">Hi there!</div>
            </div>
            <div class="fixed bottom-0 w-full">
              <div class="rounded-[28px] flex items-center">
                <button id="chat-attach-btn" type="button">+</button>
                <div id="prompt-textarea" contenteditable="true"></div>
                <button aria-label="Send prompt">Send</button>
              </div>
            </div>
          </main>
        </body>
      </html>
    `);

    const attachBtn = findVisibleAttachButton(dom.window.document);
    expect(attachBtn).not.toBeNull();
    expect(attachBtn?.id).toBe('chat-attach-btn');
  });

  it('correctly targets new chat and ignores cached/hidden old chat container during SPA transitions', () => {
    const dom = new JSDOM(`
      <html>
        <body>
          <main>
            <!-- Inactive old chat preserved in DOM cache by Next.js router -->
            <div class="old-chat-route" aria-hidden="true" inert style="display: none;">
              <div class="fixed bottom-0 w-full">
                <button id="old-attach-btn" aria-label="Attach files">+</button>
                <div id="prompt-textarea" contenteditable="true">
                  <p>Old conversation prompt</p>
                </div>
              </div>
            </div>

            <!-- Active New Chat view -->
            <div class="active-new-chat-route">
              <h1>Where should we begin?</h1>
              <div class="rounded-3xl border border-gray-700 p-2 flex items-center">
                <button id="new-attach-btn" aria-label="Attach files">+</button>
                <div id="prompt-textarea" contenteditable="true" data-placeholder="Ask ChatGPT">
                  <p><br></p>
                </div>
              </div>
            </div>
          </main>
        </body>
      </html>
    `);

    const originalDocument = globalThis.document;
    const originalWindow = globalThis.window;
    globalThis.document = dom.window.document;
    globalThis.window = dom.window as unknown as Window & typeof globalThis;

    const attachBtn = findVisibleAttachButton(dom.window.document);
    expect(attachBtn).not.toBeNull();
    expect(attachBtn?.id).toBe('new-attach-btn');

    const inputEl = findChatGPTInputElement(dom.window.document);
    expect(inputEl).not.toBeNull();
    expect(inputEl?.closest('.active-new-chat-route')).not.toBeNull();
    expect(inputEl?.closest('.old-chat-route')).toBeNull();

    const samplePrompt = 'Continuing in New Chat!';
    const success = insertTextIntoChatGPT(samplePrompt);
    expect(success).toBe(true);

    const oldTextarea = dom.window.document.querySelector('.old-chat-route #prompt-textarea')!;
    const newTextarea = dom.window.document.querySelector('.active-new-chat-route #prompt-textarea')!;

    expect(oldTextarea.textContent?.trim()).toBe('Old conversation prompt');
    expect(newTextarea.textContent).toContain('Continuing in New Chat!');

    globalThis.document = originalDocument;
    globalThis.window = originalWindow;
  });
});
