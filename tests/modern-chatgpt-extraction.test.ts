import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { cleanMarkdown, domToMarkdown, extractCodeBlocks } from '../src/content/dom-parser';
import { synthesizeCapsule, buildCapsuleJson, buildCleanContextPrompt } from '../src/utils/capsule-generator';
import { ExtractionResult } from '../src/types';

describe('Modern ChatGPT DOM Extraction and Capsule Synthesis', () => {
  it('correctly extracts messages from modern ChatGPT [data-message-author-role] structure without picking up injected buttons', () => {
    const dom = new JSDOM(`
      <html>
        <body>
          <main>
            <div class="chat-container">
              <!-- Message 0: User -->
              <div data-message-author-role="user" data-message-id="user-msg-0">
                <div class="whitespace-pre-wrap">Build an offline FM radio app in Kotlin for Android.
Requirements:
- Must support background audio playback with Foreground Service.
- Must record FM audio stream to local SQLite storage using Room.
- File: MainActivity.kt and FmService.kt</div>
              </div>

              <!-- Message 1: Assistant -->
              <div data-message-author-role="assistant" data-message-id="asst-msg-1">
                <div class="markdown prose">
                  <p>Here is how to implement the offline FM Radio app in Android with Kotlin.</p>
                  <h3>1. Foreground Service Architecture</h3>
                  <p>We chose to use Android AudioTrack and Foreground Service for low-latency offline playback.</p>
                  <pre><code class="language-kotlin">class FmRadioService : Service() {
    private lateinit var audioTrack: AudioTrack
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // initialize offline FM stream
        return START_STICKY
    }
}</code></pre>
                  <p>Completed: Initialized FmRadioService and background notification channel.</p>
                  <p>Pending: [ ] Connect SQLite recording with Room.</p>
                </div>
              </div>
            </div>

            <!-- Injected UI that must be ignored -->
            <form>
              <div id="context-bridge-prompt-btn-wrapper">
                <button id="cb-prompt-btn"><span>🌉</span><span id="cb-prompt-badge">2</span></button>
                <div id="cb-prompt-popover">
                  <div>🌉 Recent Context Capsules</div>
                </div>
              </div>
              <div id="prompt-textarea" contenteditable="true"></div>
            </form>
          </main>
        </body>
      </html>
    `);

    const document = dom.window.document;

    // Simulate candidate discovery
    let candidates = Array.from(document.querySelectorAll<HTMLElement>('[data-message-author-role]'));
    const filtered = candidates.filter((el) => {
      if (
        el.closest('#context-bridge-prompt-btn-wrapper') ||
        el.closest('[id^="context-bridge"]') ||
        el.closest('[id*="cb-"]')
      ) {
        return false;
      }
      if (
        el.closest('form') ||
        el.closest('#prompt-textarea') ||
        el.closest('footer') ||
        el.closest('header') ||
        el.closest('nav')
      ) {
        return false;
      }
      return true;
    });

    expect(filtered).toHaveLength(2);

    // Extract Message 0
    const userEl = filtered[0];
    const userRole = userEl.getAttribute('data-message-author-role');
    const userBody = userEl.querySelector('.whitespace-pre-wrap') as HTMLElement;
    const userText = userBody.textContent?.trim() || '';

    expect(userRole).toBe('user');
    expect(userText).toContain('Build an offline FM radio app');

    // Extract Message 1
    const asstEl = filtered[1];
    const asstRole = asstEl.getAttribute('data-message-author-role');
    const asstBody = asstEl.querySelector('.markdown') as HTMLElement;
    const asstMd = cleanMarkdown(domToMarkdown(asstBody));
    const asstCode = extractCodeBlocks(asstEl);

    expect(asstRole).toBe('assistant');
    expect(asstMd).toContain('Foreground Service Architecture');
    expect(asstCode).toHaveLength(1);
    expect(asstCode[0].language).toBe('kotlin');
    expect(asstCode[0].code).toContain('class FmRadioService');

    // Test capsule synthesis for this real conversation
    const mockResult: ExtractionResult = {
      conversationId: 'fm-app-123',
      conversationTitle: 'Build Offline FM App',
      url: 'https://chatgpt.com/c/fm-app-123',
      extractedAt: new Date().toISOString(),
      completeness: 'COMPLETE',
      counts: { total: 2, user: 1, assistant: 1, system: 0 },
      warnings: [],
      messages: [
        {
          id: 'turn-0-user',
          index: 0,
          role: 'user',
          content: userText,
          rawText: userText,
          codeBlocks: [],
        },
        {
          id: 'turn-1-assistant',
          index: 1,
          role: 'assistant',
          content: asstMd,
          rawText: asstBody.textContent?.trim() || '',
          codeBlocks: asstCode,
        },
      ],
    };

    const summary = synthesizeCapsule(mockResult);

    // Verify objective is NOT corrupted
    expect(summary.objective).not.toContain('🌉');
    expect(summary.objective).toContain('Build an offline FM radio app in Kotlin');

    // Verify tech stack
    expect(summary.techStack).toContain('Android');
    expect(summary.techStack).toContain('Kotlin');
    expect(summary.techStack).toContain('AudioTrack');
    expect(summary.techStack).toContain('Room');
    expect(summary.techStack).toContain('SQLite');

    // Verify files detected
    expect(summary.importantCodeAndFiles.some((f) => f.includes('MainActivity.kt'))).toBe(true);
    expect(summary.importantCodeAndFiles.some((f) => f.includes('FmService.kt'))).toBe(true);

    // Verify architecture is tailored to Android (not Chrome Extension)
    expect(summary.architecture).toContain('Android native architecture');

    // Verify decisions
    expect(summary.decisionsAndReasons.some((d) => d.toLowerCase().includes('audiotrack'))).toBe(true);

    // Verify clean context prompt for dropping into chat
    const prompt = buildCleanContextPrompt(mockResult, summary);
    expect(prompt).toContain('Build Offline FM App');
    expect(prompt).not.toContain('Client-side Chrome Extension');
    expect(prompt).toContain('Android');
    expect(prompt).toContain('MainActivity.kt');
  });
});
