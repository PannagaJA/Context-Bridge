import {
  CompletenessStatus,
  ContentMessage,
  ContentResponse,
  ExtractedMessage,
  ExtractionResult,
  MessageRole,
} from '../types';
import { cleanMarkdown, domToMarkdown, extractCodeBlocks } from './dom-parser';
import { initInPageCapsuleDock } from './dock';

/**
 * Validates that current page is a valid ChatGPT conversation
 */
function getConversationMeta(): {
  isChatGPT: boolean;
  conversationId: string;
  title: string;
  url: string;
} {
  const url = window.location.href;
  const host = window.location.hostname;
  const isChatGPT = host.includes('chatgpt.com') || host.includes('chat.openai.com');

  if (!isChatGPT) {
    return {
      isChatGPT: false,
      conversationId: '',
      title: '',
      url,
    };
  }

  // Conversation ID extraction from /c/<uuid> or active path
  const match = window.location.pathname.match(/\/c\/([a-zA-Z0-9-]+)/);
  const conversationId = match ? match[1] : 'active-chat';

  // Title extraction: document.title usually has "Title - ChatGPT"
  let title = document.title.replace(/\s*[-–|]\s*ChatGPT\s*$/i, '').trim();

  // Fallback: check sidebar active chat title or header
  if (!title || title.toLowerCase() === 'chatgpt') {
    const activeSidebarLink = document.querySelector('nav a[class*="active"], nav li[class*="active"] a');
    if (activeSidebarLink && activeSidebarLink.textContent) {
      title = activeSidebarLink.textContent.trim();
    }
  }

  if (!title) {
    title = 'ChatGPT Conversation';
  }

  return {
    isChatGPT: true,
    conversationId,
    title,
    url,
  };
}

/**
 * Finds the primary scroll container of ChatGPT messages
 */
function findScrollContainer(): HTMLElement | null {
  // Try main element first
  const main = document.querySelector('main');
  if (main) {
    // Check if main itself scrolls or a child inside main
    if (main.scrollHeight > main.clientHeight && window.getComputedStyle(main).overflowY !== 'hidden') {
      return main;
    }
    // Search child with overflow-y: auto / scroll
    const scrollableChild = main.querySelector<HTMLElement>('div[class*="overflow-y-auto"], div[class*="react-scroll-to-bottom"]');
    if (scrollableChild) return scrollableChild;
    return main;
  }
  return document.documentElement;
}

/**
 * Extracts a single turn/article element into an ExtractedMessage
 */
function parseTurnElement(article: HTMLElement, defaultIndex: number): ExtractedMessage | null {
  // Determine Role
  let role: MessageRole = 'assistant';
  const roleAttr = article.getAttribute('data-message-author-role') ||
    article.querySelector('[data-message-author-role]')?.getAttribute('data-message-author-role');

  if (roleAttr === 'user' || roleAttr === 'assistant' || roleAttr === 'system') {
    role = roleAttr;
  } else {
    // Fallback detection
    const isUser =
      article.querySelector('[data-testid="user-message"]') !== null ||
      article.querySelector('.whitespace-pre-wrap') !== null && article.querySelector('.markdown') === null ||
      article.textContent?.includes('You said:') ||
      article.querySelector('img[alt*="User"], div[class*="rounded-full"][class*="bg-"]') !== null;
    role = isUser ? 'user' : 'assistant';
  }

  // Determine Turn Index
  let index = defaultIndex;
  const testId = article.getAttribute('data-testid') || '';
  const turnMatch = testId.match(/conversation-turn-(\d+)/);
  if (turnMatch) {
    index = parseInt(turnMatch[1], 10);
  }

  // Locate message body
  const bodyEl =
    article.querySelector('.markdown') ||
    article.querySelector('.whitespace-pre-wrap') ||
    article.querySelector('[data-message-id]') ||
    article;

  const codeBlocks = extractCodeBlocks(article);
  const markdown = cleanMarkdown(domToMarkdown(bodyEl));
  const rawText = bodyEl.textContent?.trim() || '';

  // Detect missing / error / interrupted state
  let inaccessible = false;
  let warning: string | undefined;

  if (!rawText && codeBlocks.length === 0) {
    inaccessible = true;
    warning = 'Empty message or content failed to render in DOM';
  } else if (article.querySelector('[class*="border-red-"], [class*="text-red-"]')) {
    warning = 'Potential network error or blocked generation detected';
  }

  // Attempt timestamp extraction
  let timestamp: string | undefined;
  const timeEl = article.querySelector('time');
  if (timeEl && timeEl.getAttribute('datetime')) {
    timestamp = timeEl.getAttribute('datetime') || undefined;
  } else if (timeEl && timeEl.textContent) {
    timestamp = timeEl.textContent.trim();
  }

  const id = `turn-${index}-${role}`;

  return {
    id,
    index,
    role,
    content: markdown,
    rawText,
    codeBlocks,
    timestamp,
    inaccessible,
    warning,
  };
}

/**
 * Harvests all turns currently rendered in DOM
 */
function harvestVisibleTurns(): Map<number, ExtractedMessage> {
  const turnsMap = new Map<number, ExtractedMessage>();

  // Selector for turns: modern ChatGPT uses article or [data-testid^="conversation-turn-"]
  let turnElements = Array.from(
    document.querySelectorAll<HTMLElement>('article, [data-testid^="conversation-turn-"]')
  );

  // If no articles found, fallback to role="presentation" or text-base containers
  if (turnElements.length === 0) {
    turnElements = Array.from(
      document.querySelectorAll<HTMLElement>('main [role="presentation"]')
    );
  }

  // Deduplicate nested elements
  const topTurnElements = turnElements.filter((el) => {
    return !el.parentElement?.closest('article, [data-testid^="conversation-turn-"]');
  });

  topTurnElements.forEach((el, idx) => {
    const msg = parseTurnElement(el, idx);
    if (msg) {
      turnsMap.set(msg.index, msg);
    }
  });

  return turnsMap;
}

/**
 * Handles virtualized scroll traversal to harvest unrendered older turns
 */
async function harvestWithVirtualScroll(): Promise<{
  messages: ExtractedMessage[];
  completeness: CompletenessStatus;
  completenessReason?: string;
  warnings: string[];
}> {
  const scrollContainer = findScrollContainer();
  const originalScrollTop = scrollContainer ? scrollContainer.scrollTop : 0;
  const warnings: string[] = [];
  const turnsMap = new Map<number, ExtractedMessage>();

  // Initial harvest
  const initialTurns = harvestVisibleTurns();
  initialTurns.forEach((val, key) => turnsMap.set(key, val));

  // Check if turn 0 is already present
  const hasTurnZero = turnsMap.has(0);

  if (scrollContainer && !hasTurnZero && scrollContainer.scrollHeight > scrollContainer.clientHeight) {
    // Progressively scroll upward to trigger React hydration of earlier turns
    let lastScrollTop = scrollContainer.scrollTop;
    let attempts = 0;
    const maxAttempts = 35; // reasonable ceiling to avoid freezing

    while (attempts < maxAttempts) {
      if (turnsMap.has(0)) break; // Reached beginning!

      // Scroll up by viewport increments
      const nextScroll = Math.max(0, scrollContainer.scrollTop - Math.max(400, scrollContainer.clientHeight * 0.7));
      scrollContainer.scrollTop = nextScroll;

      // Yield frame for React hydration
      await new Promise((r) => setTimeout(r, 180));

      const harvested = harvestVisibleTurns();
      harvested.forEach((val, key) => turnsMap.set(key, val));

      if (scrollContainer.scrollTop === 0 && lastScrollTop === 0) {
        // Reached the absolute top of the container
        break;
      }

      lastScrollTop = scrollContainer.scrollTop;
      attempts++;
    }

    // Restore scroll position
    scrollContainer.scrollTop = originalScrollTop;
  }

  // Convert map to sorted message array
  const sortedMessages = Array.from(turnsMap.values()).sort((a, b) => a.index - b.index);

  // Check completeness
  let completeness: CompletenessStatus = 'COMPLETE';
  let completenessReason: string | undefined;

  if (sortedMessages.length === 0) {
    completeness = 'PARTIAL';
    completenessReason = 'No messages found in the active conversation tab.';
    warnings.push('DOM scan yielded 0 messages. The chat might still be loading.');
    return { messages: sortedMessages, completeness, completenessReason, warnings };
  }

  // Verify sequence continuity
  const lowestIndex = sortedMessages[0].index;
  const highestIndex = sortedMessages[sortedMessages.length - 1].index;

  if (lowestIndex !== 0) {
    completeness = 'PARTIAL';
    completenessReason = `Virtualization cutoff: Turns 0 through ${lowestIndex - 1} were not loaded into DOM. Captured turns ${lowestIndex} to ${highestIndex}.`;
    warnings.push(`Incomplete extraction: Chat begins at turn ${lowestIndex} instead of turn 0.`);
  }

  // Check for gaps in sequence
  const indexSet = new Set(sortedMessages.map((m) => m.index));
  const missingIndices: number[] = [];
  for (let i = lowestIndex; i <= highestIndex; i++) {
    if (!indexSet.has(i)) {
      missingIndices.push(i);
    }
  }

  if (missingIndices.length > 0) {
    completeness = 'PARTIAL';
    completenessReason = `Missing message turns detected in sequence: [${missingIndices.slice(0, 5).join(', ')}${missingIndices.length > 5 ? '...' : ''}]`;
    warnings.push(`${missingIndices.length} message(s) missing from the sequence.`);
  }

  // Check if testids were synthetic (unverified)
  const hadRealTestIds = sortedMessages.some((m) => m.id.startsWith('turn-') && m.index > 0);
  if (!hadRealTestIds && completeness === 'COMPLETE' && sortedMessages.length > 1) {
    // Check if lowest is 0 and sequential by array
    completeness = 'UNVERIFIED';
    completenessReason = 'Chat DOM did not provide verifiable turn test IDs; verified by visual order only.';
  }

  // Collect individual message warnings
  sortedMessages.forEach((msg) => {
    if (msg.warning) {
      warnings.push(`Turn ${msg.index} (${msg.role}): ${msg.warning}`);
    }
  });

  return {
    messages: sortedMessages,
    completeness,
    completenessReason,
    warnings,
  };
}

/**
 * Execute extraction of the active chat
 */
export async function extractActiveChat(autoScroll = true): Promise<ExtractionResult> {
  const meta = getConversationMeta();
  if (!meta.isChatGPT) {
    throw new Error('Not on a ChatGPT tab. Please navigate to ChatGPT to extract.');
  }

  const { messages, completeness, completenessReason, warnings } = autoScroll
    ? await harvestWithVirtualScroll()
    : {
        messages: Array.from(harvestVisibleTurns().values()).sort((a, b) => a.index - b.index),
        completeness: 'UNVERIFIED' as CompletenessStatus,
        completenessReason: 'Fast extraction without virtualization scroll.',
        warnings: [],
      };

  const counts = {
    total: messages.length,
    user: messages.filter((m) => m.role === 'user').length,
    assistant: messages.filter((m) => m.role === 'assistant').length,
    system: messages.filter((m) => m.role === 'system').length,
  };

  return {
    conversationId: meta.conversationId,
    conversationTitle: meta.title,
    url: meta.url,
    extractedAt: new Date().toISOString(),
    completeness,
    completenessReason,
    messages,
    counts,
    warnings,
  };
}

// Register Chrome runtime message listener
if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
  chrome.runtime.onMessage.addListener((message: ContentMessage, _sender, sendResponse) => {
    if (message.type === 'PING') {
      const meta = getConversationMeta();
      sendResponse({
        type: 'PONG',
        isChatGPT: meta.isChatGPT,
        conversationId: meta.conversationId,
        title: meta.title,
      } as ContentResponse);
      return true;
    }

    if (message.type === 'GET_CHAT_INFO') {
      const meta = getConversationMeta();
      const visibleTurns = harvestVisibleTurns();
      sendResponse({
        type: 'CHAT_INFO',
        isChatGPT: meta.isChatGPT,
        conversationId: meta.conversationId,
        title: meta.title,
        messageEstimate: visibleTurns.size,
      } as ContentResponse);
      return true;
    }

    if (message.type === 'EXTRACT_CHAT_REQUEST') {
      extractActiveChat(message.autoScroll !== false)
        .then((result) => {
          sendResponse({
            type: 'EXTRACT_CHAT_SUCCESS',
            result,
          } as ContentResponse);
        })
        .catch((err) => {
          sendResponse({
            type: 'EXTRACT_CHAT_ERROR',
            error: err instanceof Error ? err.message : String(err),
          } as ContentResponse);
        });
      return true; // Keep message channel open for async response
    }

    if (message.type === 'INSERT_CAPSULE_TEXT') {
      const promptInput =
        document.querySelector<HTMLElement>('#prompt-textarea') ||
        document.querySelector<HTMLElement>('div[contenteditable="true"]') ||
        document.querySelector<HTMLTextAreaElement>('textarea');

      if (promptInput) {
        promptInput.focus();
        if (promptInput.getAttribute('contenteditable') === 'true' || promptInput.tagName === 'DIV') {
          promptInput.innerHTML = '';
          const p = document.createElement('p');
          p.innerText = message.text;
          promptInput.appendChild(p);
          promptInput.dispatchEvent(new Event('input', { bubbles: true }));
          promptInput.dispatchEvent(new Event('change', { bubbles: true }));
        } else if (promptInput.tagName === 'TEXTAREA') {
          const textarea = promptInput as HTMLTextAreaElement;
          textarea.value = message.text;
          textarea.dispatchEvent(new Event('input', { bubbles: true }));
          textarea.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
    }
  });
}

// Initialize in-page floating capsule transfer dock on chatgpt.com
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => initInPageCapsuleDock());
} else {
  initInPageCapsuleDock();
}
