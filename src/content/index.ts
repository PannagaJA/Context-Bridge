import {
  CompletenessStatus,
  ContentMessage,
  ContentResponse,
  ExtractedMessage,
  ExtractionResult,
  MessageRole,
} from '../types';
import { cleanMarkdown, domToMarkdown, extractCodeBlocks } from './dom-parser';
import { initPromptBarButton } from './inpage-button';
import { insertTextIntoChatGPT, isElementVisible } from './inserter';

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
    const activeSidebarLink = document.querySelector('nav a[class*="active"], nav li[class*="active"] a, nav a[aria-current="page"]');
    if (activeSidebarLink && activeSidebarLink.textContent) {
      title = activeSidebarLink.textContent.trim();
    }
  }

  // Fallback 2: check conversation header in main
  if (!title || title.toLowerCase() === 'chatgpt') {
    const headerTitle = document.querySelector('header h1, main h1, [data-testid*="conversation-title"]');
    if (headerTitle && headerTitle.textContent) {
      title = headerTitle.textContent.trim();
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
  const main = document.querySelector('main');
  if (main) {
    // Check if main itself scrolls
    if (main.scrollHeight > main.clientHeight && window.getComputedStyle(main).overflowY !== 'hidden') {
      return main;
    }
    // Search child with overflow-y: auto / scroll
    const scrollables = Array.from(main.querySelectorAll<HTMLElement>('div'));
    for (const el of scrollables) {
      const style = window.getComputedStyle(el);
      if ((style.overflowY === 'auto' || style.overflowY === 'scroll') && el.scrollHeight > el.clientHeight) {
        return el;
      }
    }
    const scrollableChild = main.querySelector<HTMLElement>('div[class*="overflow-y-auto"], div[class*="react-scroll-to-bottom"]');
    if (scrollableChild) return scrollableChild;
    return main;
  }
  return (document.scrollingElement as HTMLElement) || document.documentElement;
}

/**
 * Locates all message DOM nodes in the current document view.
 * Prioritizes modern ChatGPT [data-message-author-role] nodes while strictly
 * filtering out injected UI (Context Bridge), forms, headers, and footers.
 */
function findVisibleMessageElements(): HTMLElement[] {
  // Strategy 1: Modern ChatGPT (2024-2026) message containers
  let candidates = Array.from(
    document.querySelectorAll<HTMLElement>('[data-message-author-role]')
  );

  // Strategy 2: [data-message-id] elements
  if (candidates.length === 0) {
    candidates = Array.from(
      document.querySelectorAll<HTMLElement>('main [data-message-id], [data-message-id]')
    );
  }

  // Strategy 3: article or conversation-turn
  if (candidates.length === 0) {
    candidates = Array.from(
      document.querySelectorAll<HTMLElement>('article, [data-testid^="conversation-turn-"]')
    );
  }

  // Strategy 4: Fallback to markdown and whitespace-pre-wrap inside main
  if (candidates.length === 0) {
    candidates = Array.from(
      document.querySelectorAll<HTMLElement>('main .markdown, main .whitespace-pre-wrap')
    );
  }

  // Filter out:
  // - Hidden / inactive previous chats in DOM cache
  // - Context Bridge injected elements (popover, prompt buttons, badges)
  // - Prompt input textarea, form, sidebar, footer, nav
  const filtered = candidates.filter((el) => {
    if (!isElementVisible(el)) {
      return false;
    }
    if (
      el.closest('#context-bridge-prompt-btn-wrapper') ||
      el.closest('[id^="context-bridge"]') ||
      el.closest('[id*="cb-"]') ||
      el.closest('.context-bridge-ui')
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

  // Sort strictly by DOM position (chronological order)
  filtered.sort((a, b) => {
    const pos = a.compareDocumentPosition(b);
    if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
    if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
    return 0;
  });

  // Deduplicate nested elements (keep the message-level element, discard containing wrapper)
  const deduplicated = filtered.filter((el) => {
    return !filtered.some((other) => other !== el && el.contains(other));
  });

  return deduplicated;
}

/**
 * Extracts a single message node into an ExtractedMessage
 */
function parseMessageElement(el: HTMLElement, defaultIndex: number): ExtractedMessage | null {
  // 1. Determine Role
  let role: MessageRole = 'assistant';
  const roleAttr =
    el.getAttribute('data-message-author-role') ||
    el.querySelector('[data-message-author-role]')?.getAttribute('data-message-author-role') ||
    el.closest('[data-message-author-role]')?.getAttribute('data-message-author-role');

  if (roleAttr === 'user' || roleAttr === 'assistant' || roleAttr === 'system') {
    role = roleAttr;
  } else {
    const isUser =
      el.querySelector('[data-testid="user-message"]') !== null ||
      el.querySelector('.whitespace-pre-wrap:not(.markdown *)') !== null ||
      el.getAttribute('data-message-id')?.startsWith('user') ||
      el.textContent?.includes('You said:') ||
      el.classList.contains('user');
    role = isUser ? 'user' : 'assistant';
  }

  // 2. Determine Message ID
  const rawId =
    el.getAttribute('data-message-id') ||
    el.querySelector('[data-message-id]')?.getAttribute('data-message-id') ||
    el.closest('[data-message-id]')?.getAttribute('data-message-id');

  const testId = el.getAttribute('data-testid') || '';
  const turnMatch = testId.match(/conversation-turn-(\d+)/);
  const fallbackId = turnMatch
    ? `turn-${turnMatch[1]}-${role}`
    : `msg-${defaultIndex}-${role}`;

  const messageId = rawId || fallbackId;

  // 3. Locate message body element
  let bodyEl: HTMLElement | null = null;
  if (role === 'assistant') {
    bodyEl = el.querySelector<HTMLElement>('.markdown, [class*="markdown"], .prose, [class*="prose"]');
  } else if (role === 'user') {
    bodyEl = el.querySelector<HTMLElement>('.whitespace-pre-wrap, [class*="whitespace-pre-wrap"]');
  }

  if (!bodyEl) {
    bodyEl = el;
  }

  // 4. Extract Code Blocks
  const codeBlocks = extractCodeBlocks(el);

  // 5. Extract Markdown and Raw Text
  let markdown = cleanMarkdown(domToMarkdown(bodyEl));
  let rawText = (bodyEl.textContent || el.textContent || '').trim();

  // If user message is in whitespace-pre-wrap, textContent preserves the exact user input
  if (role === 'user' && !markdown && rawText) {
    markdown = rawText;
  }

  // Content must fall back to rawText if domToMarkdown was empty
  const content = (markdown && markdown.length > 0) ? markdown : rawText;

  // Additional code block extraction if <pre> tags were not found in DOM
  if (codeBlocks.length === 0 && content.includes('```')) {
    const blockRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
    let bMatch: RegExpExecArray | null;
    while ((bMatch = blockRegex.exec(content)) !== null) {
      codeBlocks.push({
        language: bMatch[1] || 'text',
        code: bMatch[2].trim(),
      });
    }
  }

  // 6. Check for error or inaccessible state
  let inaccessible = false;
  let warning: string | undefined;

  if (!content && !rawText && codeBlocks.length === 0) {
    inaccessible = true;
    warning = 'Empty message or content failed to render in DOM';
  } else if (el.querySelector('[class*="border-red-"], [class*="text-red-"]')) {
    warning = 'Potential network error or blocked generation detected';
  }

  // 7. Timestamp extraction
  let timestamp: string | undefined;
  const timeEl = el.querySelector('time');
  if (timeEl && timeEl.getAttribute('datetime')) {
    timestamp = timeEl.getAttribute('datetime') || undefined;
  } else if (timeEl && timeEl.textContent) {
    timestamp = timeEl.textContent.trim();
  }

  return {
    id: messageId,
    index: defaultIndex,
    role,
    content,
    rawText,
    codeBlocks,
    timestamp,
    inaccessible,
    warning,
  };
}

/**
 * Merges newly visible elements into masterList maintaining strict chronological order
 */
function harvestAndMerge(
  masterList: ExtractedMessage[],
  seenIds: Map<string, ExtractedMessage>,
  direction: 'up' | 'down' | 'initial'
) {
  const currentNodes = findVisibleMessageElements();
  const currentMessages: ExtractedMessage[] = [];

  currentNodes.forEach((node, i) => {
    const msg = parseMessageElement(node, i);
    if (msg) {
      currentMessages.push(msg);
    }
  });

  if (currentMessages.length === 0) return;

  if (masterList.length === 0) {
    currentMessages.forEach((msg) => {
      masterList.push(msg);
      seenIds.set(msg.id, msg);
    });
    return;
  }

  // Update existing messages if they were previously empty or partial
  currentMessages.forEach((msg) => {
    if (seenIds.has(msg.id)) {
      const existing = seenIds.get(msg.id)!;
      if (existing.inaccessible && !msg.inaccessible) {
        existing.content = msg.content;
        existing.rawText = msg.rawText;
        existing.codeBlocks = msg.codeBlocks;
        existing.inaccessible = false;
        existing.warning = undefined;
      } else if (msg.content.length > existing.content.length) {
        existing.content = msg.content;
        existing.rawText = msg.rawText;
        if (msg.codeBlocks.length > existing.codeBlocks.length) {
          existing.codeBlocks = msg.codeBlocks;
        }
      }
    }
  });

  // Align newly appeared messages based on overlap
  if (direction === 'up') {
    const firstKnownIdx = currentMessages.findIndex((m) => seenIds.has(m.id));
    if (firstKnownIdx > 0) {
      const anchor = currentMessages[firstKnownIdx];
      const masterIdx = masterList.findIndex((m) => m.id === anchor.id);
      const insertAt = masterIdx >= 0 ? masterIdx : 0;
      const newEarlier = currentMessages.slice(0, firstKnownIdx).filter((m) => !seenIds.has(m.id));
      newEarlier.forEach((m) => seenIds.set(m.id, m));
      masterList.splice(insertAt, 0, ...newEarlier);
    } else if (firstKnownIdx === -1) {
      const newItems = currentMessages.filter((m) => !seenIds.has(m.id));
      newItems.forEach((m) => seenIds.set(m.id, m));
      masterList.unshift(...newItems);
    }
  } else {
    // Scrolling down or initial sweep
    let lastKnownIdx = -1;
    for (let k = currentMessages.length - 1; k >= 0; k--) {
      if (seenIds.has(currentMessages[k].id)) {
        lastKnownIdx = k;
        break;
      }
    }

    if (lastKnownIdx >= 0 && lastKnownIdx < currentMessages.length - 1) {
      const anchor = currentMessages[lastKnownIdx];
      const masterIdx = masterList.findIndex((m) => m.id === anchor.id);
      const insertAt = masterIdx >= 0 ? masterIdx + 1 : masterList.length;
      const newLater = currentMessages.slice(lastKnownIdx + 1).filter((m) => !seenIds.has(m.id));
      newLater.forEach((m) => seenIds.set(m.id, m));
      masterList.splice(insertAt, 0, ...newLater);
    } else if (lastKnownIdx === -1) {
      const newItems = currentMessages.filter((m) => !seenIds.has(m.id));
      newItems.forEach((m) => seenIds.set(m.id, m));
      masterList.push(...newItems);
    }
  }
}

/**
 * Harvests all turns currently rendered in DOM (for quick info)
 */
function harvestVisibleTurns(): Map<number, ExtractedMessage> {
  const turnsMap = new Map<number, ExtractedMessage>();
  const nodes = findVisibleMessageElements();

  nodes.forEach((el, idx) => {
    const msg = parseMessageElement(el, idx);
    if (msg) {
      turnsMap.set(idx, msg);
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
  const masterList: ExtractedMessage[] = [];
  const seenIds = new Map<string, ExtractedMessage>();

  // 1. Initial harvest
  harvestAndMerge(masterList, seenIds, 'initial');

  if (scrollContainer && scrollContainer.scrollHeight > scrollContainer.clientHeight) {
    // 2. If not at the top, progressively scroll UP to turn 0
    if (scrollContainer.scrollTop > 10) {
      let scrollAttempts = 0;
      const maxScrollAttempts = 35;

      while (scrollContainer.scrollTop > 0 && scrollAttempts < maxScrollAttempts) {
        const step = Math.max(300, Math.floor(scrollContainer.clientHeight * 0.65));
        scrollContainer.scrollTop = Math.max(0, scrollContainer.scrollTop - step);

        // Yield for React hydration
        await new Promise((r) => setTimeout(r, 130));
        harvestAndMerge(masterList, seenIds, 'up');

        if (scrollContainer.scrollTop === 0) break;
        scrollAttempts++;
      }

      // Settle at the absolute top
      await new Promise((r) => setTimeout(r, 150));
      harvestAndMerge(masterList, seenIds, 'up');
    }

    // 3. Progressively sweep DOWN to the bottom to capture any lower turns
    let downAttempts = 0;
    const maxDownAttempts = 35;
    while (
      scrollContainer.scrollTop + scrollContainer.clientHeight < scrollContainer.scrollHeight - 10 &&
      downAttempts < maxDownAttempts
    ) {
      const step = Math.max(300, Math.floor(scrollContainer.clientHeight * 0.65));
      scrollContainer.scrollTop = Math.min(scrollContainer.scrollHeight, scrollContainer.scrollTop + step);

      await new Promise((r) => setTimeout(r, 130));
      harvestAndMerge(masterList, seenIds, 'down');
      downAttempts++;
    }

    // Restore original scroll position
    scrollContainer.scrollTop = originalScrollTop;
  }

  // 4. Normalize turn indices sequentially
  masterList.forEach((msg, idx) => {
    msg.index = idx;
    msg.id = `turn-${idx}-${msg.role}`;
  });

  // 5. Completeness check
  const warnings: string[] = [];
  let completeness: CompletenessStatus = 'COMPLETE';
  let completenessReason: string | undefined;

  if (masterList.length === 0) {
    completeness = 'PARTIAL';
    completenessReason = 'No messages found in the active conversation tab.';
    warnings.push('DOM scan yielded 0 messages. The chat might still be loading.');
    return { messages: masterList, completeness, completenessReason, warnings };
  }

  // Verify whether any turns were empty/inaccessible
  const inaccessibleCount = masterList.filter((m) => m.inaccessible).length;
  if (inaccessibleCount > 0) {
    completeness = 'PARTIAL';
    completenessReason = `${inaccessibleCount} message(s) failed to render content or code blocks.`;
    warnings.push(`${inaccessibleCount} message(s) failed to render in DOM.`);
  }

  masterList.forEach((msg) => {
    if (msg.warning) {
      warnings.push(`Turn ${msg.index} (${msg.role}): ${msg.warning}`);
    }
  });

  return {
    messages: masterList,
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
      const success = insertTextIntoChatGPT(message.text);
      sendResponse({ success });
      return true;
    }
  });
}

// Initialize Context Bridge button right next to ChatGPT's attach (+) button
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => initPromptBarButton());
} else {
  initPromptBarButton();
}
