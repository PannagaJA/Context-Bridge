/**
 * Robust Insertion Engine for ChatGPT Prompt Inputs
 * Supports ProseMirror contenteditable div, React textarea, and Slate/Lexical editors.
 * Guarantees insertion strictly into the VISIBLE active chat prompt container.
 */

/**
 * Checks if a DOM element is currently visible (not hidden by display:none, zero dimensions, or offscreen)
 */
export function isElementVisible(el: HTMLElement | null): boolean {
  if (!el || !el.isConnected) return false;
  const win = el.ownerDocument?.defaultView || window;
  if (!win || !win.getComputedStyle) return true;

  const style = win.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false;
  }

  // JSDOM / Test environment doesn't compute layout
  if (win.navigator?.userAgent?.includes('jsdom')) {
    return true;
  }

  // In real browser:
  if (el.offsetParent !== null) return true;
  if (style.position === 'fixed') return true;

  const rect = el.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) return true;
  if (el.parentElement) {
    const pRect = el.parentElement.getBoundingClientRect();
    if (pRect.width > 0 && pRect.height > 0) return true;
  }

  return false;
}

/**
 * Finds the active prompt box (composer pill) inside main, strictly excluding header/nav.
 */
export function findPromptBox(doc: Document = document): HTMLElement | null {
  // 1. Locate by #prompt-textarea
  const textarea = doc.querySelector<HTMLElement>('#prompt-textarea');
  if (textarea && isElementVisible(textarea) && !textarea.closest('header, nav, aside')) {
    const box = textarea.closest<HTMLElement>(
      'form, [class*="rounded-[28px]"], [class*="rounded-3xl"], [class*="rounded-full"], div[class*="composer"], div[class*="prompt"]'
    ) || textarea.parentElement?.parentElement || textarea.parentElement;
    if (box && isElementVisible(box) && !box.closest('header, nav, aside')) {
      return box;
    }
  }

  // 2. Search main for visible contenteditables, textareas, or placeholder paragraphs
  const main = doc.querySelector('main') || doc.body;
  const editables = Array.from(
    main.querySelectorAll<HTMLElement>(
      '[contenteditable], textarea, [role="textbox"], p[data-placeholder], p.placeholder'
    )
  ).filter((el) => isElementVisible(el) && !el.closest('header, nav, aside, #context-bridge-prompt-popover'));

  if (editables.length > 0) {
    const inputEl = editables[0];
    const box = inputEl.closest<HTMLElement>(
      'form, [class*="rounded-[28px]"], [class*="rounded-3xl"], [class*="rounded-full"], div[class*="composer"], div[class*="prompt"]'
    ) || inputEl.parentElement?.parentElement || inputEl.parentElement;
    if (box && isElementVisible(box) && !box.closest('header, nav, aside')) {
      return box;
    }
  }

  // 3. Fallback: Search for the prompt pill container in main
  const pills = Array.from(
    main.querySelectorAll<HTMLElement>(
      'form, div[class*="rounded-[28px]"], div[class*="rounded-3xl"], div[class*="rounded-full"], div[class*="composer"], div[class*="prompt"]'
    )
  ).filter((el) => {
    if (!isElementVisible(el)) return false;
    if (el.closest('header, nav, aside')) return false;
    return el.querySelector('button') !== null;
  });

  if (pills.length > 0) {
    return pills[pills.length - 1]; // Pick active composer pill
  }

  return null;
}

/**
 * Finds the prompt text input element in the active view (chat or new chat).
 */
export function findChatGPTInputElement(doc: Document = document): HTMLElement | null {
  // 1. Direct search for #prompt-textarea
  const textareas = Array.from(doc.querySelectorAll<HTMLElement>('#prompt-textarea')).filter((el) => {
    if (el.closest('header, nav, aside, #context-bridge-prompt-popover')) return false;
    return isElementVisible(el);
  });
  if (textareas.length > 0) {
    return textareas[textareas.length - 1]; // Pick latest/active
  }

  // 2. Check within findPromptBox
  const promptBox = findPromptBox(doc);
  if (promptBox) {
    const input = promptBox.querySelector<HTMLElement>(
      '#prompt-textarea, [contenteditable], textarea, [role="textbox"], p[data-placeholder], p.placeholder'
    );
    if (input && isElementVisible(input)) {
      return input;
    }
  }

  // 3. Fallback within main
  const main = doc.querySelector('main') || doc.body;
  const candidates = Array.from(
    main.querySelectorAll<HTMLElement>(
      '#prompt-textarea, [contenteditable], textarea, [role="textbox"], p[data-placeholder], p.placeholder'
    )
  ).filter((el) => {
    if (el.closest('header, nav, aside, #context-bridge-prompt-popover, [id^="cb-"]')) return false;
    return isElementVisible(el);
  });

  if (candidates.length > 0) {
    const best = candidates.find(
      (c) =>
        c.getAttribute('data-placeholder')?.toLowerCase().includes('ask') ||
        c.getAttribute('placeholder')?.toLowerCase().includes('ask') ||
        c.textContent?.toLowerCase().includes('ask chatgpt') ||
        c.closest('form, [class*="composer"], [class*="prompt"]')
    );
    return best || candidates[candidates.length - 1];
  }

  return null;
}

/**
 * Finds the "+" attach button STRICTLY inside the prompt box pill.
 * NEVER returns buttons from header, navbar, or sidebar.
 */
export function findVisibleAttachButton(doc: Document = document): HTMLElement | null {
  const inputEl = findChatGPTInputElement(doc);
  if (!inputEl) {
    return null;
  }

  // Method 1: Walk up ancestors from inputEl (stopping before main/body/header)
  // Look for the ancestor container that contains buttons preceding inputEl
  const followingFlag = doc.defaultView?.Node?.DOCUMENT_POSITION_FOLLOWING ?? 4;
  let curr: HTMLElement | null = inputEl;
  for (let depth = 0; depth < 8 && curr && curr !== doc.body && curr.tagName !== 'MAIN'; depth++) {
    curr = curr.parentElement;
    if (!curr || curr.closest('header, nav, aside')) break;

    const buttons = Array.from(curr.querySelectorAll<HTMLButtonElement>('button')).filter((b) => {
      if (b.id?.startsWith('cb-')) return false;
      if (b.closest('header, nav, aside, #context-bridge-prompt-popover')) return false;
      return isElementVisible(b);
    });

    if (buttons.length === 0) continue;

    // Look for buttons that precede inputEl in DOM order (i.e. the "+" button on left)
    const precedingButtons = buttons.filter((b) => {
      const pos = b.compareDocumentPosition(inputEl);
      return (pos & followingFlag) !== 0; // inputEl follows b -> b precedes inputEl
    });

    if (precedingButtons.length > 0) {
      // The attach button is the preceding button closest to inputEl (last in preceding list)
      return precedingButtons[precedingButtons.length - 1];
    }
  }

  // Method 2: Search within promptBox if found
  const promptBox = findPromptBox(doc);
  if (promptBox) {
    const buttons = Array.from(promptBox.querySelectorAll<HTMLButtonElement>('button')).filter((b) => {
      if (b.id?.startsWith('cb-')) return false;
      if (b.closest('header, nav, aside')) return false;
      return isElementVisible(b);
    });

    if (buttons.length > 0) {
      const attachCandidate = buttons.find((b) => {
        const a = (b.getAttribute('aria-label') || '').toLowerCase();
        const t = b.textContent?.trim();
        return a.includes('attach') || a.includes('upload') || a.includes('add') || t === '+';
      });
      return attachCandidate || buttons[0];
    }
  }

  // Method 3: Search within main for attach button, strictly excluding header/nav/aside
  const main = doc.querySelector('main') || doc.body;
  const candidates = Array.from(
    main.querySelectorAll<HTMLButtonElement>(
      'button[aria-label*="Attach" i], button[aria-label*="Upload" i], button[aria-label*="Add" i], button[data-testid*="attach" i]'
    )
  ).filter((b) => !b.closest('header, nav, aside, #context-bridge-prompt-popover') && isElementVisible(b));

  if (candidates.length > 0) {
    return candidates[candidates.length - 1];
  }

  return null;
}

export function insertTextIntoChatGPT(text: string): boolean {
  const doc = document;
  let promptInput = findChatGPTInputElement(doc);

  // If promptInput was a placeholder or container, click and focus it first to awaken ProseMirror
  if (promptInput) {
    try {
      promptInput.click();
      promptInput.focus();
    } catch {
      // ignore
    }
  }

  // Re-check for visible mounted input in case clicking it mounted #prompt-textarea
  const mounted = findChatGPTInputElement(doc);
  if (mounted) {
    promptInput = mounted;
  }

  if (!promptInput) {
    console.warn('[Context Bridge] Could not find visible ChatGPT prompt input element.');
    return false;
  }

  const win = doc.defaultView || window;
  const EventCtor = win.Event || Event;

  // 1. Focus input and window
  try {
    win.focus();
    promptInput.focus();
    promptInput.click();
  } catch {
    // ignore
  }

  // Helper to enable ChatGPT send button
  const enableSendButton = () => {
    setTimeout(() => {
      const allSendButtons = Array.from(
        doc.querySelectorAll<HTMLButtonElement>(
          'button[data-testid="send-button"], button[aria-label="Send prompt"], button[aria-label*="Send"]'
        )
      );
      const visibleSend = allSendButtons.find(isElementVisible);
      if (visibleSend) {
        visibleSend.removeAttribute('disabled');
        visibleSend.classList.remove('opacity-50', 'cursor-not-allowed');
      }
    }, 50);
  };

  // Case A: If promptInput is a standard HTML TEXTAREA (React controlled)
  if (promptInput.tagName === 'TEXTAREA') {
    const textarea = promptInput as HTMLTextAreaElement;
    textarea.focus();

    const nativeSetter = Object.getOwnPropertyDescriptor(
      win.HTMLTextAreaElement?.prototype || HTMLTextAreaElement.prototype,
      'value'
    )?.set;

    if (nativeSetter) {
      nativeSetter.call(textarea, text);
    } else {
      textarea.value = text;
    }

    try {
      textarea.dispatchEvent(new EventCtor('input', { bubbles: true }));
      textarea.dispatchEvent(new EventCtor('change', { bubbles: true }));
    } catch {
      // ignore
    }

    enableSendButton();
    return true;
  }

  // Case B: If promptInput is contenteditable div (ProseMirror / Lexical)
  let inserted = false;

  // Method 1: execCommand with selection inside paragraph
  try {
    let p = promptInput.querySelector('p');
    if (!p) {
      p = doc.createElement('p');
      promptInput.appendChild(p);
    }

    const selection = win.getSelection();
    if (selection) {
      const range = doc.createRange();
      range.selectNodeContents(p);
      selection.removeAllRanges();
      selection.addRange(range);
    }

    if (typeof doc.execCommand === 'function') {
      inserted = doc.execCommand('insertText', false, text);
    }
  } catch (err) {
    console.warn('[Context Bridge] execCommand error:', err);
  }

  // Method 2: Native DataTransfer Paste Event
  if (!inserted || !promptInput.textContent || !promptInput.textContent.includes(text.slice(0, 15))) {
    if (typeof DataTransfer !== 'undefined') {
      try {
        const dataTransfer = new DataTransfer();
        dataTransfer.setData('text/plain', text);
        const pasteEvent = new ClipboardEvent('paste', {
          clipboardData: dataTransfer,
          bubbles: true,
          cancelable: true,
        });
        promptInput.dispatchEvent(pasteEvent);
      } catch (err) {
        console.warn('[Context Bridge] Paste event error:', err);
      }
    }
  }

  // Method 3: Direct DOM paragraphs replacement + InputEvent dispatch
  if (!promptInput.textContent || !promptInput.textContent.includes(text.slice(0, 15))) {
    try {
      promptInput.innerHTML = '';
      const lines = text.split('\n');
      lines.forEach((line) => {
        const p = doc.createElement('p');
        if (line.trim().length === 0) {
          p.appendChild(doc.createElement('br'));
        } else {
          p.textContent = line;
        }
        promptInput.appendChild(p);
      });

      // Clear any placeholder classes/attributes
      promptInput.classList.remove('placeholder');
      const placeholderChild = promptInput.querySelector('.placeholder');
      if (placeholderChild) placeholderChild.remove();

      promptInput.dispatchEvent(new EventCtor('input', { bubbles: true }));
      promptInput.dispatchEvent(new EventCtor('change', { bubbles: true }));
    } catch (err) {
      console.warn('[Context Bridge] DOM paragraph insertion error:', err);
    }
  }

  enableSendButton();
  return true;
}
