import { SavedCapsule } from '../types';
import { findVisibleAttachButton, insertTextIntoChatGPT, isElementVisible } from './inserter';

/**
 * Context Bridge Prompt Bar Button
 * Injects a sleek 🌉 button right next to ChatGPT's "+" attachment button in the prompt bar.
 * Persists reliably across client-side SPA navigation between chats and new chat screens.
 */
export function initPromptBarButton() {
  if (!window.location.hostname.includes('chatgpt.com') && !window.location.hostname.includes('chat.openai.com')) {
    return;
  }

  let recentCapsules: SavedCapsule[] = [];
  let isMenuOpen = false;

  function loadRecentCapsules(callback?: () => void) {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(['recentCapsules'], (data) => {
        recentCapsules = data.recentCapsules || [];
        updateButtonBadge();
        if (callback) callback();
      });
    } else if (callback) {
      callback();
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

  function ensurePopoverElement(): HTMLElement {
    let popover = document.getElementById('context-bridge-prompt-popover');
    if (!popover) {
      popover = document.createElement('div');
      popover.id = 'context-bridge-prompt-popover';
      popover.style.cssText = `
        position: fixed;
        display: none;
        flex-direction: column;
        width: 310px;
        max-height: 400px;
        background: #090d16;
        border: 1px solid rgba(99, 102, 241, 0.45);
        border-radius: 14px;
        box-shadow: 0 20px 45px rgba(0, 0, 0, 0.85);
        padding: 12px;
        gap: 8px;
        z-index: 99999999;
        color: #e2e8f0;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        box-sizing: border-box;
      `;

      popover.innerHTML = `
        <div style="display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid #1e293b; padding-bottom: 8px;">
          <div style="font-size: 11px; font-weight: 700; color: #f8fafc; display: flex; align-items: center; gap: 6px;">
            <span>🌉</span>
            <span>Recent Context Capsules</span>
          </div>
          <button id="cb-popover-close-btn" type="button" style="
            background: none;
            border: none;
            color: #94a3b8;
            cursor: pointer;
            font-size: 14px;
            padding: 2px 6px;
            border-radius: 4px;
            line-height: 1;
          ">✕</button>
        </div>

        <div id="cb-popover-list" style="
          display: flex;
          flex-direction: column;
          gap: 6px;
          max-height: 280px;
          overflow-y: auto;
          padding-right: 2px;
        "></div>
      `;

      document.body.appendChild(popover);

      const closeBtn = popover.querySelector('#cb-popover-close-btn') as HTMLElement;
      if (closeBtn) {
        closeBtn.onclick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          isMenuOpen = false;
          popover!.style.display = 'none';
        };
      }
    }
    return popover;
  }

  function positionPopover() {
    const btn = document.getElementById('cb-prompt-btn');
    const popover = document.getElementById('context-bridge-prompt-popover');
    if (!btn || !popover) return;

    const rect = btn.getBoundingClientRect();
    const leftOffset = Math.max(12, Math.min(window.innerWidth - 325, rect.left - 10));

    // When composer is pinned at bottom (conversations): open upwards
    // When composer is centered (New Chat): open downwards if space allows
    if (rect.top > 320) {
      const bottomOffset = window.innerHeight - rect.top + 8;
      popover.style.bottom = `${bottomOffset}px`;
      popover.style.top = 'auto';
    } else {
      popover.style.top = `${rect.bottom + 8}px`;
      popover.style.bottom = 'auto';
    }

    popover.style.left = `${leftOffset}px`;
  }

  function renderPopoverContent() {
    const listContainer = document.getElementById('cb-popover-list');
    if (!listContainer) return;

    listContainer.innerHTML = '';

    if (recentCapsules.length === 0) {
      listContainer.innerHTML = `
        <div style="font-size: 11px; color: #94a3b8; text-align: center; padding: 16px 8px; line-height: 1.4;">
          No capsules extracted yet.<br>
          <span style="color: #64748b; font-size: 10px;">Extract any chat with the Context Bridge extension icon to resume it here!</span>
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

      const safeTitle = capsule.title.length > 30 ? capsule.title.slice(0, 28) + '...' : capsule.title;
      const dateStr = new Date(capsule.extractedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      item.innerHTML = `
        <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 4px;">
          <div style="font-size: 11px; font-weight: 600; color: #f1f5f9; line-height: 1.2;" title="${capsule.title}">
            ${safeTitle}
          </div>
          <div style="display: flex; align-items: center; gap: 4px; shrink: 0;">
            <span style="font-size: 8px; font-weight: 700; color: #34d399; background: rgba(52, 211, 153, 0.15); padding: 1px 4px; border-radius: 4px;">${capsule.completeness}</span>
            <button class="cb-popover-delete-btn" title="Delete Capsule" type="button" style="
              background: none;
              border: none;
              color: #64748b;
              cursor: pointer;
              padding: 0 2px;
              font-size: 12px;
              line-height: 1;
              transition: color 0.15s ease;
            ">🗑️</button>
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
          padding: 5px 8px;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 4px;
          transition: all 0.15s ease;
          box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
        ">⚡ Insert into Chat</button>
      `;

      // Delete action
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

      // Insert action
      const insertBtn = item.querySelector('.cb-popover-insert-btn') as HTMLButtonElement;
      insertBtn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();

        insertTextIntoChatGPT(capsule.promptText);

        const pop = document.getElementById('context-bridge-prompt-popover');
        if (pop) {
          pop.style.display = 'none';
        }
        isMenuOpen = false;
      };

      listContainer.appendChild(item);
    });
  }

  function injectButton() {
    // 1. Locate the currently VISIBLE "+" attach button strictly inside the active prompt container
    const attachBtn = findVisibleAttachButton(document);
    if (!attachBtn || !attachBtn.parentElement) {
      // Purge any stale wrappers when prompt container is not ready
      const staleWrappers = Array.from(document.querySelectorAll('#context-bridge-prompt-btn-wrapper'));
      staleWrappers.forEach((w) => w.remove());
      return;
    }

    // Never inject if attachBtn is inside header, nav, or aside
    if (attachBtn.closest('header, nav, aside')) {
      return;
    }

    // 2. Check if wrapper is ALREADY correctly mounted right next to THIS active attachBtn
    const existingInParent = attachBtn.parentElement.querySelector('#context-bridge-prompt-btn-wrapper');
    if (existingInParent && isElementVisible(existingInParent as HTMLElement)) {
      // Clean up any stray duplicate wrappers elsewhere in the document (e.g. from cached previous chats)
      const allWrappers = Array.from(document.querySelectorAll('#context-bridge-prompt-btn-wrapper'));
      allWrappers.filter((w) => w !== existingInParent).forEach((w) => w.remove());
      return;
    }

    // Otherwise, clean up all previous wrappers across the document
    const allWrappers = Array.from(document.querySelectorAll('#context-bridge-prompt-btn-wrapper'));
    allWrappers.forEach((w) => w.remove());

    const wrapper = document.createElement('div');
    wrapper.id = 'context-bridge-prompt-btn-wrapper';
    wrapper.style.position = 'relative';
    wrapper.style.display = 'inline-flex';
    wrapper.style.alignItems = 'center';
    wrapper.style.marginLeft = '4px';
    wrapper.style.marginRight = '4px';
    wrapper.style.zIndex = '40';
    wrapper.style.flexShrink = '0';

    wrapper.innerHTML = `
      <button id="cb-prompt-btn" type="button" title="Context Bridge - Recent Capsules" style="
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 3px;
        background: rgba(30, 41, 59, 0.7);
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
    `;

    attachBtn.parentElement.insertBefore(wrapper, attachBtn.nextSibling);

    const btn = wrapper.querySelector('#cb-prompt-btn') as HTMLButtonElement;

    btn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();

      const popover = ensurePopoverElement();
      isMenuOpen = !isMenuOpen;

      if (isMenuOpen) {
        // Refresh capsules immediately on click
        loadRecentCapsules(() => {
          renderPopoverContent();
          positionPopover();
          popover.style.display = 'flex';
        });
      } else {
        popover.style.display = 'none';
      }
    };

    updateButtonBadge();
  }

  // Ensure click outside dismisses popover
  document.addEventListener('click', (e) => {
    if (!isMenuOpen) return;
    const popover = document.getElementById('context-bridge-prompt-popover');
    const btn = document.getElementById('cb-prompt-btn');
    const target = e.target as Node;

    if (popover && btn && !popover.contains(target) && !btn.contains(target)) {
      isMenuOpen = false;
      popover.style.display = 'none';
    }
  });

  // Reposition on window resize or scroll
  window.addEventListener('resize', () => {
    if (isMenuOpen) positionPopover();
  });
  window.addEventListener(
    'scroll',
    () => {
      if (isMenuOpen) positionPopover();
    },
    true
  );

  // Initial setup
  loadRecentCapsules();
  injectButton();

  // Watch for page navigation (DOM changes across Next.js routing)
  const observer = new MutationObserver(() => {
    injectButton();
  });

  observer.observe(document.body, { childList: true, subtree: true });

  // Continuous 300ms heartbeat to ensure button moves to new chat promptly across any client-side SPA route transition
  setInterval(() => {
    injectButton();
  }, 300);

  // Immediate navigation events (popstate + Next.js client-side pushState / replaceState)
  window.addEventListener('popstate', () => {
    setTimeout(injectButton, 40);
    setTimeout(injectButton, 200);
  });

  try {
    const originalPushState = history.pushState;
    if (typeof originalPushState === 'function') {
      history.pushState = function (...args) {
        const res = originalPushState.apply(this, args);
        setTimeout(injectButton, 40);
        setTimeout(injectButton, 200);
        return res;
      };
    }

    const originalReplaceState = history.replaceState;
    if (typeof originalReplaceState === 'function') {
      history.replaceState = function (...args) {
        const res = originalReplaceState.apply(this, args);
        setTimeout(injectButton, 40);
        setTimeout(injectButton, 200);
        return res;
      };
    }
  } catch {
    // ignore
  }

  // Storage change listener
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.recentCapsules) {
        recentCapsules = changes.recentCapsules.newValue || [];
        updateButtonBadge();
        if (isMenuOpen) {
          renderPopoverContent();
          positionPopover();
        }
      }
    });
  }
}
