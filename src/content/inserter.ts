/**
 * Robust Insertion Engine for ChatGPT Prompt Inputs
 * Supports ProseMirror contenteditable div, textarea, and Slate/Lexical editors.
 */
export function insertTextIntoChatGPT(text: string): boolean {
  // Try all possible ChatGPT prompt input selectors
  const promptInput =
    document.querySelector<HTMLElement>('#prompt-textarea') ||
    document.querySelector<HTMLElement>('div[contenteditable="true"][data-placeholder]') ||
    document.querySelector<HTMLElement>('div[contenteditable="true"]') ||
    document.querySelector<HTMLTextAreaElement>('textarea[placeholder*="Message"]') ||
    document.querySelector<HTMLTextAreaElement>('textarea');

  if (!promptInput) {
    console.warn('[Context Bridge] Could not find ChatGPT prompt input element.');
    return false;
  }

  // 1. Focus input
  promptInput.focus();

  // 2. Clear existing placeholder or empty content if needed
  try {
    const selection = window.getSelection();
    if (selection) {
      const range = document.createRange();
      range.selectNodeContents(promptInput);
      selection.removeAllRanges();
      selection.addRange(range);
    }
  } catch (err) {
    console.warn('[Context Bridge] Selection range clear failed:', err);
  }

  // 3. Primary Method: document.execCommand('insertText')
  // This triggers ProseMirror's native transaction pipeline
  let execSuccess = false;
  try {
    execSuccess = document.execCommand('insertText', false, text);
  } catch (err) {
    console.warn('[Context Bridge] execCommand failed:', err);
  }

  // 4. Secondary Method: InputEvent 'beforeinput' simulation
  if (!execSuccess || !promptInput.textContent?.includes(text.slice(0, 20))) {
    try {
      const beforeInputEvent = new InputEvent('beforeinput', {
        bubbles: true,
        cancelable: true,
        inputType: 'insertText',
        data: text,
      });
      promptInput.dispatchEvent(beforeInputEvent);
    } catch {
      // ignore
    }
  }

  // 5. Fallback Method: Direct DOM structure replacement (ProseMirror paragraphs)
  if (!promptInput.textContent?.includes(text.slice(0, 20))) {
    if (promptInput.getAttribute('contenteditable') === 'true' || promptInput.tagName === 'DIV') {
      promptInput.innerHTML = '';
      const lines = text.split('\n');
      lines.forEach((line) => {
        const p = document.createElement('p');
        if (line.trim().length === 0) {
          p.appendChild(document.createElement('br'));
        } else {
          p.textContent = line;
        }
        promptInput.appendChild(p);
      });
    } else if (promptInput.tagName === 'TEXTAREA') {
      (promptInput as HTMLTextAreaElement).value = text;
    }
  }

  // 6. Dispatch change & input events so React registers the value
  const Win = promptInput.ownerDocument.defaultView || window;
  const EventCtor = Win.Event || Event;
  try {
    promptInput.dispatchEvent(new EventCtor('input', { bubbles: true }));
    promptInput.dispatchEvent(new EventCtor('change', { bubbles: true }));
  } catch {
    // ignore
  }

  // 7. Enable send button if present
  setTimeout(() => {
    const sendButton = document.querySelector<HTMLButtonElement>(
      'button[data-testid="send-button"], button[aria-label="Send prompt"], button[aria-label*="Send"]'
    );
    if (sendButton) {
      sendButton.removeAttribute('disabled');
      sendButton.classList.remove('opacity-50', 'cursor-not-allowed');
    }
  }, 100);

  return true;
}
