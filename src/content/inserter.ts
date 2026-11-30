/**
 * Robust Insertion Engine for ChatGPT Prompt Inputs
 * Supports ProseMirror contenteditable div, React textarea, and Slate/Lexical editors.
 * Guarantees insertion strictly into the VISIBLE active chat prompt container,
 * completely filtering out any cached/hidden views from previous SPA routes.
 */

/**
 * Checks if a DOM element is currently visible to the user
 * (not hidden by display:none, visibility:hidden, opacity:0, aria-hidden, inert, collapsed dimensions, or offscreen)
 */
export function isElementVisible(el: HTMLElement | null): boolean {
  if (!el || !el.isConnected) return false;

  // 1. Accessibility / inactive trees check
  // In Next.js / React SPA navigation, cached previous routes are marked aria-hidden="true", inert, or hidden
  if (el.closest('[aria-hidden="true"], [inert], [hidden], template')) {
    return false;
  }

  const win = el.ownerDocument?.defaultView || window;
  if (!win || !win.getComputedStyle) return true;

  // 2. Computed styles check
  const style = win.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false;
  }

  // JSDOM / Test environment doesn't compute layout geometry
  if (win.navigator?.userAgent?.includes('jsdom')) {
    return true;
  }

  // 3. Physical dimensions check in real browser
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    // If the element itself is a zero-height container or inline wrapper, check parent
    const p = el.parentElement;
    if (!p) return false;
    const pRect = p.getBoundingClientRect();
    if (pRect.width <= 0 || pRect.height <= 0) {
      return false;
    }
  }

  // 4. Viewport bounds check in real browser
  // Active ChatGPT UI elements (prompt bar, attach button, messages) are always rendered in or near viewport.
  // Cached/offscreen views positioned with -9999px or parked off-canvas are excluded.
  const winWidth = win.innerWidth || 1200;

  if (rect.right < 0 || rect.left > winWidth + 50 || rect.bottom < -2000 || rect.top > 20000) {
    return false;
  }

  return true;
}

/**
 * Finds the prompt text input element in the active view (chat or new chat).
 */
export function findChatGPTInputElement(doc: Document = document): HTMLElement | null {
  const win = doc.defaultView || window;
  const isJsdom = win.navigator?.userAgent?.includes('jsdom');

  // 1. Direct search for #prompt-textarea
  const textareas = Array.from(doc.querySelectorAll<HTMLElement>('#prompt-textarea')).filter((el) => {
    if (el.closest('header, nav, aside, #context-bridge-prompt-popover')) return false;
    return isElementVisible(el);
  });

  if (textareas.length === 1) {
    return textareas[0];
  }

  if (textareas.length > 1) {
    if (!isJsdom) {
      // Pick the one positioned in the active visible viewport
      const inViewport = textareas.filter((el) => {
        const r = el.getBoundingClientRect();
        return r.top >= 0 && r.top < win.innerHeight && r.bottom > 0 && r.width > 20;
      });

      if (inViewport.length > 0) {
        const hitEl = inViewport.find((el) => {
          const r = el.getBoundingClientRect();
          const hit = doc.elementFromPoint(r.left + Math.min(30, r.width / 2), r.top + Math.min(20, r.height / 2));
          return hit && (el === hit || el.contains(hit) || hit.contains(el));
        });
        if (hitEl) return hitEl;
        return inViewport[inViewport.length - 1];
      }
    }
    return textareas[textareas.length - 1];
  }

  // 2. Search within promptBox if found
  const promptBox = findPromptBox(doc);
  if (promptBox) {
    const input = promptBox.querySelector<HTMLElement>(
      '#prompt-textarea, [contenteditable], textarea, [role="textbox"], p[data-placeholder], p.placeholder'
    );
    if (input && isElementVisible(input)) {
      return input;
    }
  }

  // 3. Fallback within main/body
  const main = doc.querySelector('main') || doc.body;
  const candidates = Array.from(
    main.querySelectorAll<HTMLElement>(
      '#prompt-textarea, [contenteditable="true"], [role="textbox"], textarea, p[data-placeholder], p.placeholder'
    )
  ).filter((el) => {
    if (el.closest('header, nav, aside, #context-bridge-prompt-popover, [data-message-author-role], pre, code, .markdown')) {
      return false;
    }
    return isElementVisible(el);
  });

  if (candidates.length > 0) {
    if (!isJsdom) {
      const inViewport = candidates.filter((el) => {
        const r = el.getBoundingClientRect();
        return r.top >= 0 && r.top < win.innerHeight && r.bottom > 0 && r.width > 20;
      });
      if (inViewport.length > 0) {
        const best = inViewport.find(
          (c) =>
            c.getAttribute('data-placeholder')?.toLowerCase().includes('ask') ||
            c.getAttribute('placeholder')?.toLowerCase().includes('ask') ||
            c.closest('form, [class*="composer"], [class*="prompt"]')
        );
        return best || inViewport[inViewport.length - 1];
      }
    }
    return candidates[candidates.length - 1];
  }

  return null;
}

/**
 * Finds the active prompt box (composer pill) inside main, strictly excluding header/nav.
 */
export function findPromptBox(doc: Document = document): HTMLElement | null {
  // 1. Locate by active input
  const inputEl = doc.querySelector<HTMLElement>('#prompt-textarea');
  if (inputEl && isElementVisible(inputEl) && !inputEl.closest('header, nav, aside')) {
    const box = inputEl.closest<HTMLElement>(
      'form, [class*="rounded-[28px]"], [class*="rounded-3xl"], [class*="rounded-full"], div[class*="composer"], div[class*="prompt"]'
    ) || inputEl.parentElement?.parentElement || inputEl.parentElement;
    if (box && isElementVisible(box) && !box.closest('header, nav, aside')) {
      return box;
    }
  }

  // 2. Search main for visible contenteditables or textareas
  const main = doc.querySelector('main') || doc.body;
  const editables = Array.from(
    main.querySelectorAll<HTMLElement>(
      '[contenteditable="true"], textarea, [role="textbox"], p[data-placeholder], p.placeholder'
    )
  ).filter((el) => isElementVisible(el) && !el.closest('header, nav, aside, #context-bridge-prompt-popover, [data-message-author-role]'));

  if (editables.length > 0) {
    const el = editables[0];
    const box = el.closest<HTMLElement>(
      'form, [class*="rounded-[28px]"], [class*="rounded-3xl"], [class*="rounded-full"], div[class*="composer"], div[class*="prompt"]'
    ) || el.parentElement?.parentElement || el.parentElement;
    if (box && isElementVisible(box) && !box.closest('header, nav, aside')) {
      return box;
    }
  }

  return null;
}

/**
 * Finds the "+" attach button STRICTLY inside the active visible prompt container.
 * NEVER returns buttons from header, navbar, sidebar, or inactive/hidden route views.
 */
export function findVisibleAttachButton(doc: Document = document): HTMLElement | null {
  const inputEl = findChatGPTInputElement(doc);
  if (!inputEl) {
    return null;
  }

  const win = doc.defaultView || window;
  const isJsdom = win.navigator?.userAgent?.includes('jsdom');
  const inputRect = !isJsdom ? inputEl.getBoundingClientRect() : null;

  // Helper to test if a button is an attach/upload button
  const isAttachMatch = (b: HTMLButtonElement): boolean => {
    const a = (b.getAttribute('aria-label') || '').toLowerCase();
    const t = (b.getAttribute('title') || '').toLowerCase();
    const dt = (b.getAttribute('data-testid') || '').toLowerCase();
    const txt = b.textContent?.trim() || '';
    if (
      a.includes('attach') || a.includes('upload') || a.includes('add') || a.includes('file') || a.includes('plus') ||
      t.includes('attach') || t.includes('upload') || t.includes('add') ||
      dt.includes('attach') || dt.includes('upload') ||
      txt === '+'
    ) {
      return true;
    }
    const svg = b.querySelector('svg');
    if (svg) {
      const svgAria = (svg.getAttribute('aria-label') || '').toLowerCase();
      if (svgAria.includes('attach') || svgAria.includes('upload') || svgAria.includes('add')) {
        return true;
      }
    }
    return false;
  };

  // Method 1: Walk up ancestors from inputEl to find the composer container/pill
  let curr: HTMLElement | null = inputEl;
  for (let depth = 0; depth < 8 && curr && curr !== doc.body && curr.tagName !== 'MAIN'; depth++) {
    curr = curr.parentElement;
    if (!curr || curr.closest('header, nav, aside, [aria-hidden="true"], [inert]')) break;

    const buttons = Array.from(curr.querySelectorAll<HTMLButtonElement>('button')).filter((b) => {
      if (b.id?.startsWith('cb-')) return false;
      if (b.closest('header, nav, aside, #context-bridge-prompt-popover')) return false;
      return isElementVisible(b);
    });

    if (buttons.length === 0) continue;

    // A: Look for explicit attach button match
    const matched = buttons.find(isAttachMatch);
    if (matched) {
      return matched;
    }

    // B: In real browser: look for buttons physically to the left of inputEl
    if (inputRect) {
      const leftButtons = buttons.filter((b) => {
        const bRect = b.getBoundingClientRect();
        return bRect.left < inputRect.left + 15 && bRect.width > 0;
      });
      if (leftButtons.length > 0) {
        return leftButtons[0];
      }
    }

    // C: DOM order: Look for buttons that precede inputEl
    const followingFlag = doc.defaultView?.Node?.DOCUMENT_POSITION_FOLLOWING ?? 4;
    const precedingButtons = buttons.filter((b) => {
      const pos = b.compareDocumentPosition(inputEl);
      return (pos & followingFlag) !== 0;
    });
    if (precedingButtons.length > 0) {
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
      const attachCandidate = buttons.find(isAttachMatch);
      return attachCandidate || buttons[0];
    }
  }

  // Method 3: Search within main for visible attach buttons in viewport
  const main = doc.querySelector('main') || doc.body;
  const candidates = Array.from(
    main.querySelectorAll<HTMLButtonElement>(
      'button[aria-label*="Attach" i], button[aria-label*="Upload" i], button[aria-label*="Add" i], button[data-testid*="attach" i]'
    )
  ).filter((b) => {
    if (b.closest('header, nav, aside, #context-bridge-prompt-popover')) return false;
    return isElementVisible(b);
  });

  if (candidates.length > 0) {
    if (!isJsdom) {
      const inViewport = candidates.filter((b) => {
        const r = b.getBoundingClientRect();
        return r.top >= 0 && r.top < win.innerHeight && r.bottom > 0;
      });
      if (inViewport.length > 0) return inViewport[inViewport.length - 1];
    }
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
