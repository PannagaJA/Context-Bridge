import { SavedCapsule } from '../types';
import { insertTextIntoChatGPT } from './inserter';

/**
 * Injects a clean, native suggestion bar right above the ChatGPT prompt input.
 * No detached floating corner widgets - seamlessly integrated above the message box.
 */
export function initInPagePromptBar() {
  if (!window.location.hostname.includes('chatgpt.com') && !window.location.hostname.includes('chat.openai.com')) {
    return;
  }

  let activeCapsule: SavedCapsule | null = null;
  let barElement: HTMLElement | null = null;
  let isDismissed = false;

  function loadRecentCapsule() {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(['recentCapsules'], (data) => {
        const list: SavedCapsule[] = data.recentCapsules || [];
        if (list.length > 0) {
          activeCapsule = list[0];
          tryRenderBar();
        }
      });
    }
  }

  function tryRenderBar() {
    if (!activeCapsule || isDismissed) {
      if (barElement) barElement.remove();
      return;
    }

    // Locate the prompt box container
    const promptInput =
      document.querySelector('#prompt-textarea') ||
      document.querySelector('div[contenteditable="true"]') ||
      document.querySelector('textarea');

    if (!promptInput) {
      return;
    }

    // Find the enclosing form or composer container
    const formContainer =
      promptInput.closest('form') ||
      promptInput.closest('div[class*="composer"]') ||
      promptInput.parentElement?.parentElement;

    if (!formContainer) return;

    // Check if already injected
    let host = document.getElementById('context-bridge-bar-host');
    if (!host) {
      host = document.createElement('div');
      host.id = 'context-bridge-bar-host';
      host.style.width = '100%';
      host.style.marginBottom = '6px';
      host.style.zIndex = '50';

      formContainer.parentElement?.insertBefore(host, formContainer);
    }

    if (!barElement) {
      barElement = document.createElement('div');
      host.innerHTML = '';
      host.appendChild(barElement);
    }

    const safeTitle = activeCapsule.title.length > 32
      ? activeCapsule.title.slice(0, 30) + '...'
      : activeCapsule.title;

    barElement.innerHTML = `
      <div style="
        display: flex;
        align-items: center;
        justify-content: space-between;
        background: linear-gradient(90deg, rgba(15, 23, 42, 0.95), rgba(30, 27, 75, 0.95));
        border: 1px solid rgba(99, 102, 241, 0.4);
        border-radius: 12px;
        padding: 7px 12px;
        box-shadow: 0 4px 15px rgba(0, 0, 0, 0.35);
        color: #f1f5f9;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        font-size: 11px;
        user-select: none;
        backdrop-filter: blur(8px);
      ">
        <div style="display: flex; align-items: center; gap: 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
          <span style="font-size: 13px;">🌉</span>
          <span style="font-weight: 500; color: #94a3b8;">Resume:</span>
          <strong style="color: #f8fafc; font-weight: 600;">"${safeTitle}"</strong>
          <span style="
            background: rgba(52, 211, 153, 0.15);
            color: #34d399;
            padding: 1px 6px;
            border-radius: 9999px;
            font-size: 9px;
            font-weight: 600;
          ">${activeCapsule.completeness} (${activeCapsule.counts.total} turns)</span>
        </div>

        <div style="display: flex; align-items: center; gap: 6px; shrink: 0;">
          <button id="cb-insert-btn" style="
            background: linear-gradient(135deg, #4f46e5, #6366f1);
            color: #ffffff;
            border: none;
            border-radius: 7px;
            font-size: 11px;
            font-weight: 600;
            padding: 4px 10px;
            cursor: pointer;
            display: flex;
            align-items: center;
            gap: 4px;
            box-shadow: 0 2px 6px rgba(79, 70, 229, 0.35);
            transition: all 0.15s ease;
          ">⚡ Insert into Chat</button>

          <button id="cb-dismiss-btn" title="Dismiss" style="
            background: transparent;
            color: #64748b;
            border: none;
            padding: 3px 6px;
            font-size: 13px;
            cursor: pointer;
            border-radius: 4px;
          ">✕</button>
        </div>
      </div>
    `;

    const insertBtn = barElement.querySelector('#cb-insert-btn') as HTMLButtonElement;
    if (insertBtn) {
      insertBtn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (activeCapsule) {
          const success = insertTextIntoChatGPT(activeCapsule.promptText);
          if (success) {
            insertBtn.innerText = '✓ Inserted!';
            insertBtn.style.background = '#059669';
            setTimeout(() => {
              if (barElement) {
                barElement.style.opacity = '0';
                setTimeout(() => {
                  if (barElement) barElement.remove();
                }, 200);
              }
            }, 1200);
          }
        }
      };
    }

    const dismissBtn = barElement.querySelector('#cb-dismiss-btn') as HTMLButtonElement;
    if (dismissBtn) {
      dismissBtn.onclick = (e) => {
        e.preventDefault();
        isDismissed = true;
        if (barElement) barElement.remove();
      };
    }
  }

  // Initial load
  loadRecentCapsule();

  // Re-check periodically or on DOM mutations (e.g. when navigating to / or new chat)
  const observer = new MutationObserver(() => {
    if (!document.getElementById('context-bridge-bar-host') && activeCapsule && !isDismissed) {
      tryRenderBar();
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });

  // Listen for storage updates
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.recentCapsules) {
        const list: SavedCapsule[] = changes.recentCapsules.newValue || [];
        if (list.length > 0) {
          activeCapsule = list[0];
          isDismissed = false;
          tryRenderBar();
        }
      }
    });
  }
}
