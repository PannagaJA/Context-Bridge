import { SavedCapsule } from '../types';
import { insertTextIntoChatGPT } from './inserter';

/**
 * Context Bridge Prompt Button
 * Injects a sleek 🌉 button right next to ChatGPT's "+" attachment button in the prompt bar.
 * Clicking it opens a clean native popover menu listing recent capsules to insert.
 */
export function initPromptBarButton() {
  if (!window.location.hostname.includes('chatgpt.com') && !window.location.hostname.includes('chat.openai.com')) {
    return;
  }

  let recentCapsules: SavedCapsule[] = [];
  let isMenuOpen = false;

  function loadRecentCapsules() {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(['recentCapsules'], (data) => {
        recentCapsules = data.recentCapsules || [];
        updateButtonBadge();
      });
    }
  }

  function updateButtonBadge() {
    const badge = document.getElementById('cb-prompt-badge');
    if (badge) {
      if (recentCapsules.length > 0) {
        badge.innerText = String(recentCapsules.length);
        badge.style.display = 'inline-flex';
      } else {
        badge.style.display = 'none';
      }
    }
  }

  function injectButton() {
    // Check if already injected
    if (document.getElementById('context-bridge-prompt-btn-wrapper')) {
      return;
    }

    // Locate ChatGPT prompt input
    const promptInput =
      document.querySelector('#prompt-textarea') ||
      document.querySelector('div[contenteditable="true"]') ||
      document.querySelector('textarea');

    if (!promptInput) {
      return;
    }

    // Find the "+" attach button or prompt container
    const form = promptInput.closest('form') || promptInput.parentElement;
    if (!form) return;

    // Look for attach button (+)
    const attachBtn =
      form.querySelector('button[aria-label*="Attach"], button[aria-label*="attach"], button[data-testid*="attach"]') ||
      form.querySelector('button:first-of-type');

    const wrapper = document.createElement('div');
    wrapper.id = 'context-bridge-prompt-btn-wrapper';
    wrapper.style.position = 'relative';
    wrapper.style.display = 'inline-flex';
    wrapper.style.alignItems = 'center';
    wrapper.style.marginLeft = '4px';
    wrapper.style.marginRight = '4px';
    wrapper.style.zIndex = '40';

    wrapper.innerHTML = `
      <button id="cb-prompt-btn" type="button" title="Context Bridge - Recent Capsules" style="
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 3px;
        background: rgba(30, 41, 59, 0.7);
        hover:background: rgba(51, 65, 85, 0.9);
        border: 1px solid rgba(99, 102, 241, 0.35);
        border-radius: 9999px;
        width: 32px;
        height: 32px;
        color: #f8fafc;
        cursor: pointer;
        font-size: 14px;
        padding: 0;
        transition: all 0.2s ease;
        position: relative;
        box-shadow: 0 2px 6px rgba(0, 0, 0, 0.2);
      ">
        <span>🌉</span>
        <span id="cb-prompt-badge" style="
          position: absolute;
          top: -3px;
          right: -3px;
          background: #4f46e5;
          color: #ffffff;
          font-size: 9px;
          font-weight: 700;
          border-radius: 9999px;
          width: 15px;
          height: 15px;
          display: none;
          align-items: center;
          justify-content: center;
          border: 1.5px solid #0f172a;
        ">0</span>
      </button>

      <div id="cb-prompt-popover" style="
        position: absolute;
        bottom: 42px;
        left: 0;
        width: 290px;
        background: #090d16;
        border: 1px solid rgba(99, 102, 241, 0.4);
        border-radius: 14px;
        box-shadow: 0 15px 35px rgba(0, 0, 0, 0.75);
        padding: 12px;
        display: none;
        flex-direction: column;
        gap: 8px;
        z-index: 1000;
        color: #e2e8f0;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      ">
        <div style="display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid #1e293b; pb: 6px;">
          <div style="font-size: 11px; font-weight: 700; color: #f8fafc; display: flex; align-items: center; gap: 5px;">
            <span>🌉</span>
            <span>Recent Context Capsules</span>
          </div>
          <button id="cb-popover-close" type="button" style="background: none; border: none; color: #94a3b8; cursor: pointer; font-size: 13px;">✕</button>
        </div>

        <div id="cb-popover-list" style="display: flex; flex-direction: column; gap: 6px; max-height: 240px; overflow-y: auto;">
        </div>
      </div>
    `;

    if (attachBtn && attachBtn.parentElement) {
      // Place right after the "+" attach button
      attachBtn.parentElement.insertBefore(wrapper, attachBtn.nextSibling);
    } else {
      // Prepend to form or input wrapper
      form.insertBefore(wrapper, form.firstChild);
    }

    const btn = wrapper.querySelector('#cb-prompt-btn') as HTMLButtonElement;
    const popover = wrapper.querySelector('#cb-prompt-popover') as HTMLElement;
    const closeBtn = wrapper.querySelector('#cb-popover-close') as HTMLElement;

    btn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      isMenuOpen = !isMenuOpen;
      renderPopoverContent();
      popover.style.display = isMenuOpen ? 'flex' : 'none';
    };

    closeBtn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      isMenuOpen = false;
      popover.style.display = 'none';
    };

    // Close when clicking outside
    document.addEventListener('click', (e) => {
      if (isMenuOpen && !wrapper.contains(e.target as Node)) {
        isMenuOpen = false;
        popover.style.display = 'none';
      }
    });

    updateButtonBadge();
  }

  function renderPopoverContent() {
    const listContainer = document.getElementById('cb-popover-list');
    if (!listContainer) return;

    listContainer.innerHTML = '';

    if (recentCapsules.length === 0) {
      listContainer.innerHTML = `
        <div style="font-size: 10px; color: #94a3b8; text-align: center; padding: 12px 0;">
          No capsules extracted yet.<br>Click the Context Bridge icon in your browser toolbar to extract a chat!
        </div>
      `;
      return;
    }

    recentCapsules.forEach((capsule) => {
      const item = document.createElement('div');
      item.style.cssText = `
        background: #0f172a;
        border: 1px solid #1e293b;
        border-radius: 9px;
        padding: 8px 10px;
        display: flex;
        flex-direction: column;
        gap: 5px;
        transition: border-color 0.15s ease;
      `;

      const safeTitle = capsule.title.length > 28 ? capsule.title.slice(0, 26) + '...' : capsule.title;
      const dateStr = new Date(capsule.extractedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      item.innerHTML = `
        <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 4px;">
          <div style="font-size: 11px; font-weight: 600; color: #f1f5f9; line-height: 1.2;">${safeTitle}</div>
          <div style="display: flex; align-items: center; gap: 4px; shrink: 0;">
            <span style="font-size: 8px; font-weight: 700; color: #34d399; background: rgba(52, 211, 153, 0.15); padding: 1px 4px; border-radius: 4px;">${capsule.completeness}</span>
            <button class="cb-popover-delete-btn" title="Delete Capsule" type="button" style="background: none; border: none; color: #64748b; cursor: pointer; padding: 0 2px; font-size: 11px; line-height: 1;">🗑️</button>
          </div>
        </div>
        <div style="font-size: 9px; color: #64748b; display: flex; align-items: center; gap: 4px;">
          <span>${capsule.counts.total} turns</span>
          <span>•</span>
          <span>${dateStr}</span>
        </div>
        <button class="cb-popover-insert-btn" type="button" style="
          margin-top: 3px;
          background: linear-gradient(135deg, #059669, #10b981);
          color: #ffffff;
          border: none;
          border-radius: 6px;
          font-size: 10px;
          font-weight: 600;
          padding: 4px 8px;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 4px;
          transition: background 0.15s ease;
        ">⚡ Insert into Chat</button>
      `;

      const delBtn = item.querySelector('.cb-popover-delete-btn') as HTMLButtonElement;
      delBtn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        recentCapsules = recentCapsules.filter((c) => c.id !== capsule.id);
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
          chrome.storage.local.set({ recentCapsules });
        }
        updateButtonBadge();
        renderPopoverContent();
      };

      const insertBtn = item.querySelector('.cb-popover-insert-btn') as HTMLButtonElement;
      insertBtn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();

        insertTextIntoChatGPT(capsule.promptText);

        // Close popover
        const popover = document.getElementById('cb-prompt-popover');
        if (popover) {
          popover.style.display = 'none';
        }
        isMenuOpen = false;
      };

      listContainer.appendChild(item);
    });
  }

  // Initial setup
  loadRecentCapsules();
  injectButton();

  // Watch for page navigation (e.g. ChatGPT client-side routing)
  const observer = new MutationObserver(() => {
    if (!document.getElementById('context-bridge-prompt-btn-wrapper')) {
      injectButton();
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });

  // Storage change listener
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.recentCapsules) {
        recentCapsules = changes.recentCapsules.newValue || [];
        updateButtonBadge();
      }
    });
  }
}
