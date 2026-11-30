/**
 * Robust Insertion Engine for ChatGPT Prompt Inputs
 * Supports ProseMirror contenteditable div, textarea, and Slate/Lexical editors.
 */
export function insertTextIntoChatGPT(text: string): boolean {
  // Try all possible ChatGPT prompt input selectors
  const promptInput =
    document.querySelector<HTMLElement>('#prompt-textarea') ||
    document.querySelector<HTMLElement>('div[contenteditable="true"][data-placeholder]') ||
    document.querySelector<HTMLElement>('div[contenteditable="true"].ProseMirror') ||
    document.querySelector<HTMLElement>('div[contenteditable="true"]') ||
    document.querySelector<HTMLTextAreaElement>('textarea[placeholder*="Message"]') ||
    document.querySelector<HTMLTextAreaElement>('textarea');

  if (!promptInput) {
    console.warn('[Context Bridge] Could not find ChatGPT prompt input element.');
    return false;
  }

  // 1. Focus input
  promptInput.focus();

  // 2. Also write to clipboard as immediate background convenience
  try {
    navigator.clipboard?.writeText(text);
  } catch {
    // ignore
  }

  // 3. Native ProseMirror Paste Event Dispatch
  // ProseMirror handles 'paste' events natively via its clipboard plugin!
  let pasteHandled = false;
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
      if (promptInput.textContent && promptInput.textContent.length > 5) {
        pasteHandled = true;
      }
    } catch (err) {
      console.warn('[Context Bridge] Paste event simulation:', err);
    }
  }

  // 4. If paste event didn't populate, use execCommand with cursor inside the inner paragraph
  if (!pasteHandled && (!promptInput.textContent || !promptInput.textContent.includes(text.slice(0, 15)))) {
    try {
      const p = promptInput.querySelector('p') || promptInput;
      const selection = window.getSelection();
      if (selection) {
        const range = document.createRange();
        range.selectNodeContents(p);
        range.collapse(false);
        selection.removeAllRanges();
        selection.addRange(range);
      }
      document.execCommand('insertText', false, text);
    } catch (err) {
      console.warn('[Context Bridge] execCommand inside paragraph:', err);
    }
  }

  // 5. Fallback Method: Direct DOM structure replacement (ProseMirror paragraphs)
  if (!promptInput.textContent || !promptInput.textContent.includes(text.slice(0, 15))) {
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

  // 7. Remove disabled attribute from Send button and enable it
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
