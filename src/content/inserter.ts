/**
 * Robust Insertion Engine for ChatGPT Prompt Inputs
 * Supports ProseMirror contenteditable div, React textarea, and Slate/Lexical editors.
 */
export function insertTextIntoChatGPT(text: string): boolean {
  // Try all possible ChatGPT prompt input selectors
  const promptInput =
    document.querySelector<HTMLElement>('#prompt-textarea') ||
    document.querySelector<HTMLElement>('div[contenteditable="true"][data-placeholder]') ||
    document.querySelector<HTMLElement>('div[contenteditable="true"].ProseMirror') ||
    document.querySelector<HTMLElement>('div[role="textbox"][contenteditable="true"]') ||
    document.querySelector<HTMLElement>('div[contenteditable="true"]') ||
    document.querySelector<HTMLTextAreaElement>('textarea[placeholder*="Message"]') ||
    document.querySelector<HTMLTextAreaElement>('textarea');

  if (!promptInput) {
    console.warn('[Context Bridge] Could not find ChatGPT prompt input element.');
    return false;
  }

  const doc = promptInput.ownerDocument || document;
  const win = doc.defaultView || window;
  const EventCtor = win.Event || Event;
  const InputEventCtor = (win as unknown as { InputEvent?: typeof Event }).InputEvent || EventCtor;

  // 1. Focus input and window
  try {
    win.focus();
    promptInput.focus();
  } catch {
    // ignore
  }

  // Helper to enable ChatGPT send button
  const enableSendButton = () => {
    setTimeout(() => {
      const sendButton = doc.querySelector<HTMLButtonElement>(
        'button[data-testid="send-button"], button[aria-label="Send prompt"], button[aria-label*="Send"]'
      );
      if (sendButton) {
        sendButton.removeAttribute('disabled');
        sendButton.classList.remove('opacity-50', 'cursor-not-allowed');
      }
    }, 50);
  };

  // Case A: If promptInput is a standard HTML TEXTAREA (React controlled)
  if (promptInput.tagName === 'TEXTAREA') {
    const textarea = promptInput as HTMLTextAreaElement;
    textarea.focus();

    // Use React prototype setter so React state updates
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
      range.collapse(false);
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

  // Method 3: InputEvent with beforeinput
  if (!promptInput.textContent || !promptInput.textContent.includes(text.slice(0, 15))) {
    try {
      const inputEvent = new InputEventCtor('beforeinput', {
        bubbles: true,
        cancelable: true,
      });
      promptInput.dispatchEvent(inputEvent);
    } catch {
      // ignore
    }
  }

  // Method 4: Direct DOM paragraphs replacement + InputEvent dispatch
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
