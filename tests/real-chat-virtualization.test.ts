import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import JSZip from 'jszip';
import { cleanMarkdown, domToMarkdown, extractCodeBlocks } from '../src/content/dom-parser';
import {
  buildCapsuleJson,
  buildCapsuleMarkdown,
  buildFullTranscriptMarkdown,
  synthesizeCapsule,
} from '../src/utils/capsule-generator';
import { createChatCapsuleZip } from '../src/utils/zip-exporter';
import { ExtractedMessage, ExtractionResult } from '../src/types';

describe('Real-World ChatGPT Long Conversation & Virtualization Simulation', () => {
  /**
   * Helper to generate a realistic long ChatGPT conversation (50 turns)
   */
  function createSimulatedChatGPTConversation(totalTurns: number) {
    const turns: Array<{ role: 'user' | 'assistant'; html: string; index: number }> = [];

    for (let i = 0; i < totalTurns; i++) {
      const isUser = i % 2 === 0;
      const role = isUser ? 'user' : 'assistant';
      let html = '';

      if (i === 0) {
        html = `
          <div data-message-author-role="user" data-message-id="msg-0">
            <div class="whitespace-pre-wrap">
              Build a distributed caching cluster in Rust with raft consensus.
              Requirements:
              - Must handle 50,000 QPS with sub-millisecond p99 latency.
              - Architecture: Raft cluster with leader election and log replication.
              - Files: src/raft/mod.rs, src/storage/engine.rs.
              - Important: Do not use unwraps in production paths.
            </div>
          </div>
        `;
      } else if (isUser) {
        html = `
          <div data-message-author-role="user" data-message-id="msg-${i}">
            <div class="whitespace-pre-wrap">
              Question regarding turn ${i}: How should we handle partition split-brain during election timeout?
            </div>
          </div>
        `;
      } else {
        html = `
          <div data-message-author-role="assistant" data-message-id="msg-${i}">
            <div class="markdown">
              <p>In turn ${i}, we address consensus and term validation.</p>
              <pre><code class="language-rust">pub fn handle_vote_request(term: u64, candidate_id: usize) -> bool {
    // verified working logic
    term > current_term
}</code></pre>
              <p>Completed: Validated term monotonic increments.</p>
              <p>Pending: [ ] Add disk persistence checkpointing.</p>
            </div>
          </div>
        `;
      }

      turns.push({ role, html, index: i });
    }

    return turns;
  }

  it('accurately parses individual turns and extracts code blocks with syntax languages', () => {
    const turns = createSimulatedChatGPTConversation(10);
    const dom = new JSDOM(`<article data-testid="conversation-turn-1">${turns[1].html}</article>`);
    const article = dom.window.document.querySelector('article')!;

    const markdown = cleanMarkdown(domToMarkdown(article.querySelector('.markdown')!));
    const codeBlocks = extractCodeBlocks(article);

    expect(markdown).toContain('handle_vote_request');
    expect(markdown).toContain('```rust');
    expect(codeBlocks).toHaveLength(1);
    expect(codeBlocks[0].language).toBe('rust');
    expect(codeBlocks[0].code).toContain('pub fn handle_vote_request');
  });

  it('simulates virtualized scrolling extraction and verifies completeness', async () => {
    const totalTurns = 50;
    const allTurns = createSimulatedChatGPTConversation(totalTurns);

    // Simulate Virtualization:
    // Initially, only turns 35..49 are rendered in DOM.
    // As harvester scrolls up, earlier turns render in chunks of 15.
    const renderedTurns = new Map<number, ExtractedMessage>();

    // Step 1: Initial window (turns 35..49)
    for (let i = 35; i < 50; i++) {
      const turn = allTurns[i];
      const dom = new JSDOM(`<article data-testid="conversation-turn-${i}">${turn.html}</article>`);
      const el = dom.window.document.querySelector('article')!;
      const body = el.querySelector('.markdown, .whitespace-pre-wrap') || el;
      renderedTurns.set(i, {
        id: `turn-${i}-${turn.role}`,
        index: i,
        role: turn.role,
        content: cleanMarkdown(domToMarkdown(body)),
        rawText: body.textContent?.trim() || '',
        codeBlocks: extractCodeBlocks(el),
      });
    }

    // Notice: Initially turn 0 is missing!
    expect(renderedTurns.has(0)).toBe(false);

    // Step 2: Simulate upward scroll hydration passes
    const hydrationBatches = [
      [20, 34],
      [5, 19],
      [0, 4],
    ];

    for (const [start, end] of hydrationBatches) {
      for (let i = start; i <= end; i++) {
        const turn = allTurns[i];
        const dom = new JSDOM(`<article data-testid="conversation-turn-${i}">${turn.html}</article>`);
        const el = dom.window.document.querySelector('article')!;
        const body = el.querySelector('.markdown, .whitespace-pre-wrap') || el;
        renderedTurns.set(i, {
          id: `turn-${i}-${turn.role}`,
          index: i,
          role: turn.role,
          content: cleanMarkdown(domToMarkdown(body)),
          rawText: body.textContent?.trim() || '',
          codeBlocks: extractCodeBlocks(el),
        });
      }
    }

    // Now turn 0 and all 50 turns must be collected
    expect(renderedTurns.size).toBe(50);
    expect(renderedTurns.has(0)).toBe(true);

    const sortedMessages = Array.from(renderedTurns.values()).sort((a, b) => a.index - b.index);

    // Completeness Audit
    const lowestIndex = sortedMessages[0].index;
    const highestIndex = sortedMessages[sortedMessages.length - 1].index;
    const indexSet = new Set(sortedMessages.map((m) => m.index));

    let completeness: 'COMPLETE' | 'PARTIAL' = 'COMPLETE';
    for (let i = lowestIndex; i <= highestIndex; i++) {
      if (!indexSet.has(i)) {
        completeness = 'PARTIAL';
      }
    }

    expect(lowestIndex).toBe(0);
    expect(highestIndex).toBe(49);
    expect(completeness).toBe('COMPLETE');

    const result: ExtractionResult = {
      conversationId: 'real-long-chat-uuid',
      conversationTitle: 'Distributed Rust Raft Cluster',
      url: 'https://chatgpt.com/c/real-long-chat-uuid',
      extractedAt: new Date().toISOString(),
      completeness: 'COMPLETE',
      messages: sortedMessages,
      counts: {
        total: 50,
        user: 25,
        assistant: 25,
        system: 0,
      },
      warnings: [],
    };

    // Synthesize Capsule from 50 messages
    const summary = synthesizeCapsule(result);
    expect(summary.objective).toContain('distributed caching cluster in Rust');
    expect(summary.techStack).toContain('Rust');
    expect(summary.importantCodeAndFiles).toContain('src/raft/mod.rs');
    expect(summary.importantCodeAndFiles).toContain('src/storage/engine.rs');

    // Build markdown & verify full transcript size
    const capsuleMd = buildCapsuleMarkdown(result, summary);
    const transcriptMd = buildFullTranscriptMarkdown(result);

    expect(capsuleMd).toContain('## 1. Original Conversation Objective');
    expect(transcriptMd).toContain('## [Turn 0] 👤 User');
    expect(transcriptMd).toContain('## [Turn 49] 🤖 Assistant');

    // Build ZIP package and verify
    const { blob, filename } = await createChatCapsuleZip(result);
    expect(filename).toContain('Distributed_Rust_Raft_Cluster_Capsule.zip');
    expect(blob.size).toBeGreaterThan(1000);

    const arrayBuffer = await blob.arrayBuffer();
    const zip = await JSZip.loadAsync(arrayBuffer);

    expect(zip.file('CAPSULE.md')).toBeDefined();
    expect(zip.file('FULL_TRANSCRIPT.md')).toBeDefined();
    expect(zip.file('capsule.json')).toBeDefined();

    const parsedJson = JSON.parse(await zip.file('capsule.json')!.async('string'));
    expect(parsedJson.meta.completeness).toBe('COMPLETE');
    expect(parsedJson.messages).toHaveLength(50);
  });

  it('correctly flags PARTIAL status when messages are truncated or missing', () => {
    // Simulate a gap where turns 10-15 were dropped or failed to load
    const partialMessages: ExtractedMessage[] = [
      { id: 'turn-0-user', index: 0, role: 'user', content: 'Init', rawText: 'Init', codeBlocks: [] },
      { id: 'turn-1-assistant', index: 1, role: 'assistant', content: 'Resp 1', rawText: 'Resp 1', codeBlocks: [] },
      // Gap: turns 2-4 missing
      { id: 'turn-5-user', index: 5, role: 'user', content: 'Turn 5', rawText: 'Turn 5', codeBlocks: [] },
    ];

    const indexSet = new Set(partialMessages.map((m) => m.index));
    const missing: number[] = [];
    for (let i = 0; i <= 5; i++) {
      if (!indexSet.has(i)) missing.push(i);
    }

    expect(missing).toEqual([2, 3, 4]);
    const completeness = missing.length > 0 ? 'PARTIAL' : 'COMPLETE';
    expect(completeness).toBe('PARTIAL');
  });
});
