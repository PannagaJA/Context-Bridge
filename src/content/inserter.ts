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

  return false;
}

export function findVisibleAttachButton(doc: Document = document): HTMLElement | null {
  const buttons = Array.from(doc.querySelectorAll<HTMLButtonElement>('button'));
  const visibleButtons = buttons.filter((b) => {
    if (b.id?.startsWith('cb-')) return false;
    return isElementVisible(b);
  });

  // 1. Visible button with attach aria-label or testid
  const byAria = visibleButtons.find((b) => {
    const aria = (b.getAttribute('aria-label') || '').toLowerCase();
    const testId = (b.getAttribute('data-testid') || '').toLowerCase();
    return aria.includes('attach') || aria.includes('upload') || testId.includes('attach');
  });
  if (byAria) return byAria;

  // 2. Visible button with plus text or SVG in main/composer
  for (const b of visibleButtons) {
    if (!b.closest('main, [class*="composer"], form')) continue;
    const text = b.textContent?.trim();
    if (text === '+') return b;
    const svg = b.querySelector('svg');
    if (svg && (b.className.includes('rounded') || b.parentElement?.querySelector('textarea, [contenteditable], p'))) {
      return b;
    }
  }

  // 3. Fallback: First visible button in prompt bar / composer
  const promptBar = doc.querySelector<HTMLElement>(
    'main [class*="composer"], main [class*="prompt"], form, main div[class*="rounded-[28px]"], main div[class*="rounded-full"]'
  );
  if (promptBar && isElementVisible(promptBar)) {
    const btn = promptBar.querySelector<HTMLElement>('button');
    if (btn && !btn.id?.startsWith('cb-') && isElementVisible(btn)) return btn;
  }

  return null;
}

export function findChatGPTInputElement(doc: Document = document): HTMLElement | null {
  // Query all candidate prompt elements across the page
  const candidates = Array.from(
    doc.querySelectorAll<HTMLElement>(
      '#prompt-textarea, [contenteditable], textarea, [role="textbox"], p[data-placeholder], p.placeholder'
    )
  );

  // Filter strictly for VISIBLE elements (eliminates cached/hidden previous chat inputs)
  const visibleCandidates = candidates.filter((el) => {
    if (el.closest('#context-bridge-prompt-popover') || el.closest('[id^="cb-"]')) return false;
    return isElementVisible(el);
  });

  if (visibleCandidates.length > 0) {
    // Prefer visible element inside main or active prompt bar
    const inMain = visibleCandidates.find((el) => el.closest('main'));
    if (inMain) return inMain;
    return visibleCandidates[0];
  }

  // Fallback: look near the currently visible attach button
  const attachBtn = findVisibleAttachButton(doc);
  if (attachBtn) {
    const parent = attachBtn.parentElement?.parentElement || attachBtn.parentElement;
    const near = parent?.querySelector<HTMLElement>(
      '#prompt-textarea, [contenteditable], textarea, [role="textbox"], p[data-placeholder], p.placeholder, div[tabindex]'
    );
    if (near && isElementVisible(near)) return near;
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
